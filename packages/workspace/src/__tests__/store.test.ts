import { describe, expect, it } from 'vitest';

import {
  API_VERSION,
  column,
  content,
  createWorkspaceStore,
  defineExtension,
  definePane,
  dispatchKey,
  findPane,
  fixed,
  pane,
  panesIn,
  row,
  runLine,
  tabs,
  tabsOf,
  updatePane,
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
    navigation: {
      title: 'Navigation',
      build: () =>
        row(
          column(
            pane('demo.note', { id: 'upper' }),
            pane('demo.note', { id: 'lower' })
          ),
          column(
            tabs(
              pane('demo.note', { id: 'first' }),
              pane('demo.note', { id: 'second' })
            ),
            pane('demo.note', { id: 'hidden', hidden: true }),
            pane('demo.note', { id: 'right-lower' })
          )
        ),
    },
    protected: {
      title: 'Protected',
      build: () =>
        tabs(
          pane('demo.note', { id: 'protected', closeable: false }),
          pane('demo.note')
        ),
    },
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

  it('restores older saves without derived or ephemeral fields', () => {
    const store = createWorkspaceStore({
      extensions: [demo],
      state: {
        content: {
          type: 'tabs',
          id: 'tabs',
          children: [
            { type: 'pane', id: 'saved', kind: 'demo.note' },
            {
              type: 'pane',
              id: 'missing',
              kind: 'uninstalled.note',
              context: { text: 'keep' },
            },
          ],
        },
        focus: 'missing',
        selection: { missing: ['item'] },
      },
    });
    expect(store.getState()).toMatchObject({
      frame: { type: 'content' },
      overlay: [],
      transient: {},
      recent: ['missing', 'saved'],
      active: 'missing',
      keyOrder: 'up',
      selection: { missing: ['item'] },
    });
    expect(panesIn(store.getState().content)).toMatchObject([
      { id: 'saved', context: {} },
      { id: 'missing', kind: 'uninstalled.note', context: { text: 'keep' } },
    ]);
  });

  it('uses the configured defaults when a saved tree cannot load', () => {
    const store = createWorkspaceStore({
      extensions: [demo],
      frame: 'demo.bars',
      layout: 'demo.two',
      state: { content: { type: 'old-layout', id: 'old' } },
    });
    expect(ids(store)).toEqual(['note', 'note-2']);
    expect(store.getState().frameName).toBe('demo.bars');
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

  it('refuses to close a non-closeable tab without affecting undo', () => {
    const store = createWorkspaceStore({
      extensions: [demo],
      layout: 'demo.protected',
    });
    expect(() => store.run('workspace.close', { id: 'protected' })).toThrow(
      /cannot be closed/
    );
    expect(ids(store)).toEqual(['protected', 'note']);
    expect(store.canUndo()).toBe(false);
  });

  it('replaces only the unpinned preview, in the same tab position', () => {
    const store = make();
    store.run('workspace.focus', { id: 'note' });
    runLine(store, 'open demo.note --preview');
    expect(
      tabsOf(store.getState(), 'note')?.children.map((pane) => pane.id)
    ).toEqual(['note', 'note-3']);
    runLine(store, 'open demo.note --preview');
    expect(
      tabsOf(store.getState(), 'note')?.children.map((pane) => pane.id)
    ).toEqual(['note', 'note-4']);
    expect(findPane(store.getState(), 'note-3')).toBeUndefined();
    runLine(store, 'pin note-4; open demo.note --preview');
    expect(findPane(store.getState(), 'note-4')?.preview).toBeUndefined();
    expect(findPane(store.getState(), 'note-3')?.preview).toBe(true);
  });

  it('pins an edited preview and keeps its context when opening another', () => {
    const store = createWorkspaceStore({ extensions: [demo] });
    runLine(store, 'open demo.note --preview; open demo.note --preview');
    expect(ids(store)).toEqual(['note-2']);
    expect(tabsOf(store.getState(), 'note-2')?.children).toHaveLength(1);
    store.update((state) =>
      updatePane(state, 'note-2', (pane) => ({
        ...pane,
        context: { text: 'edited' },
      }))
    );
    runLine(store, 'open demo.note --preview');
    expect(ids(store)).toEqual(['note-2', 'note']);
    expect(findPane(store.getState(), 'note-2')).toMatchObject({
      context: { text: 'edited' },
    });
    expect(findPane(store.getState(), 'note-2')?.preview).toBeUndefined();
  });

  it('pins a preview when closing the last regular tab collapses its group', () => {
    const store = createWorkspaceStore({
      extensions: [demo],
      layout: 'demo.one',
    });
    runLine(store, 'open demo.note --preview; close settings');
    expect(store.getState().content).toMatchObject({
      type: 'pane',
      id: 'note',
    });
    expect(findPane(store.getState(), 'note')?.preview).toBeUndefined();
    runLine(store, 'open demo.note --preview');
    expect(ids(store)).toEqual(['note', 'note-2']);
  });

  it('focuses visible neighbors in nested splits and preserves their shown tab', () => {
    const store = createWorkspaceStore({
      extensions: [demo],
      layout: 'demo.navigation',
    });
    store.run('workspace.focus', { id: 'second' });
    store.run('workspace.focus', { id: 'upper' });
    expect(dispatchKey(store, 'mod+alt+arrowright').defaultPrevented).toBe(
      true
    );
    expect(store.getState().focus).toBe('second');
    dispatchKey(store, 'mod+alt+arrowdown');
    expect(store.getState().focus).toBe('right-lower');
    dispatchKey(store, 'mod+alt+arrowleft');
    expect(store.getState().focus).toBe('lower');
    dispatchKey(store, 'mod+alt+arrowup');
    expect(store.getState().focus).toBe('upper');
    expect(dispatchKey(store, 'mod+alt+arrowup').defaultPrevented).toBe(false);
    expect(store.canUndo()).toBe(false);
  });

  it('moves a pane into tabs and back out while preserving its process', () => {
    const store = make();
    store.run('workspace.select', { id: 'note-2', items: ['item'] });
    runLine(store, 'move note-2 note');
    expect(store.getState().content).toMatchObject({
      type: 'tabs',
      children: [{ id: 'note' }, { id: 'note-2' }],
    });
    expect(store.getState().focus).toBe('note-2');
    runLine(store, 'move note-2 -d column');
    expect(store.getState().content).toMatchObject({
      type: 'split',
      direction: 'column',
      children: [
        { type: 'pane', id: 'note' },
        { type: 'pane', id: 'note-2' },
      ],
    });
    expect(store.getState().selection).toEqual({ 'note-2': ['item'] });
    store.undo();
    expect(tabsOf(store.getState(), 'note-2')).toBeDefined();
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
