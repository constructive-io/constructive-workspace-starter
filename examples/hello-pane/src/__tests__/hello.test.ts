import { describe, expect, it } from 'vitest';

import {
  createWorkspaceStore,
  dispatchKey,
  findPane,
  runNode,
} from '@constructive-workspace/core';

import hello from '../index.ts';
import { greet } from '../nodes.ts';

describe('the hello extension', () => {
  it('counts a greeting in the pane it is told, and undoes it', () => {
    const store = createWorkspaceStore({
      extensions: [hello],
      layout: 'hello.welcome',
    });
    store.run('hello.greet', { id: 'greeting-2' });
    const count = (id: string) => findPane(store.getState(), id)?.context.count;
    expect([count('greeting'), count('greeting-2')]).toEqual([0, 1]);
    store.undo();
    expect(count('greeting-2')).toBe(0);
  });

  it('greets the active pane with its key before any pane is focused', () => {
    const store = createWorkspaceStore({
      extensions: [hello],
      layout: 'hello.welcome',
    });
    const { focus, active } = store.getState();
    expect(focus).toBeNull();
    dispatchKey(store, 'mod+enter');
    expect(findPane(store.getState(), active!)?.context.count).toBe(1);
  });

  it('computes its node type', () => {
    expect(runNode(greet, { name: 'Ada' })).toEqual({ text: 'Hello, Ada.' });
  });
});
