import { useSyncExternalStore } from 'react';

export type FloatingWindowMode = 'popover' | 'pinned' | 'docked';

export type FloatingRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type FloatingOffset = {
  x: number;
  y: number;
};

export type FloatingFlight = {
  id: number;
  to: 'dock' | 'undock';
  from: FloatingRect;
  target?: FloatingRect;
  startedAt: number;
};

export type FloatingWindowState = {
  mode: FloatingWindowMode;
  pinnedOpen: boolean;
  popoverOpen: boolean;
  roomFits: boolean;
  dockedVisible: boolean;
  dropping: boolean;
  offset: FloatingOffset;
  flight: FloatingFlight | null;
  landedFocus: 'dock' | 'undock' | null;
};

export type FloatingWindowStorage = Pick<Storage, 'getItem' | 'setItem'>;

export type FloatingWindowStoreOptions = {
  storageKey?: string;
  storage?: FloatingWindowStorage;
  defaultMode?: FloatingWindowMode;
};

export type FloatingWindowStore = {
  getState: () => FloatingWindowState;
  subscribe: (listener: () => void) => () => void;
  open: () => void;
  close: () => void;
  toggle: () => void;
  setCardOpen: (open: boolean) => void;
  closePopover: () => void;
  pin: () => void;
  unpin: () => void;
  dock: (from?: FloatingRect, target?: FloatingRect) => void;
  undock: (from?: FloatingRect, target?: FloatingRect) => void;
  land: (id: number) => void;
  setDropping: (dropping: boolean) => void;
  setRoomFits: (fits: boolean) => void;
  setDockedVisible: (visible: boolean) => void;
  setOffset: (offset: FloatingOffset) => void;
  resetOffset: () => void;
  clearLandedFocus: () => void;
  reset: () => void;
};

const ZERO_OFFSET: FloatingOffset = { x: 0, y: 0 };

function isMode(value: unknown): value is FloatingWindowMode {
  return value === 'popover' || value === 'pinned' || value === 'docked';
}

