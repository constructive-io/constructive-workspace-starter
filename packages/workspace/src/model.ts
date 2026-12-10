import type { JsonObject } from './json.ts';

// How much room a node takes inside its parent split.
//   flex:  a share of what is left over (the default, 1).
//   fixed: a number of pixels. Bars use this.
//   auto:  as big as its content.
export type Size =
  { readonly flex: number } | { readonly fixed: number } | 'auto';

export const flex = (share = 1): Size => ({ flex: share });
export const fixed = (pixels: number): Size => ({ fixed: pixels });

export type Direction = 'row' | 'column';

type NodeBase = {
  readonly id: string;
  readonly size?: Size;
  // A hidden node keeps its place in the tree and takes no room: a drawer
  // that is closed. `workspace.toggle` shows and hides one.
  readonly hidden?: boolean;
};

// The way a key travels (see keys.ts). 'up' goes from what is selected in
// the pane in use out to the workspace, so the most specific binding gets
// it first. 'down' starts at the workspace and goes in.
export type KeyOrder = 'up' | 'down';

// A leaf: one registered pane kind and the JSON it keeps.
export type PaneNode<Context extends JsonObject = JsonObject> = NodeBase & {
  readonly type: 'pane';
  readonly kind: string;
  readonly context: Context;
  readonly title?: string;
  // The registered frame drawn around the pane, or 'none' for no frame.
  // Left out, the pane definition's own frame is used.
  readonly frame?: string;
  // A locked pane is not closed by `workspace.close`.
  readonly locked?: boolean;
  readonly closeable?: boolean;
  readonly preview?: boolean;
  // Set, the pane has no process of its own: it shows another pane's.
  // See process.ts.
  readonly follow?: Follow;
  // Whether the pane can be the target. Left out, its definition decides.
  readonly targetable?: boolean;
  // The id of the pane that what is opened from this one goes to, instead
  // of the target.
  readonly link?: string;
};

// Whose process a follower shows: the active one, whichever pane that is
// at the time, or one pane's, by id.
export type Follow = 'active' | { readonly pane: string };

export type SplitNode = NodeBase & {
  readonly type: 'split';
  readonly direction: Direction;
  readonly children: readonly LayoutNode[];
};

// Panes that share one place. One is shown at a time: the one used last
// (see `shownTab`), so which tab is shown is not stored here.
export type TabsNode = NodeBase & {
  readonly type: 'tabs';
  readonly children: readonly PaneNode[];
};

// Where a frame shows the workspace content. A frame has exactly one.
export type ContentNode = NodeBase & {
  readonly type: 'content';
};

export type LayoutNode = PaneNode | SplitNode | TabsNode | ContentNode;

// What the content of a workspace can be.
export type ContentRoot = PaneNode | SplitNode | TabsNode;

export type WorkspaceState = {
  // The chrome: bars and anything else around the content.
  readonly frame: LayoutNode;
  // What layouts replace. Null when no pane is open.
  readonly content: ContentRoot | null;
  // Panes drawn above everything, such as a command palette.
  readonly overlay: readonly PaneNode[];
  // The id of the pane in use.
  readonly focus: string | null;
  // The ids of the content panes, last used first.
  readonly recent: readonly string[];
  // The pane whose process followers show: the first pane in `recent` that
  // is not a follower. Derived after every change; never set.
  readonly active: string | null;
  // Where "open in the target" lands: the first pane in `recent` that is
  // targetable. Derived after every change; never set.
  readonly target: string | null;
  // What is selected in each pane, by pane id. A pane decides what the
  // strings name: paths, row ids, node ids.
  readonly selection: { readonly [pane: string]: readonly string[] };
  readonly frameName: string | null;
  readonly layoutName: string | null;
  // Left out of a saved state, 'up'.
  readonly keyOrder?: KeyOrder;
  // What extensions keep that is not saved or undone, by extension id.
  readonly transient: { readonly [extension: string]: JsonObject };
};

// --- drafts: nodes before they have ids -----------------------------------

export type PaneDraft = Omit<PaneNode, 'id'> & { readonly id?: string };
export type SplitDraft = Omit<SplitNode, 'id' | 'children'> & {
  readonly id?: string;
  readonly children: readonly LayoutDraft[];
};
export type TabsDraft = Omit<TabsNode, 'id' | 'children'> & {
  readonly id?: string;
  readonly children: readonly PaneDraft[];
};
export type ContentDraft = Omit<ContentNode, 'id'> & { readonly id?: string };
export type LayoutDraft = PaneDraft | SplitDraft | TabsDraft | ContentDraft;

