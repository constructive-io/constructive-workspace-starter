// @vitest-environment jsdom
import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API_VERSION,
  allPanes,
  createWorkspaceStore,
  defineExtension,
} from '@constructive-workspace/core';
import { WorkspaceProvider } from '@constructive-workspace/core/react';
import {
  FloatingWindow,
  FloatingWindowDockedControls,
  FloatingWindowTrigger,
  createFloatingWindowStore,
  floatingRoomFitsPatch,
  isFloatingCardOpen,
  isFloatingPinnedShown,
  mixRect,
  useWorkspaceFloatingPane,
} from '../floating-window.tsx';

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(async () => {
  for (const root of roots.splice(0)) await act(() => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

async function render(ui: React.ReactNode) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  roots.push(root);
  await act(() => root.render(ui));
  return root;
}

function pointerEvent(
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  init: { button?: number; clientX: number; clientY: number }
) {
  const event = new MouseEvent(type, { ...init, bubbles: true });
  Object.defineProperty(event, 'pointerId', { value: 1 });
  return event;
}

describe('floating-window-store', () => {
  it('transitions cleanly across popover, pinned, and docked modes with persistence', () => {
    const key = 'test:floating-window';
    const storage = createMemoryStorage();
    const store = createFloatingWindowStore({ storageKey: key, storage });
    expect(store.getState().mode).toBe('popover');
    expect(isFloatingCardOpen(store.getState())).toBe(false);

    store.open();
    expect(isFloatingCardOpen(store.getState())).toBe(true);
    expect(isFloatingPinnedShown(store.getState())).toBe(false);

    store.pin();
    expect(store.getState().mode).toBe('pinned');
    expect(isFloatingPinnedShown(store.getState())).toBe(true);

    // Persisted mode and pinnedOpen survive reload.
    const reloaded = createFloatingWindowStore({ storageKey: key, storage });
    expect(reloaded.getState().mode).toBe('pinned');
    expect(reloaded.getState().pinnedOpen).toBe(true);

    store.dock({ left: 10, top: 20, width: 300, height: 400 });
    expect(store.getState().mode).toBe('docked');
    expect(store.getState().dockedVisible).toBe(true);
    expect(store.getState().flight?.to).toBe('dock');

    store.land(store.getState().flight!.id);
    expect(store.getState().flight).toBeNull();
    expect(store.getState().landedFocus).toBe('dock');

    store.undock();
    expect(store.getState().mode).toBe('pinned');
    expect(store.getState().pinnedOpen).toBe(true);
    expect(store.getState().dockedVisible).toBe(false);

    store.unpin();
    expect(store.getState().mode).toBe('popover');
    expect(store.getState().popoverOpen).toBe(true);
  });

  it('handles responsive roomFits transitions and rect interpolation', () => {
    const store = createFloatingWindowStore();
    store.dock();
    expect(floatingRoomFitsPatch(store.getState(), false)).toEqual({
      roomFits: false,
      popoverOpen: false,
    });
    store.setRoomFits(false);
    expect(store.getState().roomFits).toBe(false);

    expect(
      mixRect(
        { left: 0, top: 0, width: 100, height: 200 },
        { left: 100, top: 50, width: 300, height: 400 },
        0.5
      )
    ).toEqual({ left: 50, top: 25, width: 200, height: 300 });
  });
});

describe('FloatingWindow component', () => {
  it('opens as a popover, closes on Escape, and stays open when pinned', async () => {
    const store = createFloatingWindowStore();
    await render(
      <div>
        <FloatingWindowTrigger store={store} label="Quick view" badge={3} />
        <FloatingWindow store={store} title="Quick view">
          <p>Floating body</p>
        </FloatingWindow>
      </div>
    );

    const trigger = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Quick view"]'
    )!;
    await act(() => trigger.click());
    expect(document.querySelector('[data-floating-window="true"]')).toBeTruthy();
    expect(document.body.textContent).toContain('Floating body');

    // Escape closes unpinned popover.
    await act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    expect(document.querySelector('[data-floating-window="true"]')).toBeNull();

    // Open again and pin: Escape no longer closes it.
    await act(() => trigger.click());
    const pinBtn = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Pin floating window"]'
    )!;
    await act(() => pinBtn.click());
    expect(store.getState().mode).toBe('pinned');

    await act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    expect(document.querySelector('[data-floating-window="true"]')).toBeTruthy();
  });

  it('supports drag-to-dock into the right-edge drop zone and undocking from a Workspace pane', async () => {
    const floatingStore = createFloatingWindowStore();
    const ext = defineExtension({
      id: 'demo',
      apiVersion: API_VERSION,
      panes: {
        inspector: {
          title: 'Inspector',
          Visual: () => <div>Docked Inspector</div>,
        },
      },
    });
    const workspaceStore = createWorkspaceStore({ extensions: [ext] });

    function Harness() {
      const triggerRef = useRef<HTMLButtonElement>(null);
      const { dockToWorkspace, undockFromWorkspace } = useWorkspaceFloatingPane(
        floatingStore,
        workspaceStore,
        'demo.inspector'
      );
      return (
        <div>
          <FloatingWindowTrigger
            store={floatingStore}
            label="Inspector"
            buttonRef={triggerRef}
          />
          <FloatingWindow
            store={floatingStore}
            title="Inspector"
            anchorRef={triggerRef}
            onDock={dockToWorkspace}
          >
            <p>Floating Inspector</p>
          </FloatingWindow>
          <FloatingWindowDockedControls
            store={floatingStore}
            onUndock={undockFromWorkspace}
          />
        </div>
      );
    }

    await render(
      <WorkspaceProvider store={workspaceStore}>
        <Harness />
      </WorkspaceProvider>
    );

    // Open floating window.
    await act(() => floatingStore.open());
    const header = document.querySelector<HTMLElement>(
      '[data-floating-window="true"] header'
    )!;

    // Drag header to the right edge of the viewport.
    await act(() => {
      header.dispatchEvent(
        pointerEvent('pointerdown', {
          button: 0,
          clientX: 400,
          clientY: 60,
        })
      );
    });
    await act(() => {
      header.dispatchEvent(
        pointerEvent('pointermove', {
          clientX: window.innerWidth - 40,
          clientY: 80,
        })
      );
    });
    expect(document.querySelector('[data-floating-drop-zone="true"]')).toBeTruthy();

    // Release over drop zone -> docks into Workspace pane.
    await act(() => {
      header.dispatchEvent(
        pointerEvent('pointerup', {
          clientX: window.innerWidth - 40,
          clientY: 80,
        })
      );
    });
    expect(floatingStore.getState().mode).toBe('docked');
    expect(
      allPanes(workspaceStore.getState()).some(
        (p) => p.kind === 'demo.inspector'
      )
    ).toBe(true);

    // Click undock button -> closes Workspace pane and restores pinned floating window.
    const undockBtn = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Float window"]'
    )!;
    await act(() => undockBtn.click());
    expect(floatingStore.getState().mode).toBe('pinned');
    expect(floatingStore.getState().pinnedOpen).toBe(true);
    expect(
      allPanes(workspaceStore.getState()).some(
        (p) => p.kind === 'demo.inspector'
      )
    ).toBe(false);
  });
});
