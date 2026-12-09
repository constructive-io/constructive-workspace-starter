import { useEffect, useMemo, useRef, useState } from 'react';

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
    <header className="cw-bar cw-topbar">
      <strong className="cw-brand">Workspace</strong>
      {layouts.size > 0 && (
        <label className="cw-field">
          <span>Layout</span>
          <select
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
      <span className="cw-spacer" />
      {kinds.map(([kind, pane]) => (
        <button
          key={kind}
          type="button"
          title={pane.description ?? `Open ${pane.title}`}
          onClick={() =>
            attempt(store, () => store.run('workspace.open', { kind }))
          }
        >
          {pane.icon && <pane.icon className="cw-icon" />}
          {pane.title}
        </button>
      ))}
      <button
        type="button"
        title="Find a command"
        onClick={() =>
          store.run('workspace.overlay', { kind: 'chrome.palette' })
        }
      >
        Commands
      </button>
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
      className="cw-bar cw-commandline"
      onSubmit={(event) => {
        event.preventDefault();
        setHints([]);
        void submit(store, line).then((worked) => {
          if (worked) setLine('');
        });
      }}
    >
      {(hints.length > 0 || typeof output === 'string') && (
        <pre className="cw-output" aria-live="polite">
          {hints.length > 0
            ? hints.map((hint) => hint.value).join('  ')
            : (output as string)}
        </pre>
      )}
      <span aria-hidden="true">›</span>
      <input
        ref={input}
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
        <span role="alert" className="cw-error">
          {error}
        </span>
      )}
    </form>
  );
}

function Palette({ store }: PaneProps) {
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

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
    <div className="cw-scrim" onMouseDown={close}>
      <div
        className="cw-palette"
        role="dialog"
        aria-label="Commands"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <input
          ref={input}
          aria-label="Find a command"
          placeholder="Find a command"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setAt(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown')
              setAt((i) => Math.min(i + 1, found.length - 1));
            else if (event.key === 'ArrowUp') setAt((i) => Math.max(i - 1, 0));
            else if (event.key === 'Enter' && found[at]) choose(found[at][0]);
            else return;
            event.preventDefault();
          }}
        />
        <ul role="listbox">
          {found.map(([id, command], index) => (
            <li
              key={id}
              role="option"
              aria-selected={index === at}
              onMouseEnter={() => setAt(index)}
              onClick={() => choose(id)}
            >
              <span>{command.title}</span>
              <code>{id}</code>
            </li>
          ))}
          {found.length === 0 && (
            <li className="cw-none">No command matches.</li>
          )}
        </ul>
      </div>
    </div>
  );
}

function Empty({ store }: PaneProps) {
  const kinds = [...store.registry.panes].filter(([, pane]) => !pane.internal);
  return (
    <div className="cw-empty">
      <p>No pane is open.</p>
      <div>
        {kinds.map(([kind, pane]) => (
          <button
            key={kind}
            type="button"
            onClick={() =>
              attempt(store, () => store.run('workspace.open', { kind }))
            }
          >
            Open {pane.title}
          </button>
        ))}
      </div>
    </div>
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
    <section
      className="cw-pane"
      data-focused={focused || undefined}
      onMouseDownCapture={() => {
        if (!focused) store.run('workspace.focus', { id: pane.id });
      }}
    >
      <header className="cw-pane-header">
        {definition.icon && <definition.icon className="cw-icon" />}
        <span className="cw-pane-title">{pane.title ?? definition.title}</span>
        <code>{pane.id}</code>
        <Marks id={pane.id} />
        <span className="cw-spacer" />
        {!pane.locked && (
          <button
            type="button"
            aria-label={`Close ${pane.title ?? definition.title}`}
            onClick={() =>
              attempt(store, () =>
                store.run('workspace.close', { id: pane.id })
              )
            }
          >
            ×
          </button>
        )}
      </header>
      <div className="cw-pane-body">{children}</div>
    </section>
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
            <span key={mark} className="cw-mark">
              {mark}
            </span>
          )
      )}
    </>
  );
}

// The bar of a group of tabs. Clicking a tab focuses its pane, and the
// group shows the pane used last.
export function TabBar({ tabs, shown, store, children }: TabsProps) {
  return (
    <div className="cw-tabs">
      <div className="cw-tab-bar" role="tablist">
        {tabs.children.map((pane) => (
          <button
            key={pane.id}
            type="button"
            role="tab"
            aria-selected={pane === shown}
            onClick={() => store.run('workspace.focus', { id: pane.id })}
          >
            {pane.title ??
              store.registry.panes.get(pane.kind)?.title ??
              pane.kind}{' '}
            <code>{pane.id}</code>
          </button>
        ))}
      </div>
      <div className="cw-tabs-body" role="tabpanel">
        {children}
      </div>
    </div>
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