export type PaneOptions<Context extends JsonObject = JsonObject> = {
  id?: string;
  context?: Context;
  title?: string;
  size?: Size;
  frame?: string;
  locked?: boolean;
  closeable?: boolean;
  hidden?: boolean;
  follow?: Follow;
  targetable?: boolean;
  link?: string;
};

export function pane<Context extends JsonObject = JsonObject>(
  kind: string,
  options: PaneOptions<Context> = {}
): PaneDraft {
  const { context, ...rest } = options;
  return { type: 'pane', kind, context: context ?? {}, ...rest };
}

type SplitOptions = { id?: string; size?: Size; hidden?: boolean };
const isDraft = (value: LayoutDraft | SplitOptions): value is LayoutDraft =>
  'type' in value;

function split(
  direction: Direction,
  parts: readonly (LayoutDraft | SplitOptions)[]
): SplitDraft {
  const options = parts.find((part) => !isDraft(part)) as
    SplitOptions | undefined;
  return {
    type: 'split',
    direction,
    children: parts.filter(isDraft),
    ...options,
  };
}

// row(a, b) puts a and b side by side; column(a, b) stacks them. An options
// object anywhere in the list sets the split's own id or size.
export const row = (...parts: (LayoutDraft | SplitOptions)[]) =>
  split('row', parts);
export const column = (...parts: (LayoutDraft | SplitOptions)[]) =>
  split('column', parts);
// tabs(a, b) puts a and b in one place, one shown at a time.
export const tabs = (...panes: PaneDraft[]): TabsDraft => ({
  type: 'tabs',
  children: panes,
});
export const content = (options: SplitOptions = {}): ContentDraft => ({
  type: 'content',
  ...options,
});

// --- reading ---------------------------------------------------------------

export function* walk(node: LayoutNode | null): Generator<LayoutNode> {
  if (!node) return;
  yield node;
  if (node.type === 'split' || node.type === 'tabs')
    for (const child of node.children) yield* walk(child);
}

export const panesIn = (node: LayoutNode | null): PaneNode[] =>
  [...walk(node)].filter((n): n is PaneNode => n.type === 'pane');

export const allPanes = (state: WorkspaceState): PaneNode[] => [
  ...panesIn(state.frame),
  ...panesIn(state.content),
  ...state.overlay,
];

export const findPane = (
  state: WorkspaceState,
  id: string
): PaneNode | undefined => allPanes(state).find((p) => p.id === id);

export const isPaneCloseable = (pane: PaneNode): boolean =>
  !pane.locked && pane.closeable !== false;

export const idsIn = (state: WorkspaceState): Set<string> =>
  new Set(
    [...walk(state.frame), ...walk(state.content), ...state.overlay].map(
      (node) => node.id
    )
  );

// --- writing ---------------------------------------------------------------

const stem = (draft: LayoutDraft) =>
  draft.type === 'pane' ? (draft.kind.split('.').pop() ?? 'pane') : draft.type;

// Gives every node of a draft an id no node in `taken` has. Ids are readable
// (editor, editor-2) because people type them.
export function withIds<T extends LayoutDraft>(
  draft: T,
  taken: Set<string>
): T extends PaneDraft
  ? PaneNode
  : T extends SplitDraft
    ? SplitNode
    : T extends TabsDraft
      ? TabsNode
      : ContentNode;
export function withIds(draft: LayoutDraft, taken: Set<string>): LayoutNode {
  let id = draft.id;
  if (!id || taken.has(id)) {
    const base = id ?? stem(draft);
    let n = 1;
    id = base;
    while (taken.has(id)) id = `${base}-${++n}`;
  }
  taken.add(id);
  if (draft.type === 'split')
    return {
      ...draft,
      id,
      children: draft.children.map((child) => withIds(child, taken)),
    };
  if (draft.type === 'tabs')
    return {
      ...draft,
      id,
      children: draft.children.map((child) => withIds(child, taken)),
    };
  return { ...draft, id };
}

// Applies `change` to the node with this id, wherever it is in the tree.
// Returning null removes the node; a split left with one child becomes that
// child, and one left with none is removed. Tabs do the same.
export function updateNode(
  root: LayoutNode | null,
  id: string,
  change: (node: LayoutNode) => LayoutNode | null
): LayoutNode | null {
  if (!root) return null;
  if (root.id === id) return change(root);
  if (root.type !== 'split' && root.type !== 'tabs') return root;
  let changed = false;
  const children: LayoutNode[] = [];
  for (const child of root.children) {
    const next = updateNode(child, id, change);
    if (next !== child) changed = true;
    if (next) children.push(next);
  }
  if (!changed) return root;
  if (children.length === 0) return null;
  if (children.length === 1 && root.children.length > 1) {
    const child = children[0]!;
    const only =
      root.type === 'tabs' && child.type === 'pane'
        ? withoutPreview(child)
        : child;
    // The survivor takes the place of the split, so it takes its size.
    return root.size ? { ...only, size: root.size } : stripSize(only);
  }
  if (root.type === 'tabs') {
    // Only panes are tabs: a tab changed into something else is refused.
    if (!children.every((child) => child.type === 'pane'))
      throw new Error('A tab is a pane.');
    return { ...root, children: children as PaneNode[] };
  }
  return { ...root, children };
}

