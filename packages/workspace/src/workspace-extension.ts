import { arg } from './args.ts';
import { describeCommand, findCommand, usage } from './command-line.ts';
import { directionalNeighbor, focusDirections } from './directional-focus.ts';
import { defineCommand, defineExtension, API_VERSION } from './extension.ts';
import type { JsonObject } from './json.ts';
import { describeKeys, keyPath } from './keys.ts';
import {
  allPanes,
  findPane,
  idsIn,
  insertBeside,
  insertTab,
  isPaneCloseable,
  panesIn,
  updateNode,
  updatePane,
  walk,
  withIds,
  withoutPreview,
  type ContentRoot,
  type Direction,
  type Follow,
  type LayoutNode,
  type PaneNode,
  type WorkspaceState,
} from './model.ts';
import { follow, processes, routeOf, select, tabsOf } from './process.ts';
import type { WorkspaceStore } from './store.ts';

const quiet = { history: false } as const;

function requirePane(store: WorkspaceStore, kind: string) {
  const definition = store.registry.panes.get(kind);
  if (!definition) throw new Error(`There is no pane "${kind}".`);
  return definition;
}

// The pane a command acts on when it is not told which: the content pane
// used last, which is the focused one when the focus is in the content and
// still a content pane when the focus is in the frame. With no focus at
// all nothing has been used yet, and it is the last pane of the content.
function current(state: WorkspaceState): PaneNode | undefined {
  const panes = panesIn(state.content);
  if (state.focus === null) return panes.at(-1);
  return panes.find((pane) => pane.id === state.recent[0]) ?? panes.at(-1);
}

const contentPane = (state: WorkspaceState, id: string): PaneNode => {
  const found = panesIn(state.content).find((pane) => pane.id === id);
  if (!found) throw new Error(`There is no pane "${id}" in the content.`);
  return found;
};

const contentIds = (store: WorkspaceStore) =>
  panesIn(store.getState().content).map((pane) => pane.id);

// 'active', or a pane id.
const toFollow = (leader: string): Follow =>
  leader === 'active' ? 'active' : { pane: leader };

export type OpenOptions = {
  context?: JsonObject;
  id?: string;
  // Beside the pane in use (the default), or below it.
  direction?: Direction;
  // As a tab instead of a split: with the target, or with the pane `from`
  // is linked to.
  tab?: boolean;
  preview?: boolean;
  // The pane that asked, for `tab`: its link decides where the tab goes.
  from?: string;
  // Opens it as a follower of the active pane, or of one pane by id.
  follow?: Follow;
};

export function openPane(
  store: WorkspaceStore,
  kind: string,
  options: OpenOptions = {}
): void {
  const definition = requirePane(store, kind);
  store.update((state) => {
    if (definition.single) {
      const open = allPanes(state).find((pane) => pane.kind === kind);
      if (open) {
        const next = options.preview
          ? state
          : updatePane(state, open.id, withoutPreview);
        return next.focus === open.id ? next : { ...next, focus: open.id };
      }
    }
    const taken = idsIn(state);
    const added = withIds(
      {
        type: 'pane',
        kind,
        context: options.context ?? definition.initialContext ?? {},
        ...(options.preview ? { preview: true } : {}),
        ...(options.id ? { id: options.id } : {}),
      },
      taken
    );
    const anchor = current(state);
    const route =
      options.tab || options.preview
        ? (routeOf(state, options.from) ??
          (options.preview ? anchor?.id : null))
        : null;
    const content: ContentRoot = !state.content
      ? added.preview
        ? {
            ...withIds({ type: 'tabs', children: [] }, taken),
            children: [added],
          }
        : added
      : route
        ? insertTab(state.content, route, added, taken)
        : anchor
          ? insertBeside(
              state.content,
              anchor.id,
              added,
              options.direction ?? 'row',
              taken
            )
          : added;
    const next = { ...state, content, focus: added.id };
    return options.follow ? follow(next, added.id, options.follow) : next;
  });
}

export function closePane(store: WorkspaceStore, id?: string): void {
  store.update((state) => {
    const target = id ? findPane(state, id) : current(state);
    if (!target) {
      if (id) throw new Error(`There is no pane "${id}".`);
      return state;
    }
    if (!isPaneCloseable(target))
      throw new Error(
        target.locked
          ? `"${target.id}" is locked.`
          : `"${target.id}" cannot be closed.`
      );
    if (state.overlay.includes(target))
      return {
        ...state,
        overlay: state.overlay.filter((pane) => pane !== target),
      };
    if (!panesIn(state.content).includes(target))
      throw new Error(
        `"${target.id}" is part of the frame; change the frame instead.`
      );
    const content = updateNode(
      state.content,
      target.id,
      () => null
    ) as ContentRoot | null;
    // The pane used before this one takes the focus. Followers, links, the
    // target and the shown tab are put right by the store (see `settle`).
    const focus =
      state.focus === target.id
        ? (state.recent.find((other) => other !== target.id) ?? null)
        : state.focus;
    return { ...state, content, focus };
  });
}

export type MovePaneOptions = { to?: string; direction?: Direction };

