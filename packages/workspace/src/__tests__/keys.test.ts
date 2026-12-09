import { describe, expect, it } from 'vitest';

import {
  API_VERSION,
  column,
  content,
  createWorkspaceStore,
  defineCommand,
  defineExtension,
  definePane,
  dispatchKey,
  findPane,
  fixed,
  keyOf,
  keyPath,
  normalizeKey,
  pane,
  row,
  tabs,
  type KeyBinding,
} from '../index.ts';

const Visual = () => null;

// Every command `log.*` writes its name down; some also use the key.
function setup(
  keys: readonly KeyBinding[],
  paneKeys: readonly KeyBinding[] = []
) {
  const log: string[] = [];
  const note = (name: string) =>
    defineCommand({
      title: name,
      history: false,
      run: () => void log.push(name),
    });
  const demo = defineExtension({
    id: 'demo',
    apiVersion: API_VERSION,
    panes: {
      note: definePane({ title: 'Note', Visual, keys: paneKeys }),
      list: definePane({ title: 'List', Visual }),
      drawer: definePane({ title: 'Drawer', Visual, frame: 'none' }),
    },
    commands: {
      selection: note('selection'),
      pane: note('pane'),
      tabs: note('tabs'),
      region: note('region'),
      workspace: note('workspace'),
      other: note('other'),
      pass: defineCommand({
        title: 'Uses the key',
        history: false,
        run(_store, _args, { key }) {
          log.push('pass');
          key?.pass();
        },
      }),
      stop: defineCommand({
        title: 'Uses the key',
        history: false,
        run(_store, _args, { key }) {
          log.push('stop');
          key?.stopPropagation();
        },
      }),
      prevent: defineCommand({
        title: 'Uses the key',
        history: false,
        run(_store, _args, { key }) {
          log.push('prevent');
          key?.preventDefault();
          key?.pass();
        },
      }),
      refuse: defineCommand({
        title: 'Uses the key',
        history: false,
        run() {
          throw new Error('No.');
        },
      }),
    },
    layouts: {
      main: {
        title: 'Main',
        build: () =>
          row(
            tabs(
              pane('demo.note', { id: 'a' }),
              pane('demo.note', { id: 'b' })
            ),
            pane('demo.list', { id: 'list' })
          ),
      },
    },
    frames: {
      drawer: {
        title: 'Drawer',
        build: () =>
          column(
            content(),
            pane('demo.drawer', {
              id: 'drawer',
              size: fixed(100),
              hidden: true,
            })
          ),
      },
    },
    keys,
  });
  const store = createWorkspaceStore({
    extensions: [demo],
    frame: 'demo.drawer',
    layout: 'demo.main',
  });
  store.run('workspace.focus', { id: 'a' });
  return { store, log };
}

const everyLevel: KeyBinding[] = [
  { key: 'mod+e', command: 'demo.workspace', propagate: true },
  {
    key: 'mod+e',
    command: 'demo.region',
    when: { region: 'content' },
    propagate: true,
  },
  { key: 'mod+e', command: 'demo.tabs', when: { tabs: true }, propagate: true },
  {
    key: 'mod+e',
    command: 'demo.pane',
    when: { pane: 'demo.note' },
    propagate: true,
  },
  {
    key: 'mod+e',
    command: 'demo.selection',
    when: { selection: true },
    propagate: true,
  },
];

describe('key strings', () => {
  it('are put in one form', () => {
    expect(normalizeKey('Shift+Cmd+K', true)).toBe('mod+shift+k');
    expect(normalizeKey('ctrl+k', false)).toBe('mod+k');
    expect(normalizeKey('ctrl+`', true)).toBe('ctrl+`');
    expect(normalizeKey('Escape')).toBe('escape');
  });

  it('are read from a key press', () => {
    const press = {
      key: 'K',
      metaKey: true,
      ctrlKey: false,
      shiftKey: true,
      altKey: false,
    };
    expect(keyOf(press, true)).toBe('mod+shift+k');
  });
});

describe('the path a key takes', () => {
  it('goes from the selection out to the workspace', () => {
    const { store } = setup([]);
    expect(keyPath(store.getState()).map((stop) => stop.level)).toEqual([
      'pane',
      'tabs',
      'region',
      'workspace',
    ]);
    store.run('workspace.select', { id: 'a', items: ['x'] });
    expect(keyPath(store.getState())[0]).toMatchObject({ level: 'selection' });
    store.run('workspace.focus', { id: 'list' });
    expect(keyPath(store.getState()).map((stop) => stop.level)).toEqual([
      'pane',
      'region',
      'workspace',
    ]);
  });

  it('runs the innermost binding first and stops there', () => {
    const { store, log } = setup(
      everyLevel.map(({ propagate: _, ...key }) => key)
    );
    store.run('workspace.select', { id: 'a', items: ['x'] });
    const result = dispatchKey(store, 'mod+e');
    expect(log).toEqual(['selection']);
    expect(result).toMatchObject({ handled: true, defaultPrevented: true });
  });

  it('goes on through every level with propagate', () => {
    const { store, log } = setup(everyLevel);
    store.run('workspace.select', { id: 'a', items: ['x'] });
    dispatchKey(store, 'mod+e');
    expect(log).toEqual(['selection', 'pane', 'tabs', 'region', 'workspace']);
  });

  it('goes the other way when the order is down', () => {
    const { store, log } = setup(everyLevel);
    dispatchKey(store, 'mod+e', { order: 'down' });
    expect(log).toEqual(['workspace', 'region', 'tabs', 'pane']);
    log.length = 0;
    store.run('workspace.keys', { order: 'down' });
    expect(store.getState().keyOrder).toBe('down');
    dispatchKey(store, 'mod+e');
    expect(log[0]).toBe('workspace');
  });

  it('skips bindings whose place is not on the path', () => {
    const { store, log } = setup([
      { key: 'mod+e', command: 'demo.workspace' },
      { key: 'mod+e', command: 'demo.pane', when: { pane: 'demo.note' } },
      { key: 'mod+e', command: 'demo.other', when: { id: 'b' } },
      { key: 'mod+e', command: 'demo.region', when: { region: 'frame' } },
    ]);
    store.run('workspace.focus', { id: 'list' });
    dispatchKey(store, 'mod+e');
    expect(log).toEqual(['workspace']);
    store.run('workspace.focus', { id: 'b' });
    dispatchKey(store, 'mod+e');
    expect(log).toEqual(['workspace', 'other']);
  });

  it("registers a pane kind's own keys at the pane level", () => {
    const { store, log } = setup(
      [{ key: 'mod+e', command: 'demo.workspace' }],
      [{ key: 'mod+e', command: 'demo.pane' }]
    );
    dispatchKey(store, 'mod+e');
    store.run('workspace.focus', { id: 'list' });
    dispatchKey(store, 'mod+e');
    expect(log).toEqual(['pane', 'workspace']);
  });
});

