'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { motion, useIsPresent, useReducedMotion } from 'motion/react';
import {
  Command as CommandIcon,
  LayoutTemplate,
  Layers3,
  PanelLeftClose,
  PanelLeftOpen,
  PanelTop,
  Search,
  Settings2,
  SquareTerminal,
  X,
} from 'lucide-react';

import { transitions } from '@constructive-io/ui';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@constructive-io/ui/select';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@constructive-io/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@constructive-io/ui/tooltip';
import {
  EmptyState,
  Panel,
  TooltipIconButton,
} from '@constructive-io/ui/workspace-kit';
import {
  CommandLineError,
  complete,
  definePane,
  findPane,
  isPaneCloseable,
  leaderOf,
  runLine,
  setTransient,
  type ArgShape,
  type Completion,
  type JsonObject,
  type LayoutNode,
  type WorkspaceStore,
  type PaneFrameProps,
  type TabsProps,
  type PaneProps,
} from '@constructive-workspace/core';
import { useWorkspace } from '@constructive-workspace/core/react';

import { usePresenceMotion } from './motion.tsx';

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

function setCommandFeedback(store: WorkspaceStore, feedback: JsonObject) {
  // Preserve preferences, but consume command/palette feedback (including draft).
  const { sidebarCollapsed, settingsSection, onboardingCompleted } =
    store.getState().transient.chrome ?? {};
  setTransient(store, 'chrome', {
    ...(typeof sidebarCollapsed === 'boolean' ? { sidebarCollapsed } : {}),
    ...(typeof settingsSection === 'string' ? { settingsSection } : {}),
    ...(typeof onboardingCompleted === 'boolean'
      ? { onboardingCompleted }
      : {}),
    ...feedback,
  });
}

// Runs something for the chrome and keeps what it said, or what went wrong,
// where the command line shows it. Returns whether it worked.
export function attempt(
  store: WorkspaceStore,
  action: () => unknown
): boolean | Promise<boolean> {
  const success = (output: unknown) => {
    setCommandFeedback(store, typeof output === 'string' ? { output } : {});
    return true;
  };
  const failure = (error: unknown) => {
    setCommandFeedback(store, { error: messageOf(error) });
    return false;
  };
  try {
    const output = action();
    return output instanceof Promise
      ? output.then(success, failure)
      : success(output);
  } catch (error) {
    return failure(error);
  }
}

// Runs a line typed by the user: `open hello.greeting; focus greeting`.
// Resolves with whether every command on it worked.
export function submit(store: WorkspaceStore, line: string): Promise<boolean> {
  return runLine(store, line).then(
    (output) => {
      setCommandFeedback(store, output ? { output } : {});
      return true;
    },
    (error: unknown) => {
      const output = error instanceof CommandLineError ? error.output : '';
      setCommandFeedback(store, {
        error: messageOf(error),
        ...(output ? { output } : {}),
      });
      return false;
    }
  );
}

export function hasSidebar(node: LayoutNode): boolean {
  if (node.hidden) return false;
  if (node.type === 'pane') return node.kind === 'chrome.sidebar';
  return node.type === 'split' && node.children.some(hasSidebar);
}

