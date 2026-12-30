// @vitest-environment jsdom
import { Button } from '@constructive-io/ui/button';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import {
  API_VERSION,
  defineExtension,
  definePane,
  pane,
} from '@constructive-workspace/core';

import {
  WorkspaceDrawerProvider,
  useWorkspaceDrawers,
  type DrawerInjectedProps,
} from '../drawers.tsx';
import chrome from '../index.tsx';
import { createSheetsWorkspaceStore, SheetsWorkspace } from '../sheets.tsx';

function Detail({ name }: { name: string }) {
  const drawers = useWorkspaceDrawers();
  return (
    <Button
      onClick={() =>
        drawers.replaceTop({
          id: 'second',
          title: 'Second file',
          Component: Detail,
          props: { name: 'second' },
        })
      }
    >
      Replace {name}
    </Button>
  );
}

function Bucket({ card }: DrawerInjectedProps) {
  return (
    <Button
      onClick={() =>
        card.push({
          id: 'first',
          title: 'First file',
          Component: Detail,
          props: { name: 'first' },
        })
      }
    >
      Inspect file
    </Button>
  );
}

function Launch() {
  const drawers = useWorkspaceDrawers();
  return (
    <Button
      onClick={() =>
        drawers.push({ id: 'bucket', title: 'Bucket', Component: Bucket })
      }
    >
      Browse
    </Button>
  );
}

