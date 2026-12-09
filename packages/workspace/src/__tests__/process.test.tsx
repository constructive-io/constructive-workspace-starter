import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  API_VERSION,
  createWorkspaceStore,
  defineExtension,
  definePane,
  followed,
  followersOf,
  openPane,
  pane,
  panesIn,
  processes,
  row,
  selectionOf,
  shownTab,
  tabs,
  tabsOf,
  type PaneProps,
  type TabsNode,
  type TabsProps,
} from '../index.ts';
import { useFollowed, Workspace } from '../react/index.ts';

const Note = ({ pane: { id } }: PaneProps) => <p>note {id}</p>;
const Detail = ({ pane: { id } }: PaneProps) => {
  const { leader, selection } = useFollowed(id);
  return (
    <p>
      shows {leader?.id} [{selection.join(',')}]
    </p>
  );
};

const demo = defineExtension({
  id: 'demo',
  apiVersion: API_VERSION,
  panes: {
    note: definePane({ title: 'Note', Visual: Note }),
    detail: definePane({ title: 'Detail', Visual: Detail, targetable: false }),
  },
  layouts: {
    two: {
      title: 'Two',
      build: () => row(pane('demo.note'), pane('demo.note')),
    },
    followed: {
      title: 'Followed',
      build: () =>
        row(
          pane('demo.note', { id: 'a' }),
          pane('demo.note', { id: 'b' }),
          pane('demo.detail', { id: 'd', follow: 'active' })
        ),
    },
    tabbed: {
      title: 'Tabbed',
      build: () =>
        tabs(
          pane('demo.note', { id: 'a' }),
          pane('demo.note', { id: 'b' }),
          pane('demo.note', { id: 'c' })
        ),
    },
  },
  tabBar: ({ tabs: group, shown, children }: TabsProps) => (
    <div>
      <nav>
        {group.children.map((tab) => (tab === shown ? `[${tab.id}]` : tab.id))}
      </nav>
      {children}
    </div>
  ),
});

const make = (layout: string) =>
  createWorkspaceStore({ extensions: [demo], layout: `demo.${layout}` });
type Store = ReturnType<typeof make>;
const focus = (store: Store, id: string) =>
  store.run('workspace.focus', { id });
const pointers = (store: Store) => {
  const { recent, active, target } = store.getState();
  return { recent, active, target };
};
const paneOf = (store: Store, id: string) =>
  panesIn(store.getState().content).find((found) => found.id === id)!;

describe('recent, active and target', () => {
  it('are derived from the content and the focus', () => {
    const store = make('two');
    expect(pointers(store)).toEqual({
      recent: ['note', 'note-2'],
      active: 'note',
      target: 'note',
    });
    focus(store, 'note-2');
    expect(pointers(store)).toEqual({
      recent: ['note-2', 'note'],
      active: 'note-2',
      target: 'note-2',
    });
  });

  it('skip followers and panes that are not targetable', () => {
    const store = make('followed');
    focus(store, 'd');
    expect(pointers(store)).toEqual({
      recent: ['d', 'a', 'b'],
      active: 'a',
      target: 'a',
    });
    store.run('workspace.targetable', { id: 'a', off: true });
    expect(store.getState().target).toBe('b');
    expect(store.getState().active).toBe('a');
    store.run('workspace.targetable', { id: 'a' });
    expect(store.getState().target).toBe('a');
  });

  it('move to the pane used before when the one they name closes', () => {
    const store = make('followed');
    focus(store, 'b');
    store.run('workspace.close', { id: 'b' });
    expect(pointers(store)).toEqual({
      recent: ['a', 'd'],
      active: 'a',
      target: 'a',
    });
    expect(store.getState().focus).toBe('a');
    store.run('workspace.close', { id: 'a' });
    expect(pointers(store)).toEqual({
      recent: ['d'],
      active: null,
      target: null,
    });
  });

  it('cannot be set by a change', () => {
    const store = make('two');
    store.update((state) => ({ ...state, active: 'note-2', target: 'nope' }));
    expect(pointers(store).active).toBe('note');
    expect(pointers(store).target).toBe('note');
  });

  it('stay on a content pane while the focus is elsewhere', () => {
    const store = make('two');
    focus(store, 'note-2');
    store.update((state) => ({ ...state, focus: null }));
    expect(store.getState().active).toBe('note-2');
  });
});

