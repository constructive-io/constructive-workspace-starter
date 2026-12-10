import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  API_VERSION,
  createWorkspaceStore,
  defineExtension,
  definePane,
  dispatchKey,
  pane,
  panesIn,
  tabs,
} from '@constructive-workspace/core';
import { Workspace } from '@constructive-workspace/core/react';

import chrome, { attempt, submit } from '../index.tsx';

const demo = defineExtension({
  id: 'demo',
  apiVersion: API_VERSION,
  panes: {
    note: definePane({ title: 'Note', Visual: () => <i>note</i> }),
    detail: definePane({
      title: 'Detail',
      targetable: false,
      Visual: () => <i>detail</i>,
    }),
  },
  layouts: {
    one: { title: 'One', build: () => pane('demo.note') },
    two: {
      title: 'Two',
      build: () =>
        tabs(
          pane('demo.note', {
            id: 'first-note',
            title: 'First note',
            closeable: false,
          }),
          pane('demo.note', { id: 'second-note', title: 'Second note' })
        ),
    },
  },
});
const make = (frame = 'chrome.default', layout = 'demo.one') =>
  createWorkspaceStore({
    extensions: [chrome, demo],
    frame,
    layout,
  });

describe('the chrome extension', () => {
  it('is all the chrome there is: the bare frame draws only the pane', () => {
    const withChrome = renderToStaticMarkup(<Workspace store={make()} />);
    expect(withChrome).toContain('aria-label="Workspace toolbar"');
    expect(withChrome).toContain('aria-label="Command line"');
    expect(withChrome).toContain('aria-label="Close Note"');
    const bare = renderToStaticMarkup(
      <Workspace store={make('chrome.bare')} />
    );
    expect(bare).not.toContain('aria-label="Workspace toolbar"');
    expect(bare).not.toContain('aria-label="Command line"');
    expect(bare).toContain('<i>note</i>');
  });

  it('offers panes to open, but not its own', () => {
    const out = renderToStaticMarkup(<Workspace store={make()} />);
    expect(out).toContain('Open Note');
    expect(out).not.toContain('Open Top bar');
    expect(out).not.toContain('Open Sidebar');
  });

  it('toggles the sidebar without changing the layout or losing access to registered panes', async () => {
    const store = make();
    const content = store.getState().content;
    const render = () => renderToStaticMarkup(<Workspace store={store} />);
    const sidebar = () =>
      render().match(
        /<aside[^>]*aria-label="Workspace sidebar".*?<\/aside>/
      )?.[0];

    expect(sidebar()).toContain('width:300px');
    expect(sidebar()).toContain('aria-expanded="true"');
    expect(sidebar()).toContain('>Note</span>');

    dispatchKey(store, 'mod+\\');
    expect(store.getState().content).toBe(content);
    expect(sidebar()).toContain('width:56px');
    expect(sidebar()).toContain('aria-label="Expand sidebar"');
    expect(sidebar()).toContain('aria-label="Open Note"');
    expect(sidebar()).not.toContain('>Note</span>');

    expect(await submit(store, 'layout demo.two')).toBe(true);
    expect(sidebar()).toContain('aria-expanded="false"');
    store.run('chrome.toggleSidebar');
    expect(sidebar()).toContain('aria-expanded="true"');

    store.run('workspace.frame', { name: 'chrome.bare' });
    expect(sidebar()).toBeUndefined();
  });

  it('explains when the sidebar is unavailable without consuming the shortcut', async () => {
    const store = make('chrome.bare');
    expect(dispatchKey(store, 'mod+\\')).toMatchObject({
      handled: false,
      defaultPrevented: false,
    });

    expect(await submit(store, 'chrome.toggleSidebar')).toBe(false);
    expect(store.getState().transient.chrome?.error).toBe(
      'This frame has no visible sidebar.'
    );
  });

  it('marks the focused pane kind as current, or the target when chrome has focus', () => {
    const store = make();
    const render = () => renderToStaticMarkup(<Workspace store={store} />);
    const indicators = () =>
      render().match(/data-slot="sidebar-active-indicator"/g);
    const current = () =>
      Array.from(
        render().matchAll(
          /<button(?=[^>]*aria-current="true")[^>]*aria-label="Open ([^"]+)"/g
        ),
        (match) => match[1]
      );

    expect(current()).toEqual(['Note']);
    expect(indicators()).toHaveLength(1);
    store.run('workspace.open', { kind: 'demo.detail' });
    expect(current()).toEqual(['Detail']);
    store.run('chrome.toggleSidebar');
    expect(current()).toEqual(['Detail']);
    expect(indicators()).toHaveLength(1);
    store.run('workspace.focus', { id: 'commandline' });
    expect(current()).toEqual(['Note']);
  });

  it.each([
    ['missing', undefined],
    [
      'partial',
      {
        type: 'split',
        direction: 'column',
        id: 'old-frame',
        children: [{ type: 'pane', id: 'topbar', kind: 'chrome.topbar' }],
      },
    ],
  ])('restores the configured chrome for a %s saved frame', (_label, frame) => {
    const store = createWorkspaceStore({
      extensions: [chrome, demo],
      frame: 'chrome.default',
      layout: 'demo.two',
      state: {
        frame,
        frameName: 'chrome.bare',
        content: {
          type: 'pane',
          id: 'topbar',
          kind: 'demo.note',
          title: 'Saved note',
        },
        focus: 'topbar',
      },
    });
    const out = renderToStaticMarkup(<Workspace store={store} />);
    expect(out).toContain('aria-label="Workspace toolbar"');
    expect(out).toContain('aria-label="Command line"');
    expect(out).toContain('Saved note');
    expect(store.getState()).toMatchObject({
      frameName: 'chrome.default',
      focus: 'topbar',
    });
    expect(
      panesIn(store.getState().frame).map((pane) => pane.id)
    ).not.toContain('topbar');
  });

  it('keeps a complete saved frame instead of the configured chrome', () => {
    const store = createWorkspaceStore({
      extensions: [chrome, demo],
      frame: 'chrome.default',
      state: make('chrome.bare').getState(),
    });
    expect(store.getState().frameName).toBe('chrome.bare');
    expect(renderToStaticMarkup(<Workspace store={store} />)).not.toContain(
      'aria-label="Workspace toolbar"'
    );
  });

  it('switches frames without touching the content', () => {
    const store = make();
    const content = store.getState().content;
    store.run('workspace.frame', { name: 'chrome.bare' });
    expect(panesIn(store.getState().frame)).toEqual([]);
    expect(store.getState().content).toBe(content);
  });

  it('shows the workspace-selected pane in the selected tab', () => {
    const store = make('chrome.default', 'demo.two');
    store.run('workspace.focus', { id: 'second-note' });
    const out = renderToStaticMarkup(<Workspace store={store} />);
    expect(out).toMatch(
      /<button(?=[^>]*role="tab")(?=[^>]*aria-selected="false")(?=[^>]*aria-label="First note")[^>]*>/
    );
    expect(out).toMatch(
      /<button(?=[^>]*role="tab")(?=[^>]*aria-selected="true")(?=[^>]*aria-label="Second note")[^>]*>/
    );
    expect(out).toContain('role="tabpanel"');
    expect(out.match(/<i>note<\/i>/g)).toHaveLength(1);
    expect(out).not.toMatch(/>[^<]*(first-note|second-note)[^<]*</);
  });

  it('uses the pane display title for the tab tooltip', () => {
    const store = make('chrome.default', 'demo.two');
    store.run('workspace.open', { kind: 'demo.note', preview: true });
    const out = renderToStaticMarkup(<Workspace store={store} />);
    expect(out).toMatch(/<button(?=[^>]*role="tab")[^>]* title="First note"/);
    expect(out).toMatch(/<button(?=[^>]*role="tab")[^>]* title="Note"/);
  });

  it('does not show a close button for a non-closeable tab', () => {
    const store = make('chrome.default', 'demo.two');
    expect(renderToStaticMarkup(<Workspace store={store} />)).not.toContain(
      'Close First note'
    );
    store.run('workspace.focus', { id: 'second-note' });
    expect(renderToStaticMarkup(<Workspace store={store} />)).toContain(
      'Close Second note'
    );
  });

  it('renders preview tab titles in italics until pinned', () => {
    const store = make('chrome.default', 'demo.two');
    store.run('workspace.open', { kind: 'demo.note', preview: true });
    expect(renderToStaticMarkup(<Workspace store={store} />)).toContain(
      '<span class="italic">Note</span>'
    );
    store.run('workspace.pin');
    expect(renderToStaticMarkup(<Workspace store={store} />)).not.toContain(
      '<span class="italic">Note</span>'
    );
  });
});

