import {
  checkArgs,
  type ArgShape,
  type CommandInput,
  type InputOf,
} from './args.ts';
import type {
  CommandDefinition,
  CommandResult,
  WorkspaceExtension,
  WorkspaceServices,
} from './extension.ts';
import type { JsonObject } from './json.ts';
import type { KeyPress } from './keys.ts';
import {
  emptyState,
  idsIn,
  panesIn,
  updatePane,
  withIds,
  withoutPreview,
  type WorkspaceState,
} from './model.ts';
import { settle } from './process.ts';
import { createRegistry, type Registry } from './registry.ts';
import { restoreSavedState } from './saved-state.ts';
import { workspaceExtension } from './workspace-extension.ts';

export type ChangeOptions = {
  // False keeps the change out of undo. Focus and overlays use this.
  history?: boolean;
};

export type RunOptions = {
  // Aborting it tells an async command to stop.
  signal?: AbortSignal;
  // Gets each line the command prints, as it prints it.
  print?: (text: string) => void;
  // The key that ran the command, when a key did. See keys.ts.
  key?: KeyPress;
};

export type WorkspaceStore = {
  readonly registry: Registry;
  getState(): WorkspaceState;
  // Calls `listener` after every change. Returns the function that stops it.
  subscribe(listener: () => void): () => void;
  // The only way state changes. `change` returns the next state, or the
  // state it was given to change nothing.
  update(
    change: (state: WorkspaceState) => WorkspaceState,
    options?: ChangeOptions
  ): void;
  // Runs a registered command, by its definition (typed) or its full name.
  // Throws when the command refuses. Gives what the command gives: text or
  // nothing, or a promise of that when the command is async.
  run<Shape extends ArgShape, Result extends CommandResult>(
    command: CommandDefinition<Shape, Result>,
    ...rest: {} extends InputOf<Shape>
      ? [args?: InputOf<Shape>, options?: RunOptions]
      : [args: InputOf<Shape>, options?: RunOptions]
  ): Result;
  run(
    command: string,
    args?: CommandInput,
    options?: RunOptions
  ): CommandResult;
  readonly services: WorkspaceServices;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
};

export type WorkspaceOptions = {
  // In order: a later extension can replace the pane frame or empty pane of
  // an earlier one. The core's own `workspace` extension is always first.
  extensions: readonly WorkspaceExtension[];
  // The names of the frame and the layout to start with.
  frame?: string;
  layout?: string;
  // A saved state to start from instead.
  state?: unknown;
  // What commands reach outside the workspace with. See WorkspaceServices.
  services?: WorkspaceServices;
  // How many changes undo remembers.
  historyLimit?: number;
};

// What undo restores: the trees, with the followers and links the panes
// carry, and which pane was used last. Not what is selected, and nothing
// an extension marked transient.
type Snapshot = Pick<
  WorkspaceState,
  'frame' | 'content' | 'frameName' | 'layoutName' | 'focus' | 'recent'
>;
const snapshot = (state: WorkspaceState): Snapshot => ({
  frame: state.frame,
  content: state.content,
  frameName: state.frameName,
  layoutName: state.layoutName,
  focus: state.focus,
  recent: state.recent,
});

export function createWorkspaceStore(
  options: WorkspaceOptions
): WorkspaceStore {
  const registry = createRegistry([workspaceExtension, ...options.extensions]);
  const limit = options.historyLimit ?? 100;
  const listeners = new Set<() => void>();
  const past: Snapshot[] = [];
  const future: Snapshot[] = [];
  const saved = restoreSavedState(options.state, registry, options.frame);
  let state = settle(saved ?? emptyState(), registry);
  const services = options.services ?? ({} as WorkspaceServices);
  const never = new AbortController().signal;

  const emit = () => listeners.forEach((listener) => listener());
  const restore = (from: Snapshot[], to: Snapshot[]) => {
    const target = from.pop();
    if (!target) return;
    to.push(snapshot(state));
    state = settle({ ...state, ...target, overlay: [] }, registry);
    emit();
  };

  const store: WorkspaceStore = {
    registry,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(change, { history = true } = {}) {
      let changed = change(state);
      if (changed === state) return;
      if (changed.content !== state.content) {
        const previews = new Map(
          panesIn(state.content)
            .filter((pane) => pane.preview)
            .map((pane) => [pane.id, pane])
        );
        if (previews.size)
          for (const pane of panesIn(changed.content)) {
            const previous = previews.get(pane.id);
            if (
              pane.preview &&
              previous?.kind === pane.kind &&
              previous.context !== pane.context
            )
              changed = updatePane(changed, pane.id, withoutPreview);
          }
      }
      const next = settle(changed, registry);
      if (history) {
        past.push(snapshot(state));
        if (past.length > limit) past.shift();
        future.length = 0;
      }
      state = next;
      emit();
    },
    run(
      command: string | CommandDefinition,
      input: CommandInput = {},
      options: RunOptions = {}
    ): never {
      const name =
        typeof command === 'string'
          ? command
          : registry.commandNames.get(command);
      const definition = name ? registry.commands.get(name) : undefined;
      if (!name || !definition)
        throw new Error(
          typeof command === 'string'
            ? `There is no command "${command}".`
            : `"${command.title}" is not registered: add it to an extension's commands.`
        );
      const args = checkArgs(name, definition.args ?? {}, input);
      const printed: string[] = [];
      const said = (output: string | void) =>
        [...printed, ...(output ? [output] : [])].join('\n') || undefined;
      const result = definition.run(store, args, {
        name,
        services,
        signal: options.signal ?? never,
        print(text) {
          if (options.print) options.print(text);
          else printed.push(text);
        },
        ...(options.key ? { key: options.key } : {}),
      });
      // The overloads give callers the type; here it is one of the two.
      return (
        result instanceof Promise ? result.then(said) : said(result)
      ) as never;
    },
    services,
    undo: () => restore(past, future),
    redo: () => restore(future, past),
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
  };

  if (!saved) {
    const frame = options.frame && registry.frames.get(options.frame);
    const layout = options.layout && registry.layouts.get(options.layout);
    if (options.frame && !frame)
      throw new Error(`There is no frame "${options.frame}".`);
    if (options.layout && !layout)
      throw new Error(`There is no layout "${options.layout}".`);
    const taken = idsIn(state);
    if (frame) {
      taken.clear();
      state = {
        ...state,
        frame: withIds(frame.build(), taken),
        frameName: options.frame!,
      };
    }
    if (layout)
      state = {
        ...state,
        content: withIds(layout.build(), taken),
        layoutName: options.layout!,
      };
    state = settle(state, registry);
  }

  return store;
}

// What an extension keeps outside of undo and saving, under its own id.
export function setTransient(
  store: WorkspaceStore,
  extension: string,
  value: JsonObject
): void {
  store.update(
    (state) => ({
      ...state,
      transient: { ...state.transient, [extension]: value },
    }),
    { history: false }
  );
}
