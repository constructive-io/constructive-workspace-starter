/**
 * Pure back/forward section history stack for the Settings window's
 * `< | >` toolbar buttons. `entries` is always non-empty when an initial
 * section exists (`0 <= index < entries.length`), adjacent duplicates are
 * ignored, and pushing while navigated back truncates forward entries.
 */
export type SettingsHistoryState = {
  readonly entries: readonly string[];
  readonly index: number;
};

export type SettingsHistoryEvent =
  | { type: 'PUSH'; section: string }
  | { type: 'LEAVE_SUBVIEW'; subview: string; fallback: string }
  | { type: 'BACK' }
  | { type: 'FORWARD' };

export function createSettingsHistory(initial?: string): SettingsHistoryState {
  return initial ? { entries: [initial], index: 0 } : { entries: [], index: -1 };
}

export function currentSection(state: SettingsHistoryState): string | undefined {
  return state.index >= 0 ? state.entries[state.index] : undefined;
}

export function canGoBack(state: SettingsHistoryState): boolean {
  return state.index > 0;
}

export function canGoForward(state: SettingsHistoryState): boolean {
  return state.index >= 0 && state.index < state.entries.length - 1;
}

export function settingsHistoryReducer(
  state: SettingsHistoryState,
  event: SettingsHistoryEvent
): SettingsHistoryState {
  switch (event.type) {
    case 'PUSH': {
      if (currentSection(state) === event.section) return state;
      const entries = [...state.entries.slice(0, state.index + 1), event.section];
      return { entries, index: entries.length - 1 };
    }
    case 'LEAVE_SUBVIEW': {
      const prior = state.entries
        .slice(0, state.index + 1)
        .filter((entry) => entry !== event.subview);
      const last = prior[prior.length - 1];
      const entries =
        last === event.fallback ? prior : [...prior, event.fallback];
      return { entries, index: entries.length - 1 };
    }
    case 'BACK':
      return canGoBack(state)
        ? { entries: state.entries, index: state.index - 1 }
        : state;
    case 'FORWARD':
      return canGoForward(state)
        ? { entries: state.entries, index: state.index + 1 }
        : state;
  }
}

export const SETTINGS_OPEN_OVERLAY_SELECTOR =
  '[data-slot="dialog-popup"], [data-slot="alert-dialog-content"], [data-slot="dropdown-menu-content"], [data-slot="popover-content"], [data-slot="select-popup"], [role="dialog"]:not([hidden]), [role="alertdialog"]:not([hidden])';

export function isSettingsEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
      target.isContentEditable)
  );
}