it('keeps a sheet as the main pane while the file browser opens stacked peek drawers', async () => {
  const demo = defineExtension({
    id: 'demo',
    apiVersion: API_VERSION,
    panes: {
      sheet: definePane({
        title: 'Sheet',
        Visual: () => <button type="button">Grid</button>,
      }),
      files: definePane({ title: 'Files', Visual: Launch }),
    },
  });
  const store = createSheetsWorkspaceStore({
    extensions: [chrome, demo],
    sheet: pane('demo.sheet', { id: 'sheet' }),
    files: pane('demo.files', { id: 'files' }),
  });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const button = (label: string) =>
    [...host.querySelectorAll('button')].find(
      (node) => node.textContent === label
    )!;
  const click = async (label: string) => act(() => button(label).click());
  const mouseDown = async (label: string) =>
    act(() => {
      button(label).dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true })
      );
    });

  try {
    await act(() => root.render(<SheetsWorkspace store={store} />));
    expect(host.textContent).toContain('Grid');
    expect(host.querySelector('h2')).toBeNull();
    expect(
      host.querySelector('aside[aria-label="Workspace sidebar"]')
    ).toBeNull();
    expect(host.querySelector('[aria-label="Workspace toolbar"]')).toBeNull();
    expect(host.querySelector('[aria-label="Command line"]')).toBeNull();
    expect(store.getState().active).toBe('sheet');
    expect(store.getState().target).toBe('sheet');
    expect(() => store.run('workspace.close', { id: 'files' })).toThrow(
      '"files" cannot be closed.'
    );

    await mouseDown('Browse');
    expect(store.getState().focus).toBe('files');
    await mouseDown('Grid');
    expect(store.getState().focus).toBe('sheet');

    await click('Browse');
    await click('Inspect file');
    expect(
      host.querySelector('[role="dialog"]')?.getAttribute('aria-label')
    ).toBe('First file');
    expect(
      host.querySelector('[data-is-top="false"]')?.getAttribute('aria-label')
    ).toBe('Bucket');
    expect(host.textContent).toContain('Grid');
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it('replaces only the front drawer, loops its tab stops, and restores focus on dismiss', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const button = (name: string) =>
    [...host.querySelectorAll('button')].find(
      (node) => (node.getAttribute('aria-label') || node.textContent) === name
    )!;
  const dialog = () => host.querySelector('[role="dialog"]');
  const tab = (shiftKey = false) =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey,
        bubbles: true,
        cancelable: true,
      })
    );
  const escape = () =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      })
    );

  try {
    await act(() =>
      root.render(
        <WorkspaceDrawerProvider>
          <Launch />
        </WorkspaceDrawerProvider>
      )
    );
    const opener = button('Browse');
    await act(() => {
      opener.focus();
      opener.click();
    });
    expect(dialog()?.getAttribute('aria-label')).toBe('Bucket');
    expect(opener.closest('[inert]')).not.toBeNull();

    await act(() => button('Inspect file').click());
    expect(dialog()).toBe(document.activeElement);
    expect(dialog()?.getAttribute('aria-label')).toBe('First file');
    expect(button('Inspect file').closest('[inert]')).toBeNull();

    const close = dialog()!.querySelector<HTMLButtonElement>(
      'button[aria-label="Close"]'
    )!;
    const replace = button('Replace first');
    const inspect = button('Inspect file');
    const besideClose = inspect
      .closest('[data-slot="stack-card"]')!
      .querySelector<HTMLButtonElement>('button[aria-label="Close"]')!;
    for (const control of [besideClose, inspect, close, replace]) {
      // jsdom does not lay out the visible buttons.
      vi.spyOn(control, 'getClientRects').mockReturnValue([
        new DOMRect(0, 0, 32, 32),
      ] as unknown as DOMRectList);
    }
    // Both cards fit, so neither is modal and Tab loops across the two.
    expect(dialog()?.hasAttribute('aria-modal')).toBe(false);
    expect(inspect.closest('[role="region"]')).not.toBeNull();
    expect(tab(true)).toBe(false);
    expect(document.activeElement).toBe(inspect);
    replace.focus();
    expect(tab()).toBe(false);
    expect(document.activeElement).toBe(besideClose);
    expect(tab(true)).toBe(false);
    expect(document.activeElement).toBe(replace);

    const scrollArea = dialog()!.querySelector<HTMLElement>(
      '[data-slot="stack-card-content"]'
    )!;
    scrollArea.tabIndex = -1;
    scrollArea.focus();
    expect(tab()).toBe(true);
    expect(document.activeElement).toBe(scrollArea);

    await act(() => button('Replace first').click());
    expect(dialog()?.getAttribute('aria-label')).toBe('Second file');

    await act(() => {
      escape();
    });
    expect(dialog()?.getAttribute('aria-label')).toBe('Bucket');
    await act(() =>
      dialog()!
        .querySelector('button[aria-label="Close"]')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    );
    expect(dialog()).toBeNull();
    expect(opener.closest('[inert]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it('keeps the card beside the top one usable and covered cards inert', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let drawers!: ReturnType<typeof useWorkspaceDrawers>;
  function Capture() {
    drawers = useWorkspaceDrawers();
    return null;
  }
  const push = (id: string, width?: number | string) =>
    act(() => {
      drawers.push({
        id,
        title: id,
        width,
        Component: () => <button>{id} action</button>,
      });
    });
  const inert = (id: string) =>
    [...host.querySelectorAll('button')]
      .find((node) => node.textContent === `${id} action`)!
      .closest('[inert]') !== null;
  const resize = (width: number) =>
    act(() => {
      vi.stubGlobal('innerWidth', width);
      window.dispatchEvent(new Event('resize'));
    });

  try {
    await act(() =>
      root.render(
        <WorkspaceDrawerProvider>
          <Capture />
        </WorkspaceDrawerProvider>
      )
    );
    await resize(1440);
    await push('one');
    await push('two');
    await push('three', 624);
    const modal = () =>
      host.querySelector('[role="dialog"]')!.getAttribute('aria-modal');
    expect(['one', 'two', 'three'].map(inert)).toEqual([true, false, false]);
    expect(modal()).toBeNull();

    await resize(1088);
    expect(['one', 'two', 'three'].map(inert)).toEqual([true, false, false]);
    await resize(1087);
    expect(['one', 'two', 'three'].map(inert)).toEqual([true, true, false]);
    expect(modal()).toBe('true');

    await resize(834);
    expect(['one', 'two', 'three'].map(inert)).toEqual([true, false, false]);
    expect(modal()).toBeNull();

    await resize(390);
    expect(['one', 'two', 'three'].map(inert)).toEqual([true, true, false]);
    expect(modal()).toBe('true');

    await resize(834);
    await push('wide', 660);
    expect(['three', 'wide'].map(inert)).toEqual([true, false]);
    expect(modal()).toBe('true');

    await push('unparsed', 'min(960px, 85vw)');
    await push('regular');
    expect(['unparsed', 'regular'].map(inert)).toEqual([true, false]);
    expect(modal()).toBe('true');
  } finally {
    await act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
