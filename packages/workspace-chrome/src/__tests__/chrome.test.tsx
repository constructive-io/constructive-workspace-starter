import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  API_VERSION,
  createWorkspaceStore,
  defineExtension,
  definePane,
  pane,
  panesIn,
} from '@constructive-workspace/core';
import { Workspace } from '@constructive-workspace/core/react';

import chrome, { attempt, submit } from '../index.tsx';

const demo = defineExtension({
  id: 'demo',
  apiVersion: API_VERSION,
  panes: { note: definePane({ title: 'Note', Visual: () => <i>note</i> }) },
  layouts: { one: { title: 'One', build: () => pane('demo.note') } },
});
const make = (frame = 'chrome.default') =>
  createWorkspaceStore({
    extensions: [chrome, demo],
    frame,
    layout: 'demo.one',
  });

describe('the chrome extension', () => {
  it('is all the chrome there is: the bare frame draws only the pane', () => {
    const withChrome = renderToStaticMarkup(<Workspace store={make()} />);
    expect(withChrome).toContain('cw-topbar');
    expect(withChrome).toContain('cw-commandline');
    expect(withChrome).toContain('cw-pane-header');
    const bare = renderToStaticMarkup(
      <Workspace store={make('chrome.bare')} />
    );
    expect(bare).not.toContain('cw-bar');
    expect(bare).toContain('<i>note</i>');
  });

  it('offers panes to open, but not its own', () => {
    const out = renderToStaticMarkup(<Workspace store={make()} />);
    expect(out).toContain('Open Note');
    expect(out).not.toContain('Open Top bar');
  });

  it('switches frames without touching the content', () => {
    const store = make();
    const content = store.getState().content;
    store.run('workspace.frame', { name: 'chrome.bare' });
    expect(panesIn(store.getState().frame)).toEqual([]);
    expect(store.getState().content).toBe(content);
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
