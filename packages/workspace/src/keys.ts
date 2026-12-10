import type { CommandInput } from './args.ts';
import type { KeyBinding, KeyWhen } from './extension.ts';
import {
  panesIn,
  type KeyOrder,
  type LayoutNode,
  type PaneNode,
  type WorkspaceState,
} from './model.ts';
import { selectionOf, tabsOf } from './process.ts';
import type { WorkspaceStore } from './store.ts';

// A key press is not a DOM event here. It is a string ('mod+k') sent along
// a path through the workspace: from what is selected in the pane in use,
// out to the workspace itself. Each stop on the path is a level, and a
// binding belongs to exactly one level.
//
//   selection  something is selected in the pane in use
//   pane       the pane in use
//   tabs       the group of tabs the pane is in
//   region     where the pane is: the content, the frame or the overlay
//   workspace  always there; a binding with no `when` is here
export type KeyLevel = 'selection' | 'pane' | 'tabs' | 'region' | 'workspace';

export type KeyRegion = 'content' | 'frame' | 'overlay';

export const KEY_LEVELS: readonly KeyLevel[] = [
  'selection',
  'pane',
  'tabs',
  'region',
  'workspace',
];

// One stop on the path.
export type KeyStop = {
  readonly level: KeyLevel;
  // The pane in use, at the selection and pane levels.
  readonly pane?: PaneNode;
  // The id of the group of tabs, at the tabs level.
  readonly tabs?: string;
  readonly region?: KeyRegion;
};

export type LayoutBounds = readonly [
  left: number,
  top: number,
  right: number,
  bottom: number,
];
type LayoutBoundsOf = (id: string) => LayoutBounds | undefined;

// What a command run by a key is given as `context.key`. All three are
// called before the command returns or first awaits; later they do nothing.
export type KeyPress = {
  // The key as it was matched: 'mod+shift+z'.
  readonly key: string;
  // The level whose binding is running.
  readonly level: KeyLevel;
  readonly path: readonly KeyStop[];
  readonly layoutBounds?: LayoutBoundsOf;
  // "This key was not for me": the binding counts as not there, and the key
  // goes on to the next binding and level.
  pass(): void;
  // No later level gets the key, even from a binding with `propagate`.
  stopPropagation(): void;
  // The host does not do what it does with the key by itself (a browser's
  // own shortcut, typing the character).
  preventDefault(): void;
};

export type KeyRun = {
  readonly level: KeyLevel;
  readonly command: string;
  readonly args?: CommandInput;
  // The command passed the key on.
  readonly passed: boolean;
  // Why the command refused, when it did. A refusal still handles the key.
  readonly error?: Error;
};

export type KeyResult = {
  // A binding ran and did not pass.
  readonly handled: boolean;
  // The host should not do its own thing with the key.
  readonly defaultPrevented: boolean;
  readonly path: readonly KeyStop[];
  // Every binding that ran, in the order it ran.
  readonly ran: readonly KeyRun[];
};

export type KeyOptions = {
  // Left out, `state.keyOrder`.
  order?: KeyOrder;
  // True while the user is typing in a field: a binding without `mod`,
  // `ctrl`, `meta` or `alt` is then left to the field, except `escape`.
  typing?: boolean;
  // Whether `mod` is Cmd (macOS) or Ctrl.
  mac?: boolean;
  layoutBounds?: LayoutBoundsOf;
};

const MODIFIERS = ['mod', 'ctrl', 'meta', 'alt', 'shift'] as const;

// 'Shift+Mod+K' and 'mod+shift+k' are the same key: lower case, modifiers
// in one order. `mod` is Cmd on macOS and Ctrl elsewhere, so off macOS
// `ctrl` is `mod`, and on macOS `meta` is.
export function normalizeKey(key: string, mac = false): string {
  const parts = key.toLowerCase().split('+');
  // 'mod++' is mod and the plus key.
  const last = key.endsWith('+') ? '+' : (parts.pop() ?? '');
  const held = new Set(
    parts
      .filter(Boolean)
      .map((part) =>
        part === 'cmd' || part === 'command'
          ? 'meta'
          : part === 'control'
            ? 'ctrl'
            : part === 'option'
              ? 'alt'
              : part
      )
      .map((part) => (part === (mac ? 'meta' : 'ctrl') ? 'mod' : part))
  );
  return [...MODIFIERS.filter((name) => held.has(name)), last].join('+');
}

// What a keyboard event has that a key is read from. A DOM KeyboardEvent
// is one; so is anything else a host has.
export type KeyLike = {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
};

// The key of a keyboard event, as bindings write it.
export function keyOf(event: KeyLike, mac = false): string {
  const name = event.key === ' ' ? 'space' : event.key;
  return normalizeKey(
    [
      ...(event.ctrlKey ? ['ctrl'] : []),
      ...(event.metaKey ? ['meta'] : []),
      ...(event.altKey ? ['alt'] : []),
      ...(event.shiftKey ? ['shift'] : []),
      name,
    ].join('+'),
    mac
  );
}

// The level a binding belongs to: the innermost thing its `when` names.
export function keyLevel(binding: KeyBinding): KeyLevel {
  const when = binding.when;
  if (!when) return 'workspace';
  if (when.selection) return 'selection';
  if (when.pane !== undefined || when.id !== undefined) return 'pane';
  if (when.tabs) return 'tabs';
  if (when.region) return 'region';
  return 'workspace';
}

