// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import {
  API_VERSION,
  column,
  content,
  createWorkspaceStore,
  defineExtension,
  definePane,
  fixed,
  pane,
} from '@constructive-workspace/core';
import { Workspace } from '@constructive-workspace/core/react';

import chrome from '../index.tsx';

it('keeps a closing drawer out of the tab order and preserves its local state on reopen', async () => {
  const demo = defineExtension({
    id: 'demo',
    apiVersion: API_VERSION,
    panes: {
      note: definePane({
        title: 'Note',
        Visual: function Note() {
          const [count, setCount] = useState(0);
          return <button onClick={() => setCount(count + 1)}>{count}</button>;
        },
      }),
    },
    frames: {
      drawer: {
        title: 'Drawer',
        build: () =>
          column(
            content(),
            pane('demo.note', {
              id: 'drawer',
              frame: 'drawer',
              size: fixed(220),
              hidden: true,
              locked: true,
            })
          ),
      },
    },
  });
  const store = createWorkspaceStore({
    extensions: [chrome, demo],
    frame: 'demo.drawer',
  });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(() => root.render(<Workspace store={store} />));
    const drawer = host.querySelector('[data-workspace-node="drawer"]')!;
    const button = drawer.querySelector('button')!;
    expect(button.closest('[inert]')).toBe(drawer);

    await act(() => store.run('workspace.toggle', { id: 'drawer' }));
    expect(button.closest('[inert]')).toBeNull();
    await act(() => button.click());

    await act(() => store.run('workspace.toggle', { id: 'drawer' }));
    expect(button.closest('[inert]')).toBe(drawer);

    await act(() => store.run('workspace.toggle', { id: 'drawer' }));
    expect(drawer.querySelector('button')?.textContent).toBe('1');
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it('animates a new pane inside a split mounted after startup', async () => {
  const demo = defineExtension({
    id: 'demo',
    apiVersion: API_VERSION,
    panes: { note: definePane({ title: 'Note', Visual: () => null }) },
    layouts: {
      one: { title: 'One', build: () => pane('demo.note', { id: 'existing' }) },
    },
  });
  const store = createWorkspaceStore({
    extensions: [chrome, demo],
    frame: 'chrome.bare',
    layout: 'demo.one',
  });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(() => root.render(<Workspace store={store} />));
    expect(
      host.querySelector<HTMLElement>('[data-workspace-node="existing"]')?.style
        .opacity
    ).toBe('1');

    act(() => store.run('workspace.open', { kind: 'demo.note' }));
    expect(
      host.querySelector<HTMLElement>('[data-workspace-node="note"]')?.style
        .opacity
    ).toBe('0');
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