export function movePane(
  store: WorkspaceStore,
  id: string,
  { to, direction = 'row' }: MovePaneOptions = {}
): void {
  store.update((state) => {
    const pane = contentPane(state, id);
    const source = tabsOf(state, id);
    const destination = to
      ? [...walk(state.content)].find((node) => node.id === to)
      : undefined;
    if (to && destination?.type !== 'pane' && destination?.type !== 'tabs')
      throw new Error(`There is no pane or tab group "${to}" in the content.`);
    if (
      to === id ||
      (source &&
        (to === source.id || source.children.some((child) => child.id === to)))
    )
      return state;
    if (!to && !source) return state;
    const sibling = source?.children.find((child) => child.id !== id);
    const { hidden: _, ...moved } = withoutPreview(pane);
    if (!to && source && !sibling) {
      const content = updateNode(state.content, source.id, () => {
        const { size: _, ...leaf } = moved;
        return source.size ? { ...leaf, size: source.size } : leaf;
      }) as ContentRoot;
      return { ...state, content, focus: id };
    }

    const content = updateNode(state.content, id, () => null) as ContentRoot;
    const taken = idsIn(state);
    const anchor = to ?? sibling!.id;
    return {
      ...state,
      focus: id,
      content: to
        ? insertTab(content, anchor, moved, taken)
        : insertBeside(content, anchor, moved, direction, taken),
    };
  });
}

// Shows or hides a node of the frame or the content, by id. Showing it
// focuses its first pane; hiding it gives the focus back to the content
// pane used last. With `show` left out it is the other way from now.
export function toggleNode(
  store: WorkspaceStore,
  id: string,
  show?: boolean
): void {
  store.update((state) => {
    const found = [...walk(state.frame), ...walk(state.content)].find(
      (node) => node.id === id
    );
    if (!found) throw new Error(`There is nothing with the id "${id}".`);
    if ([...walk(found)].some((node) => node.type === 'content'))
      throw new Error('The content is not hidden; hide what is beside it.');
    if (found.type === 'pane' && tabsOf(state, id))
      throw new Error(`"${id}" is a tab; hide its group of tabs or close it.`);
    const hidden = show === undefined ? !found.hidden : !show;
    if (hidden === (found.hidden ?? false)) return state;
    const change = (node: LayoutNode): LayoutNode => {
      const { hidden: _, ...rest } = node;
      return hidden ? { ...rest, hidden } : rest;
    };
    const inside = new Set(panesIn(found).map((pane) => pane.id));
    const focus = hidden
      ? state.focus !== null && inside.has(state.focus)
        ? (state.recent.find((other) => !inside.has(other)) ?? null)
        : state.focus
      : (panesIn(found)[0]?.id ?? state.focus);
    return {
      ...state,
      frame: updateNode(state.frame, id, change) ?? state.frame,
      content: updateNode(state.content, id, change) as ContentRoot | null,
      focus,
    };
  }, quiet);
}

