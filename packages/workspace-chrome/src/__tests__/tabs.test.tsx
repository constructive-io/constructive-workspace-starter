// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import {
  API_VERSION,
  createWorkspaceStore,
  defineExtension,
  definePane,
  pane,
  row,
  tabs,
} from '@constructive-workspace/core';
import { Workspace } from '@constructive-workspace/core/react';

import chrome from '../index.tsx';

it('returns workspace focus to the selected tab after another split was focused', async () => {
  const demo = defineExtension({
    id: 'demo',
    apiVersion: API_VERSION,
    panes: { note: definePane({ title: 'Note', Visual: () => null }) },
    layouts: {
      split: {
        title: 'Split',
        build: () =>
          row(
            tabs(
              pane('demo.note', { id: 'first', title: 'First note' }),
              pane('demo.note', { id: 'second', title: 'Second note' })
            ),
            pane('demo.note', { id: 'other', title: 'Other note' })
          ),
      },
    },
  });
  const store = createWorkspaceStore({
    extensions: [chrome, demo],
    frame: 'chrome.bare',
    layout: 'demo.split',
  });
  store.run('workspace.focus', { id: 'second' });
  store.run('workspace.focus', { id: 'other' });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(() => root.render(<Workspace store={store} />));
    const selected = host.querySelector<HTMLButtonElement>(
      '[role="tab"][aria-selected="true"]'
    )!;
    expect(selected.getAttribute('aria-label')).toBe('Second note');
    expect(store.getState().focus).toBe('other');
    await act(() => selected.click());
    expect(store.getState().focus).toBe('second');
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
