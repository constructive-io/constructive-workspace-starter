import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Command as CommandIcon,
  Layers3,
  PanelTop,
  Search,
  X,
} from 'lucide-react';

import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@constructive-io/ui/command';
import { Input } from '@constructive-io/ui/input';
import { Kbd } from '@constructive-io/ui/kbd';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@constructive-io/ui/tabs';
import {
  EmptyState,
  Panel,
  TooltipIconButton,
  nativeSelectClass,
} from '@constructive-io/ui/workspace-kit';
import {
  CommandLineError,
  complete,
  definePane,
  findPane,
  leaderOf,
  runLine,
  setTransient,
  type ArgShape,
  type Completion,
  type WorkspaceStore,
  type PaneFrameProps,
  type TabsProps,
  type PaneProps,
} from '@constructive-workspace/core';
import { useWorkspace } from '@constructive-workspace/core/react';

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

// Runs something for the chrome and keeps what it said, or what went wrong,
// where the command line shows it. Returns whether it worked.
export function attempt(store: WorkspaceStore, action: () => unknown): boolean {
  try {
    const output = action();
    setTransient(store, 'chrome', typeof output === 'string' ? { output } : {});
    return true;
  } catch (error) {
    setTransient(store, 'chrome', { error: messageOf(error) });
    return false;
  }
}

// Runs a line typed by the user: `open hello.greeting; focus greeting`.
// Resolves with whether every command on it worked.
export function submit(store: WorkspaceStore, line: string): Promise<boolean> {
  return runLine(store, line).then(
    (output) => {
      setTransient(store, 'chrome', output ? { output } : {});
      return true;
    },
    (error: unknown) => {
      const output = error instanceof CommandLineError ? error.output : '';
      setTransient(store, 'chrome', {
        error: messageOf(error),
        ...(output ? { output } : {}),
      });
      return false;
    }
  );
}

