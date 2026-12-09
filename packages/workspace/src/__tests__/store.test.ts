import { describe, expect, it } from 'vitest';

import {
  API_VERSION,
  column,
  content,
  createWorkspaceStore,
  defineExtension,
  definePane,
  fixed,
  pane,
  panesIn,
  row,
  type WorkspaceExtension,
} from '../index.ts';

const Visual = () => null;

const demo = defineExtension({
  id: 'demo',
  apiVersion: API_VERSION,
  panes: {
    note: definePane({ title: 'Note', Visual }),
    settings: definePane({ title: 'Settings', Visual, single: true }),
    bar: definePane({ title: 'Bar', Visual, frame: 'none', internal: true }),
  },
  layouts: {
    two: {
      title: 'Two',
      build: () => row(pane('demo.note'), pane('demo.note')),
    },
    one: { title: 'One', build: () => pane('demo.settings') },
  },
  frames: {
    bars: {
      title: 'Bars',
      build: () =>
        column(pane('demo.bar', { size: fixed(40), locked: true }), content()),
    },
  },
});

const make = (extensions: WorkspaceExtension[] = [demo]) =>
  createWorkspaceStore({ extensions, frame: 'demo.bars', layout: 'demo.two' });
const ids = (store: ReturnType<typeof make>) =>
  panesIn(store.getState().content).map((p) => p.id);

describe('the workspace store', () => {
  it('builds the frame and the layout with readable, distinct ids', () => {
    const store = make();
    expect(panesIn(store.getState().frame).map((p) => p.id)).toEqual(['bar']);
    expect(ids(store)).toEqual(['note', 'note-2']);
  });

  it('keeps the frame when the layout is switched', () => {
    const store = make();
    const frame = store.getState().frame;
    store.run('workspace.layout', { name: 'demo.one' });
    expect(store.getState().frame).toBe(frame);
    expect(ids(store)).toEqual(['settings']);
    expect(store.getState().focus).toBe('settings');
  });

  it('opens a pane beside the focused one and focuses it', () => {
    const store = make();
    store.run('workspace.focus', { id: 'note' });
    store.run('workspace.open', { kind: 'demo.note' });
    expect(ids(store)).toEqual(['note', 'note-3', 'note-2']);
    expect(store.getState().focus).toBe('note-3');
  });

  it('wraps the focused pane in a column to open one below it', () => {
    const store = make();
    store.run('workspace.focus', { id: 'note-2' });
    store.run('workspace.open', { kind: 'demo.note', direction: 'column' });
    const root = store.getState().content;
    expect(root?.type === 'split' && root.children[1]).toMatchObject({
      type: 'split',
      direction: 'column',
      children: [{ id: 'note-2' }, { id: 'note-3' }],
    });
  });

  it('focuses a single pane instead of opening it twice', () => {
    const store = make();
    store.run('workspace.open', { kind: 'demo.settings' });
    store.run('workspace.focus', { id: 'note' });
    store.run('workspace.open', { kind: 'demo.settings' });
    expect(ids(store).filter((id) => id.startsWith('settings'))).toEqual([
      'settings',
    ]);
    expect(store.getState().focus).toBe('settings');
  });

  it('collapses a split when a pane closes, down to no content', () => {
    const store = make();
    store.run('workspace.close', { id: 'note' });
    expect(store.getState().content).toMatchObject({
      type: 'pane',
      id: 'note-2',
    });
    store.run('workspace.close');
    expect(store.getState().content).toBeNull();
    expect(store.getState().focus).toBeNull();
  });

  it('refuses to close a pane of the frame', () => {
    const store = make();
    expect(() => store.run('workspace.close', { id: 'bar' })).toThrow(/locked/);
  });

  it('undoes and redoes changes, but not focus', () => {
    const store = make();
    store.run('workspace.focus', { id: 'note' });
    expect(store.canUndo()).toBe(false);
    store.run('workspace.close', { id: 'note' });
    store.undo();
    expect(ids(store)).toEqual(['note', 'note-2']);
    store.redo();
    expect(ids(store)).toEqual(['note-2']);
  });

  it('shows one overlay pane per kind and dismisses it', () => {
    const store = make();
    store.run('workspace.overlay', { kind: 'demo.settings' });
    store.run('workspace.overlay', { kind: 'demo.settings' });
    expect(store.getState().overlay).toHaveLength(1);
    expect(store.canUndo()).toBe(false);
    store.run('workspace.dismiss');
    expect(store.getState().overlay).toHaveLength(0);
  });

  it('says which command or argument is missing', () => {
    const store = make();
    expect(() => store.run('demo.nope')).toThrow(
      'There is no command "demo.nope".'
    );
    expect(() => store.run('workspace.open')).toThrow(
      '"workspace.open" needs kind.'
    );
    expect(() => store.run('workspace.open', { kind: 'x.y' })).toThrow(
      'There is no pane "x.y".'
    );
  });

  it('tells listeners about a change once, and not about no change', () => {
    const store = make();
    let calls = 0;
    const stop = store.subscribe(() => calls++);
    store.run('workspace.focus', { id: 'note' });
    store.run('workspace.focus', { id: 'note' });
    stop();
    store.run('workspace.focus', { id: 'note-2' });
    expect(calls).toBe(1);
  });
});

describe('registering extensions', () => {
  it('leaves out an extension for another API version, whole', () => {
    const old = { ...demo, id: 'old', apiVersion: 0 };
    const store = createWorkspaceStore({ extensions: [old] });
    expect(store.registry.refused).toEqual([
      { id: 'old', reason: 'It is built for workspace API 0; this is API 1.' },
    ]);
    expect(store.registry.panes.has('old.note')).toBe(false);
  });

  it('leaves out the second extension with the same id', () => {
    const store = make([demo, demo]);
    expect(store.registry.refused.map((r) => r.id)).toEqual(['demo']);
    expect(store.registry.panes.size).toBe(3);
  });

  it('names a frame or layout that does not exist', () => {
    expect(() =>
      createWorkspaceStore({ extensions: [], frame: 'demo.bars' })
    ).toThrow('There is no frame "demo.bars".');
  });
});
