'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { ChevronLeft, ChevronRight, Search, Settings2, X } from 'lucide-react';
import { Button } from '@constructive-io/ui/button';
import { Input } from '@constructive-io/ui/input';
import {
  Dialog,
  DialogDescription,
  DialogPopup,
  DialogTitle,
} from '@constructive-io/ui/dialog';
import type {
  SettingsSectionDefinition,
  WorkspaceStore,
} from '@constructive-workspace/core';
import { ordered } from './preferences-ui.tsx';
import {
  SETTINGS_OPEN_OVERLAY_SELECTOR,
  canGoBack,
  canGoForward,
  createSettingsHistory,
  currentSection,
  isSettingsEditableTarget,
  settingsHistoryReducer,
} from './settings-history.ts';
import { ContrastSurface } from './theme.tsx';

export {
  SectionHeading,
  Segmented,
  SettingsGroup,
  SettingsRow,
  SubHeading,
  type SegmentedOption,
  type SettingsRowProps,
} from './preferences-ui.tsx';
export {
  SETTINGS_WINDOW_SIZE,
  buildSettingsWindowQuery,
  buildSettingsWindowUrl,
  computeSettingsBounds,
  type SettingsHost,
  type SettingsOpenRequest,
  type WindowRect,
} from './settings-host.ts';
export {
  canGoBack,
  canGoForward,
  createSettingsHistory,
  currentSection,
  settingsHistoryReducer,
  type SettingsHistoryEvent,
  type SettingsHistoryState,
} from './settings-history.ts';
export {
  applyThemeMode,
  initThemeMode,
  readThemeMode,
  resolveDarkMode,
  setThemeMode,
  subscribeThemeMode,
  useThemeMode,
  type ThemeMode,
} from './theme.tsx';

const NavigationLockContext = createContext<{
  locked: boolean;
  setLocked: (locked: boolean) => void;
}>({
  locked: false,
  setLocked: () => {},
});

/** Allows an active Settings section to temporarily lock navigation during async work. */
export function useSettingsNavigationLock() {
  return useContext(NavigationLockContext);
}

export type SettingsPanelProps = {
  store: WorkspaceStore;
  sections?: ReadonlyMap<string, SettingsSectionDefinition>;
  initialSection?: string;
  /** Omit for a native window: the OS supplies its own close control. */
  onClose?: () => void;
  /** Reserve left inset in the sidebar header for macOS native traffic lights. */
  nativeTitleBar?: boolean;
  className?: string;
};

export type SettingsWindowProps = Omit<SettingsPanelProps, 'onClose'> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** An in-app window: no popup permission, new browser tab, or host backend. */
export function SettingsWindow({
  open,
  onOpenChange,
  className,
  ...props
}: SettingsWindowProps) {
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        // The panel decides what Escape does inside a text field.
        if (
          details.reason === 'escape-key' &&
          isSettingsEditableTarget(details.event.target)
        ) {
          details.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      <DialogPopup
        ref={popup}
        initialFocus={popup}
        showCloseButton={false}
        bottomStickOnMobile={false}
        className={`fixed left-[50dvw] top-[50dvh] h-[min(640px,84dvh)] max-w-[min(56rem,calc(100dvw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border-0 bg-card shadow-2xl outline-none [font-family:system-ui,sans-serif] ${className ?? ''}`}
      >
        <DialogTitle className="sr-only">Settings</DialogTitle>
        <DialogDescription className="sr-only">
          Manage your workspace preferences.
        </DialogDescription>
        <SettingsPanel {...props} onClose={() => onOpenChange(false)} />
      </DialogPopup>
    </Dialog>
  );
}