function TopBar({ store }: PaneProps) {
  const layoutName = useWorkspace((state) => state.layoutName);
  const { layouts, panes } = store.registry;
  const kinds = [...panes].filter(([, pane]) => !pane.internal);
  return (
    <header
      className="flex min-w-0 flex-1 items-center gap-2 border-b border-sidebar-border bg-sidebar px-2.5 sm:gap-3 sm:px-4"
      aria-label="Workspace toolbar"
    >
      <div className="flex shrink-0 items-center gap-2">
        <span className="grid size-6 place-items-center rounded-md bg-primary/12 text-info-foreground">
          <Layers3 aria-hidden="true" className="size-3.5" />
        </span>
        <strong className="hidden text-sm font-semibold tracking-tight sm:inline">
          Workspace
        </strong>
      </div>
      {layouts.size > 0 && (
        <label className="flex min-w-0 items-center gap-1.5 sm:border-s sm:ps-3">
          <span className="sr-only">Layout</span>
          <select
            className={`${nativeSelectClass} h-7 max-w-full bg-background text-xs`}
            value={layoutName ?? ''}
            onChange={(event) =>
              attempt(store, () =>
                store.run('workspace.layout', { name: event.target.value })
              )
            }
          >
            {layoutName === null && <option value="">None</option>}
            {[...layouts].map(([name, layout]) => (
              <option key={name} value={name}>
                {layout.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="ms-auto flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {kinds.map(([kind, pane]) => (
          <Button
            key={kind}
            type="button"
            size="xs"
            variant="ghost"
            className="shrink-0"
            title={pane.description ?? `Open ${pane.title}`}
            aria-label={`Open ${pane.title}`}
            onClick={() =>
              attempt(store, () => store.run('workspace.open', { kind }))
            }
          >
            {pane.icon && <pane.icon />}
            {pane.title}
          </Button>
        ))}
      </div>
      <Button
        type="button"
        size="xs"
        variant="outline"
        className="shrink-0 bg-background"
        aria-label="Commands"
        title="Find a command"
        onClick={() =>
          store.run('workspace.overlay', { kind: 'chrome.palette' })
        }
      >
        <Search aria-hidden="true" className="size-3.5" />
        <span className="hidden sm:inline">Commands</span>
      </Button>
    </header>
  );
}

function CommandLine({ store }: PaneProps) {
  const [line, setLine] = useState('');
  // What Tab found when there is more than one thing it could be.
  const [hints, setHints] = useState<Completion[]>([]);
  const error = useWorkspace((state) => state.transient.chrome?.error);
  const output = useWorkspace((state) => state.transient.chrome?.output);
  // What the palette hands over for the user to finish.
  const draft = useWorkspace((state) => state.transient.chrome?.draft);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (typeof draft !== 'string') return;
    setLine(draft);
    input.current?.focus();
    setTransient(store, 'chrome', {});
  }, [draft, store]);
  const onTab = () => {
    const { from, items } = complete(store, line);
    // Nothing to complete: Tab moves on to the next field, as it does anywhere.
    if (!items.length) return false;
    // As far as every candidate agrees; all the way when there is one.
    let shared = items[0]!.value;
    for (const { value } of items)
      while (!value.startsWith(shared)) shared = shared.slice(0, -1);
    setLine(line.slice(0, from) + shared + (items.length === 1 ? ' ' : ''));
    setHints(items.length === 1 ? [] : items);
    return true;
  };
  return (
    <form
      aria-label="Workspace command line"
      className="relative flex min-w-0 flex-1 items-center gap-2 border-t border-sidebar-border bg-sidebar px-3 font-mono"
      onSubmit={(event) => {
        event.preventDefault();
        setHints([]);
        void submit(store, line).then((worked) => {
          if (worked) setLine('');
        });
      }}
    >
      {(hints.length > 0 || typeof output === 'string') && (
        <pre
          className="absolute inset-x-2 bottom-full z-10 mb-1 max-h-[40vh] overflow-auto rounded-lg border bg-popover px-3 py-2 text-xs whitespace-pre-wrap text-popover-foreground shadow-lg"
          aria-live="polite"
        >
          {hints.length > 0
            ? hints.map((hint) => hint.value).join('  ')
            : (output as string)}
        </pre>
      )}
      <ChevronRight
        className="size-4 shrink-0 text-info-foreground"
        aria-hidden="true"
      />
      <Input
        ref={input}
        size="sm"
        className="min-w-0 flex-1 border-transparent bg-transparent before:hidden focus-within:bg-background dark:bg-transparent [&_input]:font-mono [&_input]:text-xs"
        aria-label="Command line"
        placeholder="open hello.greeting"
        spellCheck={false}
        autoComplete="off"
        value={line}
        onChange={(event) => {
          setLine(event.target.value);
          setHints([]);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Tab' || event.shiftKey) return;
          if (onTab()) event.preventDefault();
        }}
      />
      {typeof error === 'string' && (
        <span
          role="alert"
          className="max-w-[50%] truncate text-xs text-destructive"
          title={error}
        >
          {error}
        </span>
      )}
    </form>
  );
}

function Palette({ store }: PaneProps) {
  const [query, setQuery] = useState('');

  const found = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return [...store.registry.commands].filter(
      ([id, command]) =>
        !command.internal &&
        (id.toLowerCase().includes(needle) ||
          command.title.toLowerCase().includes(needle))
    );
  }, [query, store]);
  const close = () => store.run('workspace.dismiss');
  const choose = (id: string) => {
    const command = store.registry.commands.get(id)!;
    close();
    const shape: ArgShape = command.args ?? {};
    const needs = Object.values(shape).some(
      (arg) => arg.spec.presence === 'required'
    );
    // A command that needs arguments is finished on the command line.
    if (needs) setTransient(store, 'chrome', { draft: `${id} ` });
    else attempt(store, () => store.run(id));
  };

  return (
    <CommandDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      label="Commands"
      shouldFilter={false}
      className="overflow-hidden"
    >
      <CommandInput
        aria-label="Find a command"
        placeholder="Find a command…"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList
        className="min-h-0 border-t bg-popover"
        label="Available commands"
      >
        <CommandEmpty>No command matches.</CommandEmpty>
        <CommandGroup heading="Workspace commands">
          {found.map(([id, command]) => (
            <CommandItem
              key={id}
              value={id}
              className="gap-2"
              onSelect={() => choose(id)}
            >
              <CommandIcon
                aria-hidden="true"
                className="size-3.5 text-muted-foreground"
              />
              <span className="min-w-0 truncate">{command.title}</span>
              <code className="ms-auto shrink-0 text-2xs text-muted-foreground">
                {id}
              </code>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
      <footer className="relative flex justify-end gap-3 border-t px-3 py-2 text-2xs text-muted-foreground">
        <span>
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> Navigate
        </span>
        <span>
          <Kbd>Enter</Kbd> Run
        </span>
        <span>
          <Kbd>Esc</Kbd> Close
        </span>
      </footer>
    </CommandDialog>
  );
}

function Empty({ store }: PaneProps) {
  const kinds = [...store.registry.panes].filter(([, pane]) => !pane.internal);
  return (
    <EmptyState
      icon={PanelTop}
      title="No pane is open."
      description="Open a pane to get started."
      className="m-auto"
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {kinds.map(([kind, pane]) => (
            <Button
              key={kind}
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                attempt(store, () => store.run('workspace.open', { kind }))
              }
            >
              Open {pane.title}
            </Button>
          ))}
        </div>
      }
    />
  );
}

