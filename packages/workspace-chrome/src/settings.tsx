'use client';

import { useEffect, useRef, useState } from 'react';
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

export {
  SettingsGroup,
  SettingsRow,
  type SettingsRowProps,
} from './preferences-ui.tsx';

export type SettingsWindowProps = {
  store: WorkspaceStore;
  sections?: ReadonlyMap<string, SettingsSectionDefinition>;
  initialSection?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        ref={popup}
        initialFocus={() =>
          popup.current?.querySelector<HTMLElement>(
            '[data-slot="dialog-title"]'
          )
        }
        showCloseButton={false}
        bottomStickOnMobile={false}
        className={`fixed left-[50dvw] top-[50dvh] h-[min(700px,84dvh)] max-w-[min(64rem,calc(100dvw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl bg-background shadow-2xl ${className ?? ''}`}
      >
        <SettingsBody {...props} onClose={() => onOpenChange(false)} />
      </DialogPopup>
    </Dialog>
  );
}

function SettingsBody({
  store,
  sections = store.registry.settingsSections,
  initialSection,
  onClose,
}: Omit<SettingsWindowProps, 'open' | 'onOpenChange'> & {
  onClose: () => void;
}) {
  const entries = ordered(sections);
  const first =
    initialSection && sections.has(initialSection)
      ? initialSection
      : entries[0]?.[0];
  const [history, setHistory] = useState<string[]>(first ? [first] : []);
  const [cursor, setCursor] = useState(0);
  const [query, setQuery] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const selected = history[cursor];
  const previousSelected = useRef(selected);
  const needle = query.trim().toLocaleLowerCase();
  const filtered = entries.filter(([, section]) =>
    [
      section.title,
      section.description,
      section.group,
      ...(section.keywords ?? []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase()
      .includes(needle)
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
  const groups = [
    ...new Set(filtered.map(([, section]) => section.group ?? 'Workspace')),
  ];

  useEffect(() => {
    if (previousSelected.current !== selected) heading.current?.focus();
    previousSelected.current = selected;
  }, [selected]);
  const choose = (id: string) => {
    if (id !== selected) {
      setHistory((previous) => [...previous.slice(0, cursor + 1), id]);
      setCursor(cursor + 1);
    }
    setQuery('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col sm:flex-row">
      <aside className="flex shrink-0 flex-col border-b border-border/60 bg-muted/60 sm:w-60 sm:border-e sm:border-b-0">
        <div className="flex h-16 shrink-0 items-center gap-2 px-5">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Close settings"
            className="group size-4 rounded-full border border-destructive/30 bg-destructive/80 hover:bg-destructive"
          >
            <X className="size-3 text-background opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
          </Button>
          <span
            aria-hidden="true"
            className="size-3.5 rounded-full border border-border bg-muted-foreground/20"
          />
          <span
            aria-hidden="true"
            className="size-3.5 rounded-full border border-border bg-muted-foreground/20"
          />
          <span className="ms-3 text-xs font-medium text-muted-foreground">
            Settings
          </span>
        </div>
        <div className="relative mx-3 mb-3">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label="Search settings"
            placeholder="Search settings"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-9 rounded-xl border-border/50 bg-background ps-9 text-sm shadow-sm"
          />
        </div>
        <nav
          aria-label="Settings sections"
          className="flex max-h-36 min-h-0 gap-3 overflow-auto px-3 pb-4 sm:max-h-none sm:flex-1 sm:flex-col sm:gap-5"
        >
          {groups.map((group) => (
            <div key={group} className="min-w-36 space-y-1 sm:min-w-0">
              <p className="px-3 pb-1 text-[11px] font-medium text-muted-foreground">
                {group}
              </p>
              {filtered
                .filter(
                  ([, section]) => (section.group ?? 'Workspace') === group
                )
                .map(([id, section]) => {
                  const Icon = section.icon ?? Settings2;
                  return (
                    <Button
                      key={id}
                      variant="ghost"
                      aria-current={id === selectedId ? 'page' : undefined}
                      onClick={() => choose(id)}
                      className={`h-10 w-full justify-start gap-3 rounded-xl px-3 text-sm font-normal ${id === selectedId ? 'bg-foreground/8 text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                    >
                      <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-background text-foreground shadow-xs">
                        <Icon className="size-3.5" />
                      </span>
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
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="relative flex h-16 shrink-0 items-center gap-3 px-5 sm:px-7">
          <div className="flex rounded-full border border-border/60 bg-muted/40 p-0.5">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Previous settings section"
              disabled={cursor === 0}
              onClick={() => {
                setCursor(cursor - 1);
                setQuery('');
              }}
              className="size-7 rounded-full"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Next settings section"
              disabled={cursor >= history.length - 1}
              onClick={() => {
                setCursor(cursor + 1);
                setQuery('');
              }}
              className="size-7 rounded-full"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
          <DialogTitle
            ref={heading}
            tabIndex={-1}
            className="min-w-0 flex-1 truncate pe-0 text-base font-medium outline-none"
          >
            {current?.title ?? 'Settings'}
          </DialogTitle>
          <span className="hidden text-xs text-muted-foreground sm:block">
            Your workspace, your way
          </span>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8 pt-3 sm:px-8 sm:pt-5">
          <DialogDescription className="mb-7 max-w-lg text-sm leading-relaxed">
            {current?.description ??
              (entries.length
                ? 'Choose how this workspace works for you.'
                : 'Plugins can add settings to this workspace.')}
          </DialogDescription>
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
                <>No settings found for “{query}”. Try a different search.</>
              ) : (
                'No settings sections are registered yet.'
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
