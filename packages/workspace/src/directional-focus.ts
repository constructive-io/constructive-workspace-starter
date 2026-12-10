import type { KeyOptions, LayoutBounds } from './keys.ts';
import type { LayoutNode, WorkspaceState } from './model.ts';
import { shownTab } from './process.ts';

export const focusDirections = ['left', 'right', 'up', 'down'] as const;
type FocusDirection = (typeof focusDirections)[number];

export function directionalNeighbor(
  state: WorkspaceState,
  direction: FocusDirection,
  layoutBounds?: KeyOptions['layoutBounds']
): string | undefined {
  const panes = new Map<string, LayoutBounds>();
  function visit(node: LayoutNode, box: LayoutBounds): void {
    if (node.hidden || node.type === 'content') return;
    if (node.type === 'pane' || node.type === 'tabs') {
      const shown = node.type === 'tabs' ? shownTab(state, node) : node;
      const bounds = layoutBounds ? layoutBounds(node.id) : box;
      if (shown && bounds) panes.set(shown.id, bounds);
    } else if (layoutBounds) {
      for (const child of node.children) visit(child, box);
    } else {
      const axis = node.direction === 'row' ? 0 : 1;
      const children = node.children.filter((child) => !child.hidden);
      const weights = children.map((child) => {
        const size = child.size;
        return size && size !== 'auto' && 'flex' in size ? size.flex : 1;
      });
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      let start = box[axis];
      children.forEach((child, index) => {
        const end =
          index === children.length - 1
            ? box[axis + 2]!
            : start +
              (box[axis + 2]! - box[axis]) *
                (total > 0 ? weights[index]! / total : 1 / children.length);
        const bounds: [number, number, number, number] = [...box];
        bounds[axis] = start;
        bounds[axis + 2] = end;
        visit(child, bounds);
        start = end;
      });
    }
  }
  if (!state.content) return;
  visit(state.content, [0, 0, 1, 1]);
  const current =
    state.focus && panes.has(state.focus)
      ? state.focus
      : state.recent.find((id) => panes.has(id));
  if (!current) return;
  const origin = panes.get(current)!;
  const x = direction === 'left' || direction === 'right';
  const axis = x ? 0 : 1;
  const cross = x ? 1 : 0;
  const forward = direction === 'right' || direction === 'down';
  const epsilon = 1e-8;
  const candidates = [...panes].flatMap(([id, box]) => {
    if (id === current) return [];
    const gap = forward
      ? box[axis] - origin[axis + 2]!
      : origin[axis] - box[axis + 2]!;
    if (gap < -epsilon) return [];
    const overlap =
      Math.min(origin[cross + 2]!, box[cross + 2]!) -
      Math.max(origin[cross], box[cross]);
    const crossDistance = Math.abs(
      origin[cross] + origin[cross + 2]! - box[cross] - box[cross + 2]!
    );
    return [{ id, gap, overlap, crossDistance }];
  });
  return candidates.sort(
    (a, b) =>
      Number(b.overlap > epsilon) - Number(a.overlap > epsilon) ||
      a.gap - b.gap ||
      a.crossDistance - b.crossDistance
  )[0]?.id;
}