// The extension the core registers itself. Its commands are the only way
// chrome and other extensions change the workspace.
export const workspaceExtension = defineExtension({
  id: 'workspace',
  apiVersion: API_VERSION,
  keys: focusDirections.map((direction) => ({
    key: `mod+alt+arrow${direction}`,
    command: 'workspace.focus-direction',
    args: { direction },
    when: { region: 'content' },
  })),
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
        tab: arg
          .boolean()
          .optional()
          .alias('t')
          .describe('As a tab with the target pane'),
        preview: arg
          .boolean()
          .optional()
          .describe('Open as a replaceable preview tab'),
        follow: arg
          .string()
          .optional()
          .alias('f')
          .describe('Open it as a follower of: active, or a pane id')
          .options((store) => ['active', ...contentIds(store)]),
      },
      run: (store, { kind, direction, tab, preview, follow: leader }) =>
        openPane(store, kind, {
          direction,
          ...(tab ? { tab } : {}),
          ...(preview ? { preview } : {}),
          ...(leader ? { follow: toFollow(leader) } : {}),
        }),
    }),
    follow: defineCommand({
      title: 'Make a pane follow another',
      description:
        'The pane shows the process of its leader instead of its own.',
      args: {
        id: arg.string().describe('The pane that follows').options(contentIds),
        leader: arg
          .string()
          .default('active')
          .describe('active (whichever pane that is), or a pane id')
          .options((store) => ['active', ...contentIds(store)]),
      },
      run(store, { id, leader }) {
        store.update((state) => {
          contentPane(state, id);
          return follow(state, id, toFollow(leader));
        });
      },
    }),
    unfollow: defineCommand({
      title: 'Give a pane its own process back',
      args: {
        id: arg.string().options((store) =>
          panesIn(store.getState().content)
            .filter((pane) => pane.follow)
            .map((pane) => pane.id)
        ),
      },
      run(store, { id }) {
        store.update((state) => {
          contentPane(state, id);
          return follow(state, id, undefined);
        });
      },
    }),
    targetable: defineCommand({
      title: 'Let a pane be the target, or not',
      args: {
        id: arg.string().options(contentIds),
        off: arg.boolean().optional().describe('Never the target'),
      },
      run(store, { id, off }) {
        store.update((state) => {
          contentPane(state, id);
          return updatePane(state, id, (pane) => ({
            ...pane,
            targetable: !off,
          }));
        });
      },
    }),
    link: defineCommand({
      title: 'Send what a pane opens to another pane',
      description: 'Without `to`, the link is removed and the target is used.',
      args: {
        id: arg.string().options(contentIds),
        to: arg.string().optional().options(contentIds),
      },
      run(store, { id, to }) {
        store.update((state) => {
          contentPane(state, id);
          if (to) contentPane(state, to);
          if (to === id) throw new Error('A pane is not linked to itself.');
          return updatePane(state, id, ({ link: _, ...pane }) =>
            to ? { ...pane, link: to } : pane
          );
        });
      },
    }),
    select: defineCommand({
      title: 'Select in a pane',
      description: 'With no items, nothing is selected.',
      history: false,
      args: {
        id: arg.string().options(contentIds),
        items: arg.array(arg.string()).default([]),
      },
      run(store, { id, items }) {
        store.update((state) => {
          contentPane(state, id);
          return select(state, id, items);
        }, quiet);
      },
    }),
    ps: defineCommand({
      title: 'List the panes as processes',
      history: false,
      run(store) {
        return processes(store.getState())
          .map((process) =>
            [
              process.id,
              process.kind,
              ...(process.active ? ['active'] : []),
              ...(process.target ? ['target'] : []),
              ...(process.follow
                ? [
                    process.follow === 'active'
                      ? `follows active (${process.leader ?? 'none'})`
                      : `follows ${process.leader}`,
                  ]
                : []),
              ...(process.followers.length
                ? [`followed by ${process.followers.join(', ')}`]
                : []),
              ...(process.selection.length
                ? [`selected: ${process.selection.join(', ')}`]
                : []),
            ].join('  ')
          )
          .join('\n');
      },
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
    pin: defineCommand({
      title: 'Keep a preview pane open',
      args: {
        id: arg.string().optional().options(contentIds),
      },
      run(store, { id }) {
        store.update((state) => {
          const pane = id ? contentPane(state, id) : current(state);
          return pane ? updatePane(state, pane.id, withoutPreview) : state;
        });
      },
    }),
    move: defineCommand({
      title: 'Move a pane into or out of tabs',
      args: {
        id: arg.string().options(contentIds),
        to: arg
          .string()
          .optional()
          .describe(
            'Destination pane or tab group. Omit to split the tab out.'
          ),
        direction: arg.enum(['row', 'column']).default('row').alias('d'),
      },
      run: (store, { id, to, direction }) =>
        movePane(store, id, { ...(to ? { to } : {}), direction }),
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
    'focus-direction': defineCommand({
      title: 'Focus the pane in a direction',
      history: false,
      args: { direction: arg.enum(focusDirections) },
      run(store, { direction }, { key }) {
        const id = directionalNeighbor(
          store.getState(),
          direction,
          key?.layoutBounds
        );
        if (id) store.run('workspace.focus', { id });
        else key?.pass();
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
    toggle: defineCommand({
      title: 'Show or hide a part of the workspace',
      description:
        'Shows a hidden pane or split, such as a drawer, and focuses it; hides one that is shown.',
      history: false,
      args: {
        id: arg
          .string()
          .describe('The id of the pane, split or tabs')
          .options((store) => {
            const state = store.getState();
            return [...walk(state.frame), ...walk(state.content)]
              .filter((node) => node.type !== 'content')
              .map((node) => node.id);
          }),
        show: arg
          .boolean()
          .optional()
          .describe('--show or --no-show; left out, the other way from now'),
      },
      run: (store, { id, show }) => toggleNode(store, id, show),
    }),
    keys: defineCommand({
      title: 'List the keys, or set the way a key travels',
      description:
        'Lists every key with its level and command, and the path a key takes now. With up or down, sets whether a key goes from the selection out to the workspace (up) or from the workspace in (down).',
      history: false,
      args: {
        order: arg
          .enum(['up', 'down'])
          .optional()
          .describe('up: innermost level first; down: the workspace first'),
      },
      run(store, { order }) {
        if (order) {
          store.update(
            (state) =>
              (state.keyOrder ?? 'up') === order
                ? state
                : { ...state, keyOrder: order },
            quiet
          );
          return `Keys travel ${order}.`;
        }
        const state = store.getState();
        const path = keyPath(state).map(
          (stop) =>
            stop.level +
            (stop.level === 'pane' || stop.level === 'selection'
              ? ` (${stop.pane!.id})`
              : stop.level === 'tabs'
                ? ` (${stop.tabs})`
                : stop.level === 'region'
                  ? ` (${stop.region})`
                  : '')
        );
        const order_ = state.keyOrder ?? 'up';
        return [
          describeKeys(store),
          `path, ${order_}: ${(order_ === 'down' ? path.reverse() : path).join(' > ')}`,
        ]
          .filter(Boolean)
          .join('\n');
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
