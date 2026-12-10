import { useEffect, useRef, useState } from 'react';

import { Input } from '@constructive-io/ui/input';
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
  const end = useRef<HTMLSpanElement>(null);
  // The pane in use takes the keyboard: opening the drawer focuses it.
  useEffect(() => {
    if (focused) input.current?.focus({ preventScroll: true });
  }, [focused]);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [lines]);
  return (
    <form
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-muted/40 font-mono text-xs"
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
        className="min-h-0 flex-1 overflow-auto px-3 py-2 leading-relaxed whitespace-pre-wrap"
      >
        {lines.join('\n')}
        <span ref={end} />
      </pre>
      <div className="flex items-center gap-1 border-t bg-card px-2 py-1">
        <span aria-hidden="true" className="ps-1 text-info-foreground">
          ›
        </span>
        <Input
          ref={input}
          aria-label="Terminal"
          placeholder="keys"
          spellCheck={false}
          autoComplete="off"
          size="sm"
          className="min-w-0 border-transparent bg-transparent before:hidden dark:bg-transparent [&_input]:font-mono [&_input]:text-xs"
          value={line}
          onChange={(event) => setLine(event.target.value)}
        />
      </div>
    </form>
  );
}
