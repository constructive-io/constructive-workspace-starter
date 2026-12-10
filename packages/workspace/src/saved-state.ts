import type { JsonObject } from './json.ts';
import {
  emptyState,
  findPane,
  withIds,
  type LayoutNode,
  type Size,
  type WorkspaceState,
} from './model.ts';
import type { Registry } from './registry.ts';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const text = (value: unknown) => (typeof value === 'string' ? value : null);
const flag = (value: unknown) =>
  typeof value === 'boolean' ? value : undefined;
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');
const jsonObject = (value: unknown) =>
  record(value) ? (value as JsonObject) : undefined;

function sizeOf(value: unknown): Size | undefined {
  const valid = (n: unknown): n is number =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (value === 'auto') return value;
  if (record(value)) {
    if (valid(value.fixed)) return { fixed: value.fixed };
    if (valid(value.flex)) return { flex: value.flex };
  }
}

export function restoreSavedState(
  value: unknown,
  registry: Registry,
  configuredFrame?: string
): WorkspaceState | undefined {
  if (!record(value)) return;
  const defaults = emptyState();
  const ids = new Set<string>();
  let slots = 0;
  function node(saved: unknown, inFrame: boolean): LayoutNode | undefined {
    if (!record(saved)) return;
    const id = text(saved.id);
    if (!id || ids.has(id)) return;
    ids.add(id);
    const size = sizeOf(saved.size);
    const base = {
      id,
      ...(size ? { size } : {}),
      ...(saved.hidden === true ? { hidden: true } : {}),
    };
    switch (saved.type) {
      case 'content':
        if (!inFrame || base.hidden) return;
        slots++;
        return { ...base, type: 'content' };
      case 'pane': {
        const kind = text(saved.kind);
        if (!kind) return;
        const title = text(saved.title);
        const frame = text(saved.frame);
        const link = text(saved.link);
        const leader = record(saved.follow) ? text(saved.follow.pane) : null;
        const follow =
          saved.follow === 'active'
            ? 'active'
            : leader
              ? { pane: leader }
              : undefined;
        const targetable = flag(saved.targetable);
        const closeable = flag(saved.closeable);
        return {
          ...base,
          type: 'pane',
          kind,
          context:
            jsonObject(saved.context) ??
            registry.panes.get(kind)?.initialContext ??
            {},
          ...(title !== null ? { title } : {}),
          ...(frame !== null ? { frame } : {}),
          ...(link !== null ? { link } : {}),
          ...(follow ? { follow } : {}),
          ...(targetable !== undefined ? { targetable } : {}),
          ...(closeable !== undefined ? { closeable } : {}),
          ...(saved.locked === true ? { locked: true } : {}),
          ...(saved.preview === true ? { preview: true } : {}),
        };
      }
      case 'tabs':
      case 'split': {
        if (!Array.isArray(saved.children)) return;
        const children: LayoutNode[] = [];
        const slotsBefore = slots;
        for (const item of saved.children) {
          const child = node(item, inFrame);
          if (!child) return;
          children.push(child);
        }
        if (base.hidden && slots !== slotsBefore) return;
        if (saved.type === 'tabs') {
          if (inFrame || !children.every((child) => child.type === 'pane'))
            return;
          return { ...base, type: 'tabs', children };
        }
        const { direction } = saved;
        if (direction !== 'row' && direction !== 'column') return;
        return { ...base, type: 'split', direction, children };
      }
    }
  }

  const parsedFrame = node(value.frame, true);
  const savedFrame = slots === 1 ? parsedFrame : undefined;
  if (!savedFrame) ids.clear();
  const content = value.content == null ? null : node(value.content, false);
  if (content === undefined || content?.type === 'content') return;
  const overlay = Array.isArray(value.overlay)
    ? value.overlay.flatMap((item) => {
        const parsed =
          record(item) && item.type === 'pane' ? node(item, false) : undefined;
        return parsed?.type === 'pane' ? [parsed] : [];
      })
    : defaults.overlay;

  const fallback =
    !savedFrame && configuredFrame
      ? registry.frames.get(configuredFrame)
      : undefined;
  if (!savedFrame && configuredFrame && !fallback)
    throw new Error(`There is no frame "${configuredFrame}".`);
  const frame =
    savedFrame ?? withIds(fallback?.build() ?? { type: 'content' }, ids);

  const selection = record(value.selection)
    ? Object.fromEntries(
        Object.entries(value.selection).filter(
          (entry): entry is [string, string[]] => strings(entry[1])
        )
      )
    : defaults.selection;
  const focus = text(value.focus);
  const state: WorkspaceState = {
    ...defaults,
    frame,
    content,
    overlay,
    recent: strings(value.recent)
      ? [...new Set(value.recent)]
      : defaults.recent,
    selection,
    frameName: savedFrame ? text(value.frameName) : (configuredFrame ?? null),
    layoutName: text(value.layoutName),
    keyOrder: value.keyOrder === 'down' ? 'down' : 'up',
    transient: record(value.transient)
      ? Object.fromEntries(
          Object.entries(value.transient).filter(
            (entry): entry is [string, JsonObject] => record(entry[1])
          )
        )
      : defaults.transient,
  };
  return focus && findPane(state, focus) ? { ...state, focus } : state;
}
