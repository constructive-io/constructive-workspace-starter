import type { PaneDefinition } from './extension.ts';
import {
  findPane,
  panesIn,
  updatePane,
  withoutEmptyBranches,
  type ContentRoot,
  type Follow,
  type LayoutNode,
  type PaneNode,
  type TabsNode,
  type WorkspaceState,
} from './model.ts';

// A pane is a process, and its id is the process id. There is no second
// table: what a process is doing is the pane's context and its selection.
//
// A pane with `follow` set is a follower. It has no process of its own and
// shows its leader's: the active pane, or one pane by id. Any pane kind
// can follow, and no pane kind has to do anything to be followed.
//
// Three things about the content are derived here after every change and
// never set by hand, so they cannot go stale:
//
//   recent  the content panes, last used first
//   active  the first pane in `recent` that is not a follower
//   target  the first pane in `recent` that is targetable

type Panes = { readonly panes: ReadonlyMap<string, PaneDefinition> };

const NONE: readonly string[] = Object.freeze([]);

// Whether "open in the target" may land on this pane. A follower never is.
// Else the pane says, then its definition, and it is when neither does.
export function isTargetable(pane: PaneNode, registry: Panes): boolean {
  if (pane.follow) return false;
  return pane.targetable ?? registry.panes.get(pane.kind)?.targetable ?? true;
}

// The pane whose process `id` shows: itself, or its leader when it
// follows. Undefined when there is no such pane, or it follows the active
// pane and there is none.
export function leaderOf(
  state: WorkspaceState,
  id: string
): PaneNode | undefined {
  const pane = findPane(state, id);
  if (!pane?.follow) return pane;
  const active = state.active ? findPane(state, state.active) : undefined;
  if (pane.follow === 'active') return active;
  const leader = findPane(state, pane.follow.pane);
  // Followers in the content are repaired by `settle`. This covers a frame
  // pane whose leader closed.
  return leader && !leader.follow ? leader : active;
}

export type Followed = {
  // The pane whose process is shown.
  readonly leader: PaneNode | undefined;
  // What is selected in it.
  readonly selection: readonly string[];
};

// What a pane shows of its process: its own context and selection, or its
// leader's when it follows.
export function followed(state: WorkspaceState, id: string): Followed {
  const leader = leaderOf(state, id);
  return {
    leader,
    selection: (leader && state.selection[leader.id]) ?? NONE,
  };
}

// What is selected in a pane, or in its leader when it follows.
export const selectionOf = (state: WorkspaceState, id: string) =>
  followed(state, id).selection;

// The panes that show the process of `id`.
export function followersOf(state: WorkspaceState, id: string): PaneNode[] {
  return [...panesIn(state.frame), ...panesIn(state.content)].filter(
    (pane) => pane.follow && leaderOf(state, pane.id)?.id === id
  );
}

// Selects `items` in a pane. A follower has no selection: it is its
// leader's that changes.
export function select(
  state: WorkspaceState,
  id: string,
  items: readonly string[]
): WorkspaceState {
  const leader = leaderOf(state, id);
  if (!leader) return state;
  const now = state.selection[leader.id] ?? NONE;
  if (now.length === items.length && now.every((item, i) => item === items[i]))
    return state;
  return { ...state, selection: { ...state.selection, [leader.id]: items } };
}

// Makes a content pane a follower, or with `undefined` gives it its own
// process back. A leader is not a follower: following one follows its
// leader instead.
export function follow(
  state: WorkspaceState,
  id: string,
  leader: Follow | undefined
): WorkspaceState {
  if (leader && leader !== 'active') {
    if (leader.pane === id) throw new Error('A pane does not follow itself.');
    const found = leaderOf(state, leader.pane);
    if (!found) throw new Error(`There is no pane "${leader.pane}".`);
    if (found.id === id)
      throw new Error(`"${leader.pane}" already follows "${id}".`);
    leader = { pane: found.id };
  }
  return updatePane(state, id, ({ follow: _, ...pane }) =>
    leader ? { ...pane, follow: leader } : pane
  );
}

// The tab a group shows: the one used last.
export function shownTab(state: WorkspaceState, tabs: TabsNode): PaneNode {
  const ids = new Set(tabs.children.map((pane) => pane.id));
  const shown = state.recent.find((id) => ids.has(id));
  return tabs.children.find((pane) => pane.id === shown) ?? tabs.children[0]!;
}

// The tabs a pane is in, if it is in any.
export function tabsOf(
  state: WorkspaceState,
  id: string
): TabsNode | undefined {
  const visit = (node: LayoutNode | null): TabsNode | undefined => {
    if (!node || node.type === 'pane' || node.type === 'content') return;
    if (node.type === 'tabs')
      return node.children.some((pane) => pane.id === id) ? node : undefined;
    for (const child of node.children) {
      const found = visit(child);
      if (found) return found;
    }
    return;
  };
  return visit(state.content);
}

