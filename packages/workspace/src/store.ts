import type { CommandArgs, WorkspaceExtension } from './extension.ts';
import type { JsonObject } from './json.ts';
import { emptyState, idsIn, withIds, type WorkspaceState } from './model.ts';
import { createRegistry, type Registry } from './registry.ts';
import { workspaceExtension } from './workspace-extension.ts';

export type ChangeOptions = {
  // False keeps the change out of undo. Focus and overlays use this.
  history?: boolean;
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
  // Runs a registered command by its full name.
  run(command: string, args?: CommandArgs): void;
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
  state?: WorkspaceState;
  // How many changes undo remembers.
  historyLimit?: number;
};

// What undo restores: the trees, and nothing an extension marked transient.
type Snapshot = Pick<
  WorkspaceState,
  'frame' | 'content' | 'frameName' | 'layoutName' | 'focus'
>;
const snapshot = (state: WorkspaceState): Snapshot => ({
  frame: state.frame,
  content: state.content,
  frameName: state.frameName,
  layoutName: state.layoutName,
  focus: state.focus,
});

export function createWorkspaceStore(
  options: WorkspaceOptions
): WorkspaceStore {
  const registry = createRegistry([workspaceExtension, ...options.extensions]);
  const limit = options.historyLimit ?? 100;
  const listeners = new Set<() => void>();
  const past: Snapshot[] = [];
  const future: Snapshot[] = [];
  let state = options.state ?? emptyState();

  const emit = () => listeners.forEach((listener) => listener());
  const restore = (from: Snapshot[], to: Snapshot[]) => {
    const target = from.pop();
    if (!target) return;
    to.push(snapshot(state));
    state = { ...state, ...target, overlay: [] };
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
      const next = change(state);
      if (next === state) return;
      if (history) {
        past.push(snapshot(state));
        if (past.length > limit) past.shift();
        future.length = 0;
      }
      state = next;
      emit();
    },
    run(name, args = {}) {
      const command = registry.commands.get(name);
      if (!command) throw new Error(`There is no command "${name}".`);
      for (const [param, spec] of Object.entries(command.params ?? {}))
        if (spec.required && args[param] === undefined)
          throw new Error(`"${name}" needs ${param}.`);
      command.run(store, args);
    },
    undo: () => restore(past, future),
    redo: () => restore(future, past),
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
  };

  if (!options.state) {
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