function Sidebar({ store }: PaneProps) {
  const collapsed = useWorkspace(
    (state) => state.transient.chrome?.sidebarCollapsed === true
  );
  const selectedKind = useWorkspace((state) => {
    const focused = state.focus ? findPane(state, state.focus) : undefined;
    if (focused && !store.registry.panes.get(focused.kind)?.internal)
      return focused.kind;
    return state.target ? findPane(state, state.target)?.kind : undefined;
  });
  const reduced = useReducedMotion();
  const panesId = useId();
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar';

  return (
    <motion.aside
      aria-label="Workspace sidebar"
      initial={false}
      animate={{ width: collapsed ? 56 : 300 }}
      transition={reduced ? { duration: 0 } : transitions.panel}
      className="flex min-h-0 max-w-[65vw] flex-1 flex-col overflow-hidden border-e border-sidebar-border bg-sidebar text-sidebar-foreground"
    >
      <div className="flex h-10 shrink-0 items-center border-b border-sidebar-border bg-background/50 ps-[11px]">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-8 shrink-0 text-muted-foreground hover:bg-overlay-hover hover:text-foreground"
              aria-label={toggleLabel}
              aria-expanded={!collapsed}
              aria-controls={panesId}
              onClick={() => store.run('chrome.toggleSidebar')}
            >
              <ToggleIcon aria-hidden="true" className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">{toggleLabel}</TooltipContent>
        </Tooltip>
      </div>
      <div className="flex h-10 shrink-0 items-center gap-1 whitespace-nowrap ps-[11px] text-foreground">
        <span className="grid size-8 shrink-0 place-items-center">
          <Layers3 aria-hidden="true" className="size-4 text-primary" />
        </span>
        {!collapsed && (
          <span className="truncate pe-3 text-sm font-medium">Workspace</span>
        )}
      </div>
      <div
        aria-hidden="true"
        className="mx-[11px] border-t border-sidebar-border"
      />
      <nav
        id={panesId}
        aria-label="Open a pane"
        className="flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto py-2 ps-[11px] pe-3"
      >
        <span
          aria-hidden="true"
          className={`shrink-0 truncate px-2 py-1 text-xs font-medium text-muted-foreground motion-safe:transition-opacity ${collapsed ? 'opacity-0' : ''}`}
        >
          Panes
        </span>
        {[...store.registry.panes]
          .filter(([, pane]) => !pane.internal)
          .map(([kind, pane]) => {
            const Icon = pane.icon ?? PanelTop;
            const label = `Open ${pane.title}`;
            const selected = kind === selectedKind;
            return (
              <Tooltip key={kind} disabled={!collapsed}>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={label}
                    aria-current={selected || undefined}
                    className={`h-8 min-w-8 shrink-0 justify-start gap-1 px-0 ${selected ? 'bg-(--accent-subtle) font-medium text-foreground not-pointer-coarse:[&:hover]:bg-(--accent-subtle-hover)' : 'font-normal text-sidebar-foreground not-pointer-coarse:[&:hover]:bg-(--accent-subtle) not-pointer-coarse:[&:hover]:text-foreground'}`}
                    onClick={() =>
                      attempt(store, () =>
                        store.run('workspace.open', { kind })
                      )
                    }
                  >
                    {selected && (
                      <span
                        aria-hidden="true"
                        data-slot="sidebar-active-indicator"
                        className="pointer-events-none absolute -start-2 top-1/2 h-5 w-1 -translate-y-1/2 rounded-full bg-foreground"
                      />
                    )}
                    <span className="grid size-8 shrink-0 place-items-center">
                      <Icon aria-hidden="true" className="size-4" />
                    </span>
                    {!collapsed && (
                      <span className="truncate pe-2">{pane.title}</span>
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">{label}</TooltipContent>
              </Tooltip>
            );
          })}
      </nav>
    </motion.aside>
  );
}

function TopBar({ store }: PaneProps) {
  const layoutName = useWorkspace((state) => state.layoutName);
  const sidebar = useWorkspace((state) => hasSidebar(state.frame));
  const { layouts, panes } = store.registry;
  const kinds = sidebar ? [] : [...panes].filter(([, pane]) => !pane.internal);
  return (
    <header
      className="flex min-w-0 flex-1 items-center gap-2 border-b border-sidebar-border bg-sidebar px-2.5"
      aria-label="Workspace toolbar"
    >
      {!sidebar && (
        <div className="flex shrink-0 items-center gap-2">
          <Layers3
            aria-hidden="true"
            className="size-3.5 text-muted-foreground"
          />
          <strong className="hidden text-sm font-medium sm:inline">
            Workspace
          </strong>
        </div>
      )}
      {layouts.size > 0 && (
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          {!sidebar && (
            <span aria-hidden="true" className="h-4 w-px bg-sidebar-border" />
          )}
          <Select
            value={layoutName}
            onValueChange={(name) =>
              attempt(store, () => store.run('workspace.layout', { name }))
            }
          >
            <SelectTrigger
              size="sm"
              aria-label="Layout"
              className="max-w-36 min-w-0 border-transparent bg-transparent px-2 text-muted-foreground before:hidden hover:bg-overlay-hover hover:text-foreground dark:bg-transparent"
            >
              <LayoutTemplate aria-hidden="true" className="size-3.5" />
              <SelectValue placeholder="None" />
            </SelectTrigger>
            <SelectContent>
              {[...layouts].map(([name, layout]) => (
                <SelectItem key={name} value={name}>
                  {layout.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div
        role="group"
        aria-label="Open a pane"
        className="ms-auto flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-md bg-overlay-hover/50 p-0.5 [scrollbar-width:none] empty:hidden"
      >
        {kinds.map(([kind, pane]) => {
          const Icon = pane.icon ?? PanelTop;
          return (
            <Button
              key={kind}
              type="button"
              size="xs"
              variant="ghost"
              className="shrink-0 gap-1.5 px-2 font-normal text-muted-foreground hover:text-foreground"
              title={pane.description ?? `Open ${pane.title}`}
              aria-label={`Open ${pane.title}`}
              onClick={() =>
                attempt(store, () => store.run('workspace.open', { kind }))
              }
            >
              <span aria-hidden="true">
                <Icon className="size-3.5" />
              </span>
              <span className="hidden sm:inline">{pane.title}</span>
            </Button>
          );
        })}
      </div>
      <span
        aria-hidden="true"
        className={
          sidebar
            ? 'ms-auto h-4 w-px shrink-0 bg-sidebar-border'
            : 'h-4 w-px shrink-0 bg-sidebar-border'
        }
      />
      <TooltipIconButton
        label="Settings"
        side="bottom"
        className="size-7 shrink-0 text-muted-foreground hover:text-foreground"
        onClick={() => {
          void attempt(store, () => store.run('chrome.settings'));
        }}
      >
        <Settings2 aria-hidden="true" className="size-3.5" />
      </TooltipIconButton>
      <TooltipIconButton
        label="Commands"
        side="bottom"
        className="size-7 shrink-0 text-muted-foreground hover:text-foreground"
        onClick={() =>
          store.run('workspace.overlay', { kind: 'chrome.palette' })
        }
      >
        <Search aria-hidden="true" className="size-3.5" />
      </TooltipIconButton>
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
    setCommandFeedback(store, {});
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
      className="relative flex min-w-0 flex-1 items-center gap-2 border-t border-sidebar-border bg-sidebar px-2.5"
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
          className="absolute inset-x-2 bottom-full z-10 mb-1 max-h-[40vh] overflow-auto rounded-lg border bg-popover px-3 py-2 font-mono text-xs whitespace-pre-wrap text-popover-foreground shadow-lg"
          aria-live="polite"
        >
          {hints.length > 0
            ? hints.map((hint) => hint.value).join('  ')
            : (output as string)}
        </pre>
      )}
      <span
        aria-hidden="true"
        className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
      >
        <SquareTerminal className="size-3.5" />
        <span className="hidden sm:inline">Command</span>
      </span>
      <span
        aria-hidden="true"
        className="h-4 w-px shrink-0 bg-sidebar-border"
      />
      <Input
        ref={input}
        unstyled
        size="sm"
        className="relative inline-flex min-w-0 flex-1 rounded-md border border-sidebar-border bg-background/70 focus-within:border-muted-foreground/40 [&_input]:h-6 [&_input]:min-h-0 [&_input]:font-mono [&_input]:text-xs"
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
      <div className="hidden shrink-0 items-center gap-3 border-s ps-2 text-2xs text-muted-foreground md:flex">
        <span>
          <Kbd>Tab</Kbd> Complete
        </span>
        <span>
          <Kbd>Enter</Kbd> Run
        </span>
      </div>
    </form>
  );
}

function PaletteDraftHandoff({
  draft,
  store,
}: {
  draft: RefObject<string | null>;
  store: WorkspaceStore;
}) {
  useEffect(
    () => () => {
      const line = draft.current;
      if (line === null) return;
      // The dialog restores its previous focus on a timer when it unmounts.
      setTimeout(() => setCommandFeedback(store, { draft: line }));
    },
    [draft, store]
  );
  return null;
}

function Palette({ store }: PaneProps) {
  const [query, setQuery] = useState('');
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const draft = useRef<string | null>(null);
  const present = useIsPresent();
  const overlayMotion = usePresenceMotion('fade');

  const found = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return [...store.registry.commands].filter(
      ([id, command]) =>
        !command.internal &&
        (id.toLowerCase().includes(needle) ||
          command.title.toLowerCase().includes(needle))
    );
  }, [query, store]);
  const close = () => {
    if (present) store.run('workspace.dismiss');
  };
  const choose = (id: string) => {
    if (!present) return;
    const command = store.registry.commands.get(id)!;
    const shape: ArgShape = command.args ?? {};
    const needs = Object.values(shape).some(
      (arg) => arg.spec.presence === 'required'
    );
    // A command that needs arguments is finished on the command line.
    if (needs) draft.current = `${id} `;
    close();
    if (!needs) attempt(store, () => store.run(id));
  };

  return (
    <motion.div
      ref={setContainer}
      {...overlayMotion}
      className="fixed inset-0 z-[var(--z-layer-toast)]"
    >
      {container && (
        <CommandDialog
          open
          container={container}
          overlayClassName="fixed inset-0 z-[var(--z-layer-toast)] bg-black/32 backdrop-blur-sm"
          onOpenChange={(open) => {
            if (!open) close();
          }}
          label="Commands"
          shouldFilter={false}
          className="overflow-hidden data-[state=open]:animate-none data-[state=closed]:animate-none"
        >
          <PaletteDraftHandoff draft={draft} store={store} />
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
      )}
    </motion.div>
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
  headerless = false,
}: PaneFrameProps & { headerless?: boolean }) {
  const focus = () => {
    if (!focused) store.run('workspace.focus', { id: pane.id });
  };
  if (headerless)
    return (
      <div
        className="flex min-h-0 min-w-0 flex-1 flex-col"
        onMouseDownCapture={focus}
      >
        {children}
      </div>
    );
  return (
    <Panel
      className="flex min-h-0 min-w-0 flex-1 flex-col data-focused:ring-1 data-focused:ring-foreground/15 [&>div]:min-h-0"
      bodyClassName="flex min-h-0 flex-col p-0"
      data-focused={focused || undefined}
      onMouseDownCapture={focus}
    >
      <header className="flex h-8 shrink-0 items-center gap-1.5 border-b px-2.5">
        {definition.icon ? (
          <definition.icon className="size-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <PanelTop
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        )}
        <h2
          className={`min-w-0 truncate text-sm font-medium${pane.preview ? ' italic' : ''}`}
          title={pane.id}
        >
          {pane.title ?? definition.title}
        </h2>
        <span className="flex-1" />
        <Marks id={pane.id} />
        {isPaneCloseable(pane) && (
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

export function HeaderlessPaneFrame(props: PaneFrameProps) {
  return <PaneFrame {...props} headerless />;
}

// What a pane is in the workspace: the active process, the target, or a
// follower and of which pane.
function Marks({ id }: { id: string }) {
  const active = useWorkspace((state) => state.active === id);
  const target = useWorkspace((state) => state.target === id);
  const follow = useWorkspace((state) => findPane(state, id)?.follow);
  const leader = useWorkspace((state) =>
    follow ? leaderOf(state, id)?.id : undefined
  );
  return (
    <>
      {follow && (
        <Badge
          variant="outline"
          className="text-2xs font-normal text-muted-foreground"
          title={`Follows ${follow === 'active' ? 'active: ' : ''}${leader ?? 'nothing'}`}
        >
          {follow === 'active' ? 'Follows active' : 'Following'}
        </Badge>
      )}
      {target && (
        <Badge
          variant="outline"
          className="text-2xs font-normal text-muted-foreground"
        >
          Target
        </Badge>
      )}
      {active && (
        <span
          className="mx-1 size-1.5 shrink-0 rounded-full bg-muted-foreground"
          title="Active pane"
        >
          <span className="sr-only">Active pane</span>
        </span>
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
      className="min-h-0 min-w-0 flex-1 gap-0"
    >
      <TabsList
        aria-label="Open panes"
        className="min-h-8 w-full shrink-0 justify-start gap-0.5 rounded-none bg-transparent px-2 [&_[data-slot=tabs-indicator]]:hidden"
      >
        {tabs.children.map((pane) => {
          const definition = store.registry.panes.get(pane.kind);
          const Icon = definition?.icon ?? PanelTop;
          const title = pane.title ?? definition?.title ?? pane.kind;
          return (
            <TabsTrigger
              key={pane.id}
              value={pane.id}
              title={title}
              aria-label={title}
              onClick={() => {
                if (pane.id === shown.id)
                  store.run('workspace.focus', { id: pane.id });
              }}
              onDoubleClick={() => {
                if (pane.preview) store.run('workspace.pin', { id: pane.id });
              }}
              className="min-h-6 min-w-0 cursor-pointer gap-1.5 rounded-md px-2 py-1 text-xs leading-4 font-normal text-muted-foreground transition-[color,background-color] hover:bg-[var(--accent-subtle,var(--overlay-hover))] hover:text-foreground data-[active]:bg-[var(--accent-subtle,var(--overlay-hover))] motion-reduce:transition-none"
            >
              <span aria-hidden="true">
                <Icon className="size-3.5" />
              </span>
              <span className={pane.preview ? 'italic' : undefined}>
                {title}
              </span>
            </TabsTrigger>
          );
        })}
      </TabsList>
      <TabsContent value={shown.id} className="flex min-h-0 flex-col">
        {children}
      </TabsContent>
    </Tabs>
  );
}

const chromePane = { frame: 'none', single: true, internal: true } as const;

export const panes = {
  sidebar: definePane({ title: 'Sidebar', Visual: Sidebar, ...chromePane }),
  topbar: definePane({ title: 'Top bar', Visual: TopBar, ...chromePane }),
  commandline: definePane({
    title: 'Command line',
    Visual: CommandLine,
    ...chromePane,
  }),
  palette: definePane({ title: 'Commands', Visual: Palette, ...chromePane }),
  empty: definePane({ title: 'Empty', Visual: Empty, ...chromePane }),
};