describe('the command line', () => {
  it('runs a line of commands by short name, with bare words or flags', async () => {
    const store = make();
    expect(
      await submit(store, 'open demo.note; workspace.open demo.note -d column')
    ).toBe(true);
    expect(panesIn(store.getState().content).map((p) => p.id)).toEqual([
      'note',
      'note-2',
      'note-3',
    ]);
  });

  it('keeps what went wrong for the command line to show', async () => {
    const store = make();
    expect(await submit(store, 'open a b c d')).toBe(false);
    expect(store.getState().transient.chrome).toEqual({
      error: '"d" is one word too many.',
    });
    expect(await submit(store, 'nope')).toBe(false);
    expect(store.getState().transient.chrome).toEqual({
      error: 'There is no command "nope".',
    });
    expect(await submit(store, 'close')).toBe(true);
    expect(store.getState().transient.chrome).toEqual({});
  });

  it('keeps what a command said, also when a later one fails', async () => {
    const store = make();
    expect(await submit(store, 'help close')).toBe(true);
    expect(store.getState().transient.chrome?.output).toContain(
      'workspace.close [id]'
    );
    expect(await submit(store, 'help close; focus nowhere')).toBe(false);
    expect(store.getState().transient.chrome).toMatchObject({
      error: 'There is no pane "nowhere".',
      output: expect.stringContaining('workspace.close [id]'),
    });
    expect(attempt(store, () => store.run('workspace.undo'))).toBe(true);
  });
});