function matchesQuery(section: SettingsSectionDefinition, needle: string) {
  return [
    section.title,
    section.description,
    section.group,
    ...(section.keywords ?? []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase()
    .includes(needle);
}

/** Host-independent content for an OS window or the browser dialog. */
export function SettingsPanel({
  store,
  sections = store.registry.settingsSections,
  initialSection,
  onClose,
  nativeTitleBar = false,
  className,
}: SettingsPanelProps) {
  // Detached renderers have no workspace command line to display failures.
  const error = useSyncExternalStore(
    store.subscribe,
    () => store.getState().transient.chrome?.error,
    () => store.getState().transient.chrome?.error
  );
  const entries = ordered(sections);
  const first =
    initialSection && sections.has(initialSection)
      ? initialSection
      : entries[0]?.[0];
  const [history, dispatchHistory] = useReducer(
    settingsHistoryReducer,
    first,
    createSettingsHistory
  );
  const [query, setQuery] = useState('');
  const [navigationLocked, setNavigationLocked] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const scrollViewportRef = useRef<HTMLDivElement>(null);

  const selected = currentSection(history);
  const previousSelected = useRef(selected);
  const needle = query.trim().toLocaleLowerCase();
  const filtered = entries.filter(([, section]) =>
    matchesQuery(section, needle)
  );
  const selectedId = filtered.some(([id]) => id === selected)
    ? selected
    : filtered[0]?.[0];
  const current = selectedId ? sections.get(selectedId) : undefined;
  const [visited, setVisited] = useState(() => new Set([selectedId]));

  useEffect(() => {
    if (selectedId)
      setVisited((previous) =>
        previous.has(selectedId) ? previous : new Set([...previous, selectedId])
      );
  }, [selectedId]);

  // Sync external initialSection updates (e.g. native Settings window reopened to a new section).
  useEffect(() => {
    if (initialSection && sections.has(initialSection)) {
      dispatchHistory({ type: 'PUSH', section: initialSection });
    }
  }, [initialSection, sections]);

  useEffect(() => {
    if (previousSelected.current !== selected) {
      headingRef.current?.focus();
      if (scrollViewportRef.current) {
        scrollViewportRef.current.scrollTop = 0;
      }
      // Keep the search unless it would hide the section just navigated to.
      const section = selected ? sections.get(selected) : undefined;
      setQuery((value) =>
        section && matchesQuery(section, value.trim().toLocaleLowerCase())
          ? value
          : ''
      );
    }
    previousSelected.current = selected;
  }, [selected, sections]);

  const choose = useCallback(
    (id: string) => {
      if (navigationLocked) return;
      dispatchHistory({ type: 'PUSH', section: id });
    },
    [navigationLocked]
  );

  const goBack = useCallback(() => {
    if (navigationLocked || !canGoBack(history)) return;
    dispatchHistory({ type: 'BACK' });
  }, [history, navigationLocked]);

  const goForward = useCallback(() => {
    if (navigationLocked || !canGoForward(history)) return;
    dispatchHistory({ type: 'FORWARD' });
  }, [history, navigationLocked]);

  // Desktop-grade keyboard shortcuts: Cmd/Ctrl+F, Cmd/Ctrl+[/], Alt+Left/Right, Escape.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (
        (mod && event.key === '[') ||
        (event.altKey &&
          event.key === 'ArrowLeft' &&
          !isSettingsEditableTarget(event.target))
      ) {
        if (canGoBack(history)) {
          event.preventDefault();
          goBack();
        }
        return;
      }
      if (
        (mod && event.key === ']') ||
        (event.altKey &&
          event.key === 'ArrowRight' &&
          !isSettingsEditableTarget(event.target))
      ) {
        if (canGoForward(history)) {
          event.preventDefault();
          goForward();
        }
        return;
      }
      if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        const container = panelRef.current;
        if (container) {
          const overlays = document.querySelectorAll(
            SETTINGS_OPEN_OVERLAY_SELECTOR
          );
          for (const overlay of overlays) {
            if (!overlay.contains(container)) return;
          }
        }
        if (query) {
          event.preventDefault();
          event.stopPropagation();
          setQuery('');
          return;
        }
        if (navigationLocked) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        // Escape in a section's own field belongs to that field.
        if (
          event.target !== searchInputRef.current &&
          isSettingsEditableTarget(event.target)
        )
          return;
        if (onClose) {
          event.preventDefault();
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [goBack, goForward, history, navigationLocked, onClose, query]);

  const groups = [
    ...new Set(filtered.map(([, section]) => section.group ?? 'Workspace')),
  ];

  const backDisabled = navigationLocked || !canGoBack(history);
  const forwardDisabled = navigationLocked || !canGoForward(history);

  return (
    <NavigationLockContext.Provider
      value={{ locked: navigationLocked, setLocked: setNavigationLocked }}
    >
      <div
        ref={panelRef}
        className={`flex h-full min-h-0 flex-col bg-card text-foreground sm:flex-row ${className ?? ''}`}
      >
        <aside className="flex shrink-0 flex-col border-b border-border/60 bg-sidebar sm:w-56 sm:border-b-0 sm:border-r">
          <div
            className={`drag-region shrink-0 ${nativeTitleBar ? 'h-12' : 'h-3'}`}
          />
          <div className="relative mx-3 mb-3" data-no-drag>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={searchInputRef}
              aria-label="Search settings"
              placeholder="Search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && filtered[0]) {
                  event.preventDefault();
                  choose(filtered[0][0]);
                }
              }}
              className="h-8 rounded-lg border-border/80 bg-background/75 pe-7 ps-8 text-[13px] shadow-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
          <nav
            aria-label="Settings sections"
            data-no-drag
            className="flex max-h-36 min-h-0 gap-3.5 overflow-auto px-2.5 pb-4 sm:max-h-none sm:flex-1 sm:flex-col"
          >
            {groups.map((group) => (
              <div key={group} className="min-w-36 space-y-0.5 sm:min-w-0">
                <p className="px-2 pb-1 text-[11px] font-medium tracking-[0.02em] text-muted-foreground/70">
                  {group}
                </p>
                {filtered
                  .filter(
                    ([, section]) => (section.group ?? 'Workspace') === group
                  )
                  .map(([id, section]) => {
                    const Icon = section.icon ?? Settings2;
                    const active = id === selectedId;
                    return (
                      <Button
                        key={id}
                        variant="ghost"
                        disabled={navigationLocked && !active}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => choose(id)}
                        className={`h-8 w-full justify-start gap-2.5 rounded-lg px-2 text-[13px] ${active ? 'bg-[var(--accent-subtle,var(--accent))] font-medium text-foreground hover:bg-[var(--accent-subtle,var(--accent))]' : 'font-normal text-muted-foreground hover:bg-accent/45 hover:text-foreground'}`}
                      >
                        {section.iconBackground ? (
                          <ContrastSurface
                            background={section.iconBackground}
                            className="grid size-5 shrink-0 place-items-center rounded-md"
                          >
                            <Icon className="size-3.5" />
                          </ContrastSurface>
                        ) : (
                          <Icon
                            className={`size-4 shrink-0 stroke-[1.75] ${active ? 'text-foreground' : 'text-muted-foreground'}`}
                          />
                        )}
                        <span className="truncate">{section.title}</span>
                      </Button>
                    );
                  })}
              </div>
            ))}
            {!filtered.length && (
              <p
                role="status"
                className="px-3 py-2 text-xs text-muted-foreground"
              >
                No matching settings
              </p>
            )}
          </nav>
        </aside>
        <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-card">
          <header className="drag-region grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border/60 px-4">
            <div
              role="group"
              aria-label="Settings navigation history"
              data-no-drag
              className="inline-flex items-center justify-self-start overflow-hidden rounded-lg border border-border/80 bg-muted/35"
            >
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Previous settings section"
                disabled={backDisabled}
                onClick={goBack}
                className="size-7 rounded-none"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span aria-hidden="true" className="h-3.5 w-px bg-border/80" />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Next settings section"
                disabled={forwardDisabled}
                onClick={goForward}
                className="size-7 rounded-none"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="min-w-0 truncate text-center text-[13.5px] font-semibold tracking-[-0.01em] outline-none [font-family:inherit]"
            >
              {current?.title ?? 'Settings'}
            </h2>
            {onClose && (
              <Button
                variant="ghost"
                size="icon-sm"
                data-no-drag
                disabled={navigationLocked}
                onClick={onClose}
                aria-label="Close settings"
                className="size-7 shrink-0 justify-self-end rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </Button>
            )}
          </header>
          <div
            ref={scrollViewportRef}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-6 sm:px-8"
          >
            <div className="mx-auto w-full max-w-[600px]">
              {typeof error === 'string' && error && (
                <p role="alert" className="mb-4 text-xs text-destructive">
                  {error}
                </p>
              )}
              {entries.map(
                ([id, section]) =>
                  (visited.has(id) || id === selectedId) && (
                    <div
                      key={id}
                      hidden={id !== selectedId}
                      inert={id !== selectedId}
                    >
                      <section.Visual store={store} />
                    </div>
                  )
              )}
              {!current && (
                <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                  {needle ? (
                    <>
                      No settings found for “{query}”. Try a different search.
                    </>
                  ) : (
                    'No settings sections are registered yet.'
                  )}
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </NavigationLockContext.Provider>
  );
}