function resolveStorage(
  storage?: FloatingWindowStorage
): FloatingWindowStorage | undefined {
  if (storage) return storage;
  try {
    if (
      typeof globalThis !== 'undefined' &&
      globalThis.localStorage &&
      typeof globalThis.localStorage.getItem === 'function' &&
      typeof globalThis.localStorage.setItem === 'function'
    ) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return undefined;
}

function readPersisted(
  storageKey?: string,
  storage?: FloatingWindowStorage,
  defaultMode: FloatingWindowMode = 'popover'
): { mode: FloatingWindowMode; pinnedOpen: boolean } {
  if (!storageKey) return { mode: defaultMode, pinnedOpen: false };
  try {
    const store = resolveStorage(storage);
    if (!store) return { mode: defaultMode, pinnedOpen: false };
    const raw = store.getItem(storageKey);
    if (!raw) return { mode: defaultMode, pinnedOpen: false };
    const parsed = JSON.parse(raw) as { mode?: unknown; pinnedOpen?: unknown };
    const mode = isMode(parsed.mode) ? parsed.mode : defaultMode;
    const pinnedOpen = parsed.pinnedOpen === true;
    return { mode, pinnedOpen };
  } catch {
    return { mode: defaultMode, pinnedOpen: false };
  }
}

function writePersisted(
  storageKey: string | undefined,
  storage: FloatingWindowStorage | undefined,
  mode: FloatingWindowMode,
  pinnedOpen: boolean
): void {
  if (!storageKey) return;
  try {
    const store = resolveStorage(storage);
    if (!store) return;
    store.setItem(storageKey, JSON.stringify({ mode, pinnedOpen }));
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

/** Whether the floating card (popover or pinned) should currently be visible. */
export function isFloatingCardOpen(state: FloatingWindowState): boolean {
  if (state.mode === 'pinned') return state.pinnedOpen;
  if (state.mode === 'docked') {
    if (state.roomFits) return false;
    return state.popoverOpen;
  }
  return state.popoverOpen;
}

/** Whether the window is actively pinned open above the workspace. */
export function isFloatingPinnedShown(state: FloatingWindowState): boolean {
  return state.mode === 'pinned' && state.pinnedOpen;
}

/** Computes the state patch when the viewport's room for a docked pane changes. */
export function floatingRoomFitsPatch(
  state: FloatingWindowState,
  fits: boolean
): Partial<FloatingWindowState> {
  if (state.roomFits === fits) return {};
  if (!fits && state.mode === 'docked') {
    return { roomFits: false, popoverOpen: false };
  }
  if (fits && state.mode === 'docked') {
    return { roomFits: true, popoverOpen: false };
  }
  return { roomFits: fits };
}

export function rectOf(element: Element | null): FloatingRect | undefined {
  if (!element) return undefined;
  const r = element.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return undefined;
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

export function mixRect(
  from: FloatingRect,
  to: FloatingRect,
  progress: number
): FloatingRect {
  const t = Math.max(0, Math.min(1, progress));
  return {
    left: from.left + (to.left - from.left) * t,
    top: from.top + (to.top - from.top) * t,
    width: from.width + (to.width - from.width) * t,
    height: from.height + (to.height - from.height) * t,
  };
}

export function createFloatingWindowStore(
  options: FloatingWindowStoreOptions = {}
): FloatingWindowStore {
  const { storageKey, storage, defaultMode = 'popover' } = options;
  const persisted = readPersisted(storageKey, storage, defaultMode);
  let flightSeq = 0;

  let state: FloatingWindowState = {
    mode: persisted.mode,
    pinnedOpen: persisted.pinnedOpen,
    popoverOpen: false,
    roomFits: true,
    dockedVisible: false,
    dropping: false,
    offset: ZERO_OFFSET,
    flight: null,
    landedFocus: null,
  };

  const listeners = new Set<() => void>();

  function setState(patch: Partial<FloatingWindowState>) {
    const next: FloatingWindowState = { ...state, ...patch };
    const changed = (
      Object.keys(patch) as (keyof FloatingWindowState)[]
    ).some((key) => next[key] !== state[key]);
    if (!changed) return;
    const persistChanged =
      next.mode !== state.mode || next.pinnedOpen !== state.pinnedOpen;
    state = next;
    if (persistChanged) {
      writePersisted(storageKey, storage, state.mode, state.pinnedOpen);
    }
    for (const listener of listeners) listener();
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open() {
      if (state.mode === 'pinned') {
        setState({ pinnedOpen: true });
      } else if (state.mode === 'docked' && state.roomFits) {
        setState({ dockedVisible: true });
      } else {
        setState({ popoverOpen: true });
      }
    },
    close() {
      if (state.mode === 'pinned') {
        setState({ pinnedOpen: false });
      } else {
        setState({ popoverOpen: false });
      }
    },
    toggle() {
      if (state.mode === 'pinned') {
        setState({ pinnedOpen: !state.pinnedOpen });
      } else if (state.mode === 'docked' && state.roomFits) {
        setState({ dockedVisible: !state.dockedVisible });
      } else {
        setState({ popoverOpen: !state.popoverOpen });
      }
    },
    setCardOpen(open) {
      if (state.mode === 'pinned') {
        setState({ pinnedOpen: open });
      } else {
        setState({ popoverOpen: open });
      }
    },
    closePopover() {
      if (state.popoverOpen) setState({ popoverOpen: false });
    },
    pin() {
      setState({
        mode: 'pinned',
        pinnedOpen: true,
        popoverOpen: false,
      });
    },
    unpin() {
      setState({
        mode: 'popover',
        pinnedOpen: false,
        popoverOpen: true,
        offset: ZERO_OFFSET,
      });
    },
    dock(from, target) {
      const flight: FloatingFlight | null = from
        ? {
            id: ++flightSeq,
            to: 'dock',
            from,
            target,
            startedAt: Date.now(),
          }
        : null;
      setState({
        mode: 'docked',
        pinnedOpen: false,
        popoverOpen: false,
        dockedVisible: true,
        dropping: false,
        offset: ZERO_OFFSET,
        flight,
        landedFocus: flight ? null : 'dock',
      });
    },
    undock(from, target) {
      const flight: FloatingFlight | null = from
        ? {
            id: ++flightSeq,
            to: 'undock',
            from,
            target,
            startedAt: Date.now(),
          }
        : null;
      setState({
        mode: 'pinned',
        pinnedOpen: true,
        popoverOpen: false,
        dockedVisible: false,
        dropping: false,
        offset: ZERO_OFFSET,
        flight,
        landedFocus: flight ? null : 'undock',
      });
    },
    land(id) {
      if (!state.flight || state.flight.id !== id) return;
      const landedFocus = state.flight.to;
      setState({ flight: null, landedFocus });
    },
    setDropping(dropping) {
      if (state.dropping !== dropping) setState({ dropping });
    },
    setRoomFits(fits) {
      const patch = floatingRoomFitsPatch(state, fits);
      if (Object.keys(patch).length > 0) setState(patch);
    },
    setDockedVisible(visible) {
      if (state.dockedVisible !== visible) setState({ dockedVisible: visible });
    },
    setOffset(offset) {
      if (state.offset.x !== offset.x || state.offset.y !== offset.y) {
        setState({ offset });
      }
    },
    resetOffset() {
      if (state.offset.x !== 0 || state.offset.y !== 0) {
        setState({ offset: ZERO_OFFSET });
      }
    },
    clearLandedFocus() {
      if (state.landedFocus !== null) setState({ landedFocus: null });
    },
    reset() {
      setState({
        mode: defaultMode,
        pinnedOpen: false,
        popoverOpen: false,
        roomFits: true,
        dockedVisible: false,
        dropping: false,
        offset: ZERO_OFFSET,
        flight: null,
        landedFocus: null,
      });
    },
  };
}

export function useFloatingWindow(
  store: FloatingWindowStore
): FloatingWindowState {
  return useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState
  );
}