export function withoutEmptyBranches<T extends LayoutNode>(root: T): T | null {
  if (root.type !== 'split' && root.type !== 'tabs') return root;
  const children = root.children.flatMap((child) => {
    const next = withoutEmptyBranches(child);
    return next ? [next] : [];
  });
  if (children.length === 0) return null;
  return children.length === root.children.length &&
    children.every((child, index) => child === root.children[index])
    ? root
    : { ...root, children };
}

function stripSize<T extends LayoutNode>(node: T): T {
  if (!node.size) return node;
  const { size: _size, ...rest } = node;
  return rest as T;
}

// Puts `added` beside the node `anchor`, in `direction`. When the anchor
// already sits in a split of that direction the new node joins it; otherwise
// the anchor is wrapped in a new split. A pane in tabs is not split from
// its tabs: the new node goes beside the whole group.
export function insertBeside(
  root: ContentRoot,
  anchor: string,
  added: LayoutNode,
  direction: Direction,
  taken: Set<string>,
  before = false
): ContentRoot {
  for (const node of walk(root))
    if (node.type === 'tabs' && node.children.some((c) => c.id === anchor))
      anchor = node.id;
  const place = (list: readonly LayoutNode[], at: number) => {
    const next = [...list];
    next.splice(before ? at : at + 1, 0, added);
    return next;
  };
  const visit = (node: LayoutNode): LayoutNode => {
    if (node.type === 'split') {
      const at = node.children.findIndex((child) => child.id === anchor);
      if (at >= 0 && node.direction === direction)
        return { ...node, children: place(node.children, at) };
      return { ...node, children: node.children.map(visit) };
    }
    if (node.id !== anchor || node.type === 'content') return node;
    const wrapper = withIds({ type: 'split', direction, children: [] }, taken);
    return {
      ...wrapper,
      ...(node.size ? { size: node.size } : {}),
      children: place([stripSize(node)], 0),
    };
  };
  return visit(root) as ContentRoot;
}

export function emptyState(): WorkspaceState {
  return {
    frame: { type: 'content', id: 'content' },
    content: null,
    overlay: [],
    focus: null,
    recent: [],
    active: null,
    target: null,
    selection: {},
    frameName: null,
    layoutName: null,
    keyOrder: 'up',
    transient: {},
  };
}

// Adds `added` as a tab beside the pane `anchor`: into the anchor's tabs
// when it has them, else the anchor becomes the first tab of new tabs.
export function insertTab(
  root: ContentRoot,
  anchor: string,
  added: PaneNode,
  taken: Set<string>
): ContentRoot {
  const visit = (node: LayoutNode): LayoutNode => {
    if (node.type === 'tabs') {
      const at = node.children.findIndex((child) => child.id === anchor);
      if (at < 0 && node.id !== anchor) return node;
      const children = [...node.children];
      const preview = added.preview
        ? children.findIndex((child) => child.preview && isPaneCloseable(child))
        : -1;
      if (preview >= 0) children.splice(preview, 1, added);
      else children.splice(at < 0 ? children.length : at + 1, 0, added);
      return { ...node, children };
    }
    if (node.type === 'split')
      return { ...node, children: node.children.map(visit) };
    if (node.type !== 'pane' || node.id !== anchor) return node;
    if (added.preview && node.preview && isPaneCloseable(node))
      return node.size ? { ...added, size: node.size } : added;
    const group = withIds({ type: 'tabs', children: [] }, taken);
    return {
      ...group,
      ...(node.size ? { size: node.size } : {}),
      children: [stripSize(node), added],
    };
  };
  return visit(root) as ContentRoot;
}

export function withoutPreview<T extends PaneNode>(node: T): T {
  if (!node.preview) return node;
  const { preview: _, ...rest } = node;
  return rest as T;
}

// Changes one pane of the content, wherever it is. The state it was given
// comes back when there is no such pane or nothing changed.
export function updatePane<Context extends JsonObject = JsonObject>(
  state: WorkspaceState,
  id: string,
  change: (pane: PaneNode<Context>) => PaneNode<Context>
): WorkspaceState {
  const content = updateNode(state.content, id, (node) =>
    node.type === 'pane'
      ? (change(node as PaneNode<Context>) as PaneNode)
      : node
  ) as ContentRoot | null;
  return content === state.content ? state : { ...state, content };
}