// The header and border around an ordinary pane.
export function PaneFrame({
  pane,
  focused,
  store,
  definition,
  children,
}: PaneFrameProps) {
  return (
    <Panel
      className="flex min-h-0 min-w-0 flex-1 flex-col data-focused:ring-1 data-focused:ring-ring [&>div]:min-h-0"
      bodyClassName="flex min-h-0 flex-col p-0"
      data-focused={focused || undefined}
      onMouseDownCapture={() => {
        if (!focused) store.run('workspace.focus', { id: pane.id });
      }}
    >
      <header className="flex min-h-9 shrink-0 items-center gap-2 border-b px-3">
        {definition.icon ? (
          <definition.icon className="size-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <PanelTop
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        )}
        <h2 className="min-w-0 truncate text-sm font-medium">
          {pane.title ?? definition.title}
        </h2>
        <code className="hidden truncate text-2xs text-muted-foreground sm:inline">
          {pane.id}
        </code>
        <Marks id={pane.id} />
        <span className="flex-1" />
        {!pane.locked && (
          <TooltipIconButton
            label={`Close ${pane.title ?? definition.title}`}
            side="bottom"
            className="size-6"
            onClick={() =>
              attempt(store, () =>
                store.run('workspace.close', { id: pane.id })
              )
            }
          >
            <X aria-hidden="true" className="size-3.5" />
          </TooltipIconButton>
        )}
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-auto p-3">
        {children}
      </div>
    </Panel>
  );
}

// What a pane is in the workspace: the active process, the target, or a
// follower and of which pane.
function Marks({ id }: { id: string }) {
  const marks = useWorkspace((state) => {
    const pane = findPane(state, id);
    const leader = pane?.follow ? leaderOf(state, id)?.id : undefined;
    return [
      state.active === id ? 'active' : '',
      state.target === id ? 'target' : '',
      pane?.follow
        ? `follows ${pane.follow === 'active' ? 'active: ' : ''}${leader ?? 'nothing'}`
        : '',
    ]
      .filter(Boolean)
      .join('|');
  });
  return (
    <>
      {marks.split('|').map(
        (mark) =>
          mark && (
            <Badge
              key={mark}
              variant={mark === 'active' ? 'secondary' : 'outline'}
              className="max-w-32 truncate text-2xs font-normal"
            >
              {mark === 'active' && (
                <Check aria-hidden="true" className="size-3" />
              )}
              {mark}
            </Badge>
          )
      )}
    </>
  );
}

// The bar of a group of tabs. Clicking a tab focuses its pane, and the
// group shows the pane used last.
export function TabBar({ tabs, shown, store, children }: TabsProps) {
  return (
    <Tabs
      value={shown.id}
      onValueChange={(id) => store.run('workspace.focus', { id })}
      className="min-h-0 min-w-0 flex-1 gap-2"
    >
      <TabsList
        aria-label="Open panes"
        className="shrink-0 self-start border bg-muted"
      >
        {tabs.children.map((pane) => (
          <TabsTrigger
            key={pane.id}
            value={pane.id}
            className="min-h-7 gap-2 px-2.5"
          >
            {pane.title ??
              store.registry.panes.get(pane.kind)?.title ??
              pane.kind}{' '}
            <code className="text-2xs text-muted-foreground">{pane.id}</code>
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={shown.id} className="flex min-h-0 flex-col">
        {children}
      </TabsContent>
    </Tabs>
  );
}

const chromePane = { frame: 'none', single: true, internal: true } as const;

export const panes = {
  topbar: definePane({ title: 'Top bar', Visual: TopBar, ...chromePane }),
  commandline: definePane({
    title: 'Command line',
    Visual: CommandLine,
    ...chromePane,
  }),
  palette: definePane({ title: 'Commands', Visual: Palette, ...chromePane }),
  empty: definePane({ title: 'Empty', Visual: Empty, ...chromePane }),
};