// The pane keys go to: the top pane of the overlay when there is one,
// else the focused pane, else the active one. A hidden pane gets no keys.
function paneInUse(state: WorkspaceState): PaneNode | undefined {
  const top = state.overlay.at(-1);
  if (top) return top;
  const id = state.focus ?? state.active;
  if (id === null) return undefined;
  const shown = (node: LayoutNode | null): PaneNode | undefined => {
    if (!node || node.hidden || node.type === 'content') return undefined;
    if (node.type === 'pane') return node.id === id ? node : undefined;
    for (const child of node.children) {
      const found = shown(child);
      if (found) return found;
    }
    return undefined;
  };
  return shown(state.frame) ?? shown(state.content);
}

// The path a key takes, innermost level first.
export function keyPath(state: WorkspaceState): KeyStop[] {
  const pane = paneInUse(state);
  const path: KeyStop[] = [];
  if (pane) {
    const region: KeyRegion = state.overlay.includes(pane)
      ? 'overlay'
      : panesIn(state.content).some((other) => other.id === pane.id)
        ? 'content'
        : 'frame';
    if (selectionOf(state, pane.id).length)
      path.push({ level: 'selection', pane, region });
    path.push({ level: 'pane', pane, region });
    const tabs = tabsOf(state, pane.id);
    if (tabs) path.push({ level: 'tabs', pane, tabs: tabs.id, region });
    path.push({ level: 'region', pane, region });
  }
  path.push({ level: 'workspace' });
  return path;
}

// Whether everything a binding's `when` asks for is so at this stop.
function applies(when: KeyWhen | undefined, stop: KeyStop): boolean {
  if (!when) return true;
  if (when.pane !== undefined && stop.pane?.kind !== when.pane) return false;
  if (when.id !== undefined && stop.pane?.id !== when.id) return false;
  if (when.region !== undefined && stop.region !== when.region) return false;
  // `selection` and `tabs` put the binding on a level that is only on the
  // path when they are so.
  return true;
}

// The bindings a key would reach right now, in the order they would be
// tried. The last registered at a level is tried first, so a later
// extension's binding comes before an earlier one's.
export function keyBindings(
  store: WorkspaceStore,
  key: string,
  options: KeyOptions = {}
): { stop: KeyStop; binding: KeyBinding }[] {
  const state = store.getState();
  const wanted = normalizeKey(key, options.mac);
  const path = keyPath(state);
  const order = options.order ?? state.keyOrder ?? 'up';
  const stops = order === 'down' ? [...path].reverse() : path;
  const bare = !/(^|\+)(mod|ctrl|meta|alt)\+/.test(wanted);
  if (options.typing && bare && wanted !== 'escape') return [];
  const matching = store.registry.keys
    .filter((binding) => normalizeKey(binding.key, options.mac) === wanted)
    .reverse();
  return stops.flatMap((stop) =>
    matching
      .filter(
        (binding) =>
          keyLevel(binding) === stop.level && applies(binding.when, stop)
      )
      .map((binding) => ({ stop, binding }))
  );
}

// Sends a key along the path and runs what is bound to it. This is the
// whole of the hotkey model; the DOM listener in `<Workspace>` only turns a
// keyboard event into a call of this.
export function dispatchKey(
  store: WorkspaceStore,
  key: string,
  options: KeyOptions = {}
): KeyResult {
  const path = keyPath(store.getState());
  const ran: KeyRun[] = [];
  let handled = false;
  let defaultPrevented = false;
  for (const { stop, binding } of keyBindings(store, key, options)) {
    let passed = false;
    let stopped = false;
    let open = true;
    const press: KeyPress = {
      key: normalizeKey(key, options.mac),
      level: stop.level,
      path,
      ...(options.layoutBounds ? { layoutBounds: options.layoutBounds } : {}),
      pass() {
        if (open) passed = true;
      },
      stopPropagation() {
        if (open) stopped = true;
      },
      preventDefault() {
        if (open) defaultPrevented = true;
      },
    };
    let error: Error | undefined;
    try {
      const result = store.run(binding.command, binding.args, { key: press });
      // What an async command does later is not this key's business.
      if (result instanceof Promise) result.catch(() => {});
    } catch (thrown) {
      error = thrown instanceof Error ? thrown : new Error(String(thrown));
    }
    open = false;
    ran.push({
      level: stop.level,
      command: binding.command,
      ...(binding.args ? { args: binding.args } : {}),
      passed,
      ...(error ? { error } : {}),
    });
    if (passed) continue;
    handled = true;
    if (binding.preventDefault !== false) defaultPrevented = true;
    if (stopped || !binding.propagate) break;
  }
  return { handled, defaultPrevented, path, ran };
}

// One line for each binding: its key, its level and what it runs.
export function describeKeys(store: WorkspaceStore): string {
  const where = (binding: KeyBinding) => {
    const when = binding.when;
    const parts = [
      ...(when?.pane ? [when.pane] : []),
      ...(when?.id ? [`#${when.id}`] : []),
      ...(when?.region ? [when.region] : []),
    ];
    return `${keyLevel(binding)}${parts.length ? ` (${parts.join(', ')})` : ''}`;
  };
  return [...store.registry.keys]
    .sort(
      (a, b) =>
        KEY_LEVELS.indexOf(keyLevel(a)) - KEY_LEVELS.indexOf(keyLevel(b))
    )
    .map((binding) =>
      [
        normalizeKey(binding.key),
        where(binding),
        binding.command,
        ...(binding.args ? [JSON.stringify(binding.args)] : []),
        ...(binding.propagate ? ['propagates'] : []),
      ].join('  ')
    )
    .join('\n');
}