describe('followers', () => {
  it('show the active pane and what is selected in it', () => {
    const store = make('followed');
    store.run('workspace.select', { id: 'a', items: ['x'] });
    store.run('workspace.select', { id: 'b', items: ['y', 'z'] });
    expect(followed(store.getState(), 'd').leader?.id).toBe('a');
    expect(selectionOf(store.getState(), 'd')).toEqual(['x']);
    focus(store, 'b');
    expect(followed(store.getState(), 'd').leader?.id).toBe('b');
    expect(selectionOf(store.getState(), 'd')).toEqual(['y', 'z']);
    expect(followersOf(store.getState(), 'b').map((p) => p.id)).toEqual(['d']);
  });

  it('keep showing the same pane when they are focused', () => {
    const store = make('followed');
    focus(store, 'b');
    focus(store, 'd');
    expect(store.getState().focus).toBe('d');
    expect(followed(store.getState(), 'd').leader?.id).toBe('b');
  });

  it('follow one pane by id whatever is active', () => {
    const store = make('followed');
    store.run('workspace.follow', { id: 'd', leader: 'a' });
    focus(store, 'b');
    expect(followed(store.getState(), 'd').leader?.id).toBe('a');
  });

  it('select in their leader, having no selection of their own', () => {
    const store = make('followed');
    store.run('workspace.select', { id: 'd', items: ['x'] });
    expect(store.getState().selection).toEqual({ a: ['x'] });
  });

  it('follow the active pane when their leader closes, and undo restores it', () => {
    const store = make('followed');
    store.run('workspace.follow', { id: 'd', leader: 'a' });
    store.run('workspace.close', { id: 'a' });
    expect(paneOf(store, 'd').follow).toBe('active');
    expect(followed(store.getState(), 'd').leader?.id).toBe('b');
    store.undo();
    expect(paneOf(store, 'd').follow).toEqual({ pane: 'a' });
    expect(followed(store.getState(), 'd').leader?.id).toBe('a');
  });

  it('are not followed: following one follows its leader', () => {
    const store = make('followed');
    store.run('workspace.follow', { id: 'd', leader: 'a' });
    store.run('workspace.follow', { id: 'b', leader: 'd' });
    expect(paneOf(store, 'b').follow).toEqual({ pane: 'a' });
    expect(() =>
      store.run('workspace.follow', { id: 'a', leader: 'b' })
    ).toThrow(/already follows/);
    expect(() =>
      store.run('workspace.follow', { id: 'a', leader: 'a' })
    ).toThrow(/itself/);
  });

  it('are repaired when a change makes a leader a follower', () => {
    const store = make('followed');
    store.run('workspace.follow', { id: 'd', leader: 'a' });
    store.run('workspace.follow', { id: 'a', leader: 'b' });
    expect(paneOf(store, 'd').follow).toEqual({ pane: 'b' });
  });

  it('get their own process back with unfollow', () => {
    const store = make('followed');
    focus(store, 'd');
    store.run('workspace.unfollow', { id: 'd' });
    expect(paneOf(store, 'd').follow).toBeUndefined();
    expect(store.getState().active).toBe('d');
    expect(followed(store.getState(), 'd').leader?.id).toBe('d');
  });

  it('can be opened as one', () => {
    const store = make('two');
    store.run('workspace.open', { kind: 'demo.detail', follow: 'active' });
    expect(pointers(store)).toEqual({
      recent: ['detail', 'note', 'note-2'],
      active: 'note',
      target: 'note',
    });
  });

  it('are listed with the processes', () => {
    const store = make('followed');
    store.run('workspace.select', { id: 'a', items: ['x'] });
    expect(processes(store.getState())).toEqual([
      {
        id: 'a',
        kind: 'demo.note',
        followers: ['d'],
        active: true,
        target: true,
        selection: ['x'],
      },
      {
        id: 'b',
        kind: 'demo.note',
        followers: [],
        active: false,
        target: false,
        selection: [],
      },
      {
        id: 'd',
        kind: 'demo.detail',
        follow: 'active',
        leader: 'a',
        followers: [],
        active: false,
        target: false,
        selection: ['x'],
      },
    ]);
    expect(store.run('workspace.ps')).toBe(
      [
        'a  demo.note  active  target  followed by d  selected: x',
        'b  demo.note',
        'd  demo.detail  follows active (a)  selected: x',
      ].join('\n')
    );
  });

  it('render through useFollowed', () => {
    const store = make('followed');
    store.run('workspace.select', { id: 'b', items: ['y'] });
    focus(store, 'b');
    expect(renderToStaticMarkup(<Workspace store={store} />)).toContain(
      'shows b [y]'
    );
  });
});

