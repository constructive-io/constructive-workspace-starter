// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import {
  API_VERSION,
  column,
  createWorkspaceStore,
  defineExtension,
  definePane,
  fixed,
  pane,
  row,
  tabs,
} from '../index.ts';
import { Workspace } from '../react/index.ts';

it('focuses the rendered neighbor when fixed heights change which panes overlap', async () => {
  const demo = defineExtension({
    id: 'demo',
    apiVersion: API_VERSION,
    panes: { note: definePane({ title: 'Note', Visual: () => null }) },
    layouts: {
      example: {
        title: 'Example',
        build: () =>
          row(
            column(
              pane('demo.note', { id: 'left-top', size: fixed(100) }),
              pane('demo.note', { id: 'origin' })
            ),
            column(
              pane('demo.note', { id: 'right-top', size: fixed(430) }),
              tabs(
                pane('demo.note', { id: 'right-bottom-a' }),
                pane('demo.note', { id: 'right-bottom-b' })
              )
            )
          ),
      },
    },
  });
  const store = createWorkspaceStore({
    extensions: [demo],
    layout: 'demo.example',
  });
  store.run('workspace.focus', { id: 'right-bottom-b' });
  store.run('workspace.focus', { id: 'origin' });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(() => root.render(<Workspace store={store} />));
    const bounds = [
      ['[data-workspace-node="left-top"]', new DOMRect(0, 0, 300, 100)],
      ['[data-workspace-node="origin"]', new DOMRect(0, 100, 300, 400)],
      ['[data-workspace-node="right-top"]', new DOMRect(300, 0, 300, 430)],
      ['[data-workspace-tabs]', new DOMRect(300, 430, 300, 70)],
    ] as const;
    for (const [selector, rect] of bounds)
      vi.spyOn(
        host.querySelector(selector)!,
        'getBoundingClientRect'
      ).mockReturnValue(rect);
    await act(() =>
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowRight',
          ctrlKey: true,
          altKey: true,
        })
      )
    );
    expect(store.getState().focus).toBe('right-top');
    await act(() =>
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'ArrowDown',
          ctrlKey: true,
          altKey: true,
        })
      )
    );
    expect(store.getState().focus).toBe('right-bottom-b');
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
