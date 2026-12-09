import { describe, expect, it } from 'vitest';

import {
  createWorkspaceStore,
  dispatchKey,
  findPane,
} from '@constructive-workspace/core';
import hello from '@constructive-workspace/example-hello';

import terminal, { DRAWER } from '../index.ts';
import { enter, linesOf } from '../terminal.tsx';

const make = () =>
  createWorkspaceStore({
    extensions: [hello, terminal],
    frame: 'terminal.drawer',
    layout: 'hello.welcome',
  });

describe('the terminal drawer', () => {
  it('opens with a key from anywhere and closes with Escape while in use', () => {
    const store = make();
    store.run('workspace.focus', { id: 'greeting' });
    const hidden = () => findPane(store.getState(), DRAWER)?.hidden ?? false;
    expect(hidden()).toBe(true);
    dispatchKey(store, 'ctrl+`');
    expect(hidden()).toBe(false);
    expect(store.getState().focus).toBe(DRAWER);
    // Escape is typed in the terminal's field; the pane's binding gets it.
    const result = dispatchKey(store, 'escape', { typing: true });
    expect(result.ran[0]).toMatchObject({ level: 'pane' });
    expect(hidden()).toBe(true);
    expect(store.getState().focus).toBe('greeting');
    // With the terminal not in use, Escape is not the terminal's.
    expect(
      dispatchKey(store, 'escape').ran.some((run) => run.level === 'pane')
    ).toBe(false);
  });

  it('runs a line and clears what it said with its own key', async () => {
    const store = make();
    dispatchKey(store, 'mod+j');
    await enter(store, 'workspace.keys down');
    expect(linesOf(store)).toEqual([
      '› workspace.keys down',
      'Keys travel down.',
    ]);
    dispatchKey(store, 'mod+l', { typing: true });
    expect(linesOf(store)).toEqual([]);
  });
});