// Where a resource opened from `id` goes: the pane it is linked to, else
// the target.
export function routeOf(state: WorkspaceState, id?: string): string | null {
  const from = id ? findPane(state, id) : undefined;
  return from?.link && findPane(state, from.link) ? from.link : state.target;
}

export type Process = {
  // The pane id.
  readonly id: string;
  readonly kind: string;
  // For a follower: what it follows, and the pane that is right now.
  readonly follow?: Follow;
  readonly leader?: string;
  readonly followers: readonly string[];
  readonly active: boolean;
  readonly target: boolean;
  readonly selection: readonly string[];
};

// Every content pane as a process, last used first.
export function processes(state: WorkspaceState): Process[] {
  const panes = new Map(panesIn(state.content).map((pane) => [pane.id, pane]));
  return state.recent.flatMap((id) => {
    const pane = panes.get(id);
    if (!pane) return [];
    const leader = pane.follow ? leaderOf(state, id)?.id : undefined;
    return {
      id,
      kind: pane.kind,
      ...(pane.follow ? { follow: pane.follow } : {}),
      ...(leader ? { leader } : {}),
      followers: followersOf(state, id).map((follower) => follower.id),
      active: state.active === id,
      target: state.target === id,
      selection: selectionOf(state, id),
    };
  });
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((item, index) => item === b[index]);

// Brings what is derived back in line with the trees. The store runs it
// after every change, so a change sets `content` and `focus` and nothing
// else. It gives back the state it was given when nothing was out of line.
export function settle(state: WorkspaceState, registry: Panes): WorkspaceState {
  const frame: LayoutNode = withoutEmptyBranches(state.frame) ?? {
    type: 'content',
    id: 'content',
  };
  let content = state.content && withoutEmptyBranches(state.content);
  let panes = panesIn(content);
  const ids = new Set(panes.map((pane) => pane.id));

  // A follower whose leader closed follows the active pane. One that
  // follows a follower follows that one's leader. A link to a closed pane
  // is dropped.
  const byId = new Map(panes.map((pane) => [pane.id, pane]));
  const repaired = (pane: PaneNode): PaneNode => {
    let next = pane;
    if (pane.follow && pane.follow !== 'active') {
      const leader = byId.get(pane.follow.pane);
      const through =
        leader?.follow && leader.follow !== 'active'
          ? byId.get(leader.follow.pane)
          : undefined;
      if (!leader || leader.id === pane.id)
        next = { ...next, follow: 'active' };
      else if (leader.follow)
        next = {
          ...next,
          follow:
            through && !through.follow && through.id !== pane.id
              ? { pane: through.id }
              : 'active',
        };
    }
    if (pane.link && !ids.has(pane.link)) {
      const { link: _, ...rest } = next;
      next = rest;
    }
    return next;
  };
  const visit = (node: ContentRoot): ContentRoot => {
    if (node.type === 'pane') return repaired(node);
    const children = node.children.map((child) =>
      child.type === 'content' ? child : visit(child)
    );
    return children.every((child, index) => child === node.children[index])
      ? node
      : ({ ...node, children } as ContentRoot);
  };
  if (content) {
    content = visit(content);
    if (content !== state.content) panes = panesIn(content);
  }

  // Last used first: the focused pane, then the order there was, then any
  // pane that is new, in the order of the tree.
  const focused = state.focus !== null && ids.has(state.focus);
  const kept = state.recent.filter(
    (id) => ids.has(id) && !(focused && id === state.focus)
  );
  const known = new Set(kept);
  const built = [
    ...(focused ? [state.focus!] : []),
    ...kept,
    ...panes
      .map((pane) => pane.id)
      .filter((id) => !known.has(id) && !(focused && id === state.focus)),
  ];
  const recent = same(built, state.recent) ? state.recent : built;

  const live = new Map(panes.map((pane) => [pane.id, pane]));
  const active = recent.find((id) => !live.get(id)!.follow) ?? null;
  const target =
    recent.find((id) => isTargetable(live.get(id)!, registry)) ?? null;

  // A closed pane has no selection.
  const stale = Object.keys(state.selection).some((id) => !findIn(state, id));
  const selection = stale
    ? Object.fromEntries(
        Object.entries(state.selection).filter(([id]) => findIn(state, id))
      )
    : state.selection;

  if (
    frame === state.frame &&
    content === state.content &&
    recent === state.recent &&
    active === state.active &&
    target === state.target &&
    selection === state.selection
  )
    return state;
  return { ...state, frame, content, recent, active, target, selection };
}

const findIn = (state: WorkspaceState, id: string) =>
  findPane(state, id) !== undefined;
