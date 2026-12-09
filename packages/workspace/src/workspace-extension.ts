import { arg } from './args.ts';
import { describeCommand, findCommand, usage } from './command-line.ts';
import { defineCommand, defineExtension, API_VERSION } from './extension.ts';
import type { JsonObject } from './json.ts';
import {
  allPanes,
  findPane,
  idsIn,
  insertBeside,
  panesIn,
  updateNode,
  withIds,
  type Direction,
  type PaneNode,
  type SplitNode,
  type WorkspaceState,
} from './model.ts';
import type { WorkspaceStore } from './store.ts';

const quiet = { history: false } as const;

function requirePane(store: WorkspaceStore, kind: string) {
  const definition = store.registry.panes.get(kind);
  if (!definition) throw new Error(`There is no pane "${kind}".`);
  return definition;
}

// The pane a command acts on when it is not told which: the focused one if
// it is in the content, else the last pane of the content.
function current(state: WorkspaceState): PaneNode | undefined {
  const panes = panesIn(state.content);
  return panes.find((pane) => pane.id === state.focus) ?? panes.at(-1);
}

export function openPane(
  store: WorkspaceStore,
  kind: string,
  options: { context?: JsonObject; direction?: Direction; id?: string } = {}
): void {
  const definition = requirePane(store, kind);
  store.update((state) => {
    if (definition.single) {
      const open = allPanes(state).find((pane) => pane.kind === kind);
      if (open)
        return state.focus === open.id ? state : { ...state, focus: open.id };
    }
    const taken = idsIn(state);
    const added = withIds(
      {
        type: 'pane',
        kind,
        context: options.context ?? definition.initialContext ?? {},
        ...(options.id ? { id: options.id } : {}),
      },
      taken
    );
    const anchor = current(state);
    const content: PaneNode | SplitNode =
      state.content && anchor
        ? insertBeside(
            state.content,
            anchor.id,
            added,
            options.direction ?? 'row',
            taken
          )
        : added;
    return { ...state, content, focus: added.id };
  });
}

export function closePane(store: WorkspaceStore, id?: string): void {
  store.update((state) => {
    const target = id ? findPane(state, id) : current(state);
    if (!target) {
      if (id) throw new Error(`There is no pane "${id}".`);
      return state;
    }
    if (state.overlay.includes(target))
      return {
        ...state,
        overlay: state.overlay.filter((pane) => pane !== target),
      };
    if (target.locked) throw new Error(`"${target.id}" is locked.`);
    if (!panesIn(state.content).includes(target))
      throw new Error(
        `"${target.id}" is part of the frame; change the frame instead.`
      );
    const content = updateNode(state.content, target.id, () => null) as
      PaneNode | SplitNode | null;
    const focus =
      state.focus === target.id
        ? (panesIn(content).at(-1)?.id ?? null)
        : state.focus;
    return { ...state, content, focus };
  });
}

// The extension the core registers itself. Its commands are the only way
// chrome and other extensions change the workspace.
export const workspaceExtension = defineExtension({
  id: 'workspace',
  apiVersion: API_VERSION,
  commands: {
    open: defineCommand({
      title: 'Open a pane',
      args: {
        kind: arg
          .string()
          .describe('The pane kind, such as hello.greeting')
          .options((store) =>
            [...store.registry.panes]
              .filter(([, pane]) => !pane.internal)
              .map(([kind]) => kind)
          ),
        direction: arg
          .enum(['row', 'column'])
          .default('row')
          .alias('d')
          .describe('row (beside) or column (below)'),
      },
      run: (store, { kind, direction }) => openPane(store, kind, { direction }),
    }),
    close: defineCommand({
      title: 'Close a pane',
      args: {
        id: arg
          .string()
          .optional()
          .describe('The pane to close; the focused one when left out')
          .options((store) =>
            panesIn(store.getState().content).map((p) => p.id)
          ),
      },
      run: (store, { id }) => closePane(store, id),
    }),
    focus: defineCommand({
      title: 'Focus a pane',
      history: false,
      args: {
        id: arg
          .string()
          .options((store) => allPanes(store.getState()).map((p) => p.id)),
      },
      run(store, { id }) {
        if (!findPane(store.getState(), id))
          throw new Error(`There is no pane "${id}".`);
        store.update(
          (state) => (state.focus === id ? state : { ...state, focus: id }),
          quiet
        );
      },
    }),
    layout: defineCommand({
      title: 'Switch layout',
      description: 'Replaces the content. The frame stays.',
      args: {
        name: arg
          .string()
          .options((store) => [...store.registry.layouts.keys()]),
      },
      run(store, { name }) {
        const layout = store.registry.layouts.get(name);
        if (!layout) throw new Error(`There is no layout "${name}".`);
        store.update((state) => {
          const taken = idsIn({ ...state, content: null });
          const content = withIds(layout.build(), taken);
          return {
            ...state,
            content,
            layoutName: name,
            focus: panesIn(content)[0]?.id ?? null,
          };
        });
      },
    }),
    frame: defineCommand({
      title: 'Switch frame',
      description: 'Replaces the chrome around the content. The content stays.',
      args: {
        name: arg
          .string()
          .options((store) => [...store.registry.frames.keys()]),
      },
      run(store, { name }) {
        const frame = store.registry.frames.get(name);
        if (!frame) throw new Error(`There is no frame "${name}".`);
        store.update((state) => {
          const taken = idsIn({ ...state, frame: { type: 'content', id: '' } });
          taken.delete('');
          return {
            ...state,
            frame: withIds(frame.build(), taken),
            frameName: name,
          };
        });
      },
    }),
    overlay: defineCommand({
      title: 'Show a pane above the workspace',
      history: false,
      internal: true,
      args: { kind: arg.string() },
      run(store, { kind }) {
        const definition = requirePane(store, kind);
        store.update((state) => {
          if (state.overlay.some((pane) => pane.kind === kind)) return state;
          const added = withIds(
            {
              type: 'pane',
              kind,
              context: definition.initialContext ?? {},
            },
            idsIn(state)
          );
          return { ...state, overlay: [...state.overlay, added] };
        }, quiet);
      },
    }),
    dismiss: defineCommand({
      title: 'Dismiss what is above the workspace',
      history: false,
      internal: true,
      run(store) {
        store.update(
          (state) =>
            state.overlay.length
              ? { ...state, overlay: state.overlay.slice(0, -1) }
              : state,
          quiet
        );
      },
    }),
    help: defineCommand({
      title: 'List the commands, or explain one',
      history: false,
      args: {
        command: arg
          .string()
          .optional()
          .options((store) =>
            [...store.registry.commands]
              .filter(([, command]) => !command.internal)
              .map(([name]) => name)
          ),
      },
      run(store, { command }) {
        const { registry } = store;
        if (command) {
          const name = findCommand(registry, command);
          const definition = registry.commands.get(name)!;
          if (definition.internal)
            throw new Error(`There is no command "${command}".`);
          return describeCommand(name, definition);
        }
        return [...registry.commands]
          .filter(([, definition]) => !definition.internal)
          .map(
            ([name, definition]) =>
              `${usage(name, definition)}  ${definition.title}`
          )
          .join('\n');
      },
    }),
    undo: defineCommand({
      title: 'Undo',
      history: false,
      run: (store) => store.undo(),
    }),
    redo: defineCommand({
      title: 'Redo',
      history: false,
      run: (store) => store.redo(),
    }),
  },
});
