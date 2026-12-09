import { useEffect, useRef, useState } from 'react';

import {
  CommandLineError,
  runLine,
  setTransient,
  type PaneProps,
  type WorkspaceStore,
} from '@constructive-workspace/core';
import { useWorkspace } from '@constructive-workspace/core/react';

const NONE: readonly string[] = [];

export const linesOf = (store: WorkspaceStore): readonly string[] =>
  (store.getState().transient.terminal?.lines as string[] | undefined) ?? NONE;

const say = (store: WorkspaceStore, added: readonly string[]) =>
  setTransient(store, 'terminal', { lines: [...linesOf(store), ...added] });

// Runs a line of workspace commands and keeps what it said. A terminal for
// a real shell is the same pane with a host service behind it.
export async function enter(store: WorkspaceStore, line: string) {
  say(store, [`› ${line}`]);
  try {
    const output = await runLine(store, line);
    if (output) say(store, output.split('\n'));
  } catch (error) {
    const output = error instanceof CommandLineError ? error.output : '';
    say(store, [
      ...(output ? output.split('\n') : []),
      error instanceof Error ? error.message : String(error),
    ]);
  }
}

// What it printed is kept in the workspace's transient state, not in the
// component, so `terminal.clear` can reach it and a closed drawer keeps it.
export default function Terminal({ focused, store }: PaneProps) {
  const lines = useWorkspace(
    (state) => (state.transient.terminal?.lines as string[] | undefined) ?? NONE
  );
  const [line, setLine] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  // The pane in use takes the keyboard: opening the drawer focuses it.
  useEffect(() => {
    if (focused) input.current?.focus();
  }, [focused]);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [lines]);
  return (
    <form
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        fontFamily: 'ui-monospace, monospace',
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!line.trim()) return;
        setLine('');
        void enter(store, line);
      }}
    >
      <pre
        aria-label="Terminal output"
        aria-live="polite"
        style={{ flex: 1, margin: 0, overflow: 'auto', whiteSpace: 'pre-wrap' }}
      >
        {lines.join('\n')}
        <div ref={end} />
      </pre>
      <input
        ref={input}
        aria-label="Terminal"
        placeholder="keys"
        spellCheck={false}
        autoComplete="off"
        value={line}
        onChange={(event) => setLine(event.target.value)}
      />
    </form>
  );
}