describe('selection', () => {
  it('is dropped with its pane and is not undone', () => {
    const store = make('two');
    store.run('workspace.select', { id: 'note', items: ['x'] });
    expect(store.canUndo()).toBe(false);
    store.run('workspace.close', { id: 'note' });
    expect(store.getState().selection).toEqual({});
  });
});

describe('tabs', () => {
  const group = (store: Store) => store.getState().content as TabsNode;

  it('show the tab used last, and the one before when it closes', () => {
    const store = make('tabbed');
    expect(shownTab(store.getState(), group(store)).id).toBe('a');
    focus(store, 'c');
    focus(store, 'b');
    expect(shownTab(store.getState(), group(store)).id).toBe('b');
    store.run('workspace.close', { id: 'b' });
    expect(shownTab(store.getState(), group(store)).id).toBe('c');
    expect(store.getState().focus).toBe('c');
  });

  it('become a plain pane when one tab is left', () => {
    const store = make('tabbed');
    store.run('workspace.close', { id: 'a' });
    store.run('workspace.close', { id: 'b' });
    expect(store.getState().content).toMatchObject({ type: 'pane', id: 'c' });
  });

  it('are made by opening a pane as a tab with the target', () => {
    const store = make('followed');
    focus(store, 'b');
    focus(store, 'd');
    store.run('workspace.open', { kind: 'demo.note', tab: true });
    const made = tabsOf(store.getState(), 'b')!;
    expect(made.children.map((p) => p.id)).toEqual(['b', 'note']);
    expect(shownTab(store.getState(), made).id).toBe('note');
    store.run('workspace.open', { kind: 'demo.note', tab: true });
    expect(tabsOf(store.getState(), 'b')!.children.map((p) => p.id)).toEqual([
      'b',
      'note',
      'note-2',
    ]);
  });

  it('go to the linked pane instead of the target, until it closes', () => {
    const store = make('followed');
    store.run('workspace.link', { id: 'a', to: 'b' });
    openPane(store, 'demo.note', { tab: true, from: 'a', id: 'n' });
    expect(tabsOf(store.getState(), 'n')!.children[0]!.id).toBe('b');
    store.run('workspace.close', { id: 'n' });
    store.run('workspace.close', { id: 'b' });
    expect(paneOf(store, 'a').link).toBeUndefined();
    store.undo();
    expect(paneOf(store, 'a').link).toBe('b');
  });

  it('split as a group, not inside it', () => {
    const store = make('tabbed');
    store.run('workspace.open', { kind: 'demo.note' });
    expect(store.getState().content).toMatchObject({
      type: 'split',
      children: [{ type: 'tabs' }, { type: 'pane', id: 'note' }],
    });
  });

  it('draw only the shown tab, inside the registered tab bar', () => {
    const store = make('tabbed');
    focus(store, 'b');
    const html = renderToStaticMarkup(<Workspace store={store} />);
    expect(html).toContain('<nav>a[b]c</nav>');
    expect(html).toContain('note b');
    expect(html).not.toContain('note a');
  });

  it('restore the shown tab on undo', () => {
    const store = make('tabbed');
    focus(store, 'b');
    store.run('workspace.close', { id: 'b' });
    store.undo();
    expect(shownTab(store.getState(), group(store)).id).toBe('b');
  });
});