describe('what a command does with a key', () => {
  it('passes it on', () => {
    const { store, log } = setup([
      { key: 'mod+e', command: 'demo.workspace' },
      { key: 'mod+e', command: 'demo.pass', when: { pane: 'demo.note' } },
    ]);
    const result = dispatchKey(store, 'mod+e');
    expect(log).toEqual(['pass', 'workspace']);
    expect(result.ran.map((run) => run.passed)).toEqual([true, false]);
  });

  it('leaves the default alone when every binding passes', () => {
    const { store } = setup([{ key: 'mod+e', command: 'demo.pass' }]);
    expect(dispatchKey(store, 'mod+e')).toMatchObject({
      handled: false,
      defaultPrevented: false,
    });
    expect(dispatchKey(store, 'mod+u')).toMatchObject({
      handled: false,
      ran: [],
    });
  });

  it('stops it, even with propagate', () => {
    const { store, log } = setup([
      { key: 'mod+e', command: 'demo.workspace' },
      {
        key: 'mod+e',
        command: 'demo.stop',
        when: { tabs: true },
        propagate: true,
      },
    ]);
    dispatchKey(store, 'mod+e');
    expect(log).toEqual(['stop']);
  });

  it('prevents the default by itself, and a binding can leave it', () => {
    const { store } = setup([
      { key: 'mod+e', command: 'demo.prevent' },
      { key: 'mod+u', command: 'demo.workspace', preventDefault: false },
    ]);
    expect(dispatchKey(store, 'mod+e')).toMatchObject({
      handled: false,
      defaultPrevented: true,
    });
    expect(dispatchKey(store, 'mod+u')).toMatchObject({
      handled: true,
      defaultPrevented: false,
    });
  });

  it('counts a command that refuses as having had the key', () => {
    const { store, log } = setup([
      { key: 'mod+e', command: 'demo.workspace' },
      { key: 'mod+e', command: 'demo.refuse', when: { pane: 'demo.note' } },
    ]);
    const result = dispatchKey(store, 'mod+e');
    expect(log).toEqual([]);
    expect(result.ran[0]?.error?.message).toBe('No.');
  });

  it('leaves a bare key to the field being typed in', () => {
    const { store, log } = setup([
      { key: 'e', command: 'demo.workspace' },
      { key: 'escape', command: 'demo.other' },
    ]);
    dispatchKey(store, 'e', { typing: true });
    dispatchKey(store, 'escape', { typing: true });
    dispatchKey(store, 'e');
    expect(log).toEqual(['other', 'workspace']);
  });
});

describe('a drawer', () => {
  it('is shown and focused, then hidden with the focus given back', () => {
    const { store } = setup([
      { key: 'ctrl+`', command: 'workspace.toggle', args: { id: 'drawer' } },
    ]);
    const drawer = () => findPane(store.getState(), 'drawer');
    expect(drawer()?.hidden).toBe(true);
    dispatchKey(store, 'ctrl+`');
    expect(drawer()?.hidden).toBeUndefined();
    expect(store.getState().focus).toBe('drawer');
    expect(keyPath(store.getState())[0]).toMatchObject({ region: 'frame' });
    dispatchKey(store, 'ctrl+`');
    expect(drawer()?.hidden).toBe(true);
    expect(store.getState().focus).toBe('a');
    store.run('workspace.toggle', { id: 'drawer', show: false });
    expect(drawer()?.hidden).toBe(true);
    expect(() => store.run('workspace.toggle', { id: 'nope' })).toThrow(
      'There is nothing with the id "nope".'
    );
  });

  it('gets no keys while hidden, and the active pane gets them unfocused', () => {
    const { store, log } = setup(
      [{ key: 'mod+e', command: 'demo.region', when: { region: 'frame' } }],
      [{ key: 'mod+e', command: 'demo.pane' }]
    );
    store.run('workspace.focus', { id: 'drawer' });
    dispatchKey(store, 'mod+e');
    expect(log).toEqual([]);
    store.update((state) => ({ ...state, focus: null, active: 'a' }));
    dispatchKey(store, 'mod+e');
    expect(log).toEqual(['pane']);
  });

  it('does not hide the content or one tab of a group', () => {
    const { store } = setup([]);
    expect(() =>
      store.run('workspace.toggle', { id: store.getState().frame.id })
    ).toThrow('The content is not hidden; hide what is beside it.');
    expect(() => store.run('workspace.toggle', { id: 'b' })).toThrow(
      '"b" is a tab; hide its group of tabs or close it.'
    );
  });
});
