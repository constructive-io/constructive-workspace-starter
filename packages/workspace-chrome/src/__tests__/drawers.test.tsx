// @vitest-environment jsdom
import { Button } from '@constructive-io/ui/button';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import {
  WorkspaceDrawerProvider,
  useWorkspaceDrawers,
  type DrawerInjectedProps,
} from '../drawers.tsx';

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

it('replaces only the front drawer and restores workspace focus on dismiss', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const button = (name: string) =>
    [...host.querySelectorAll('button')].find(
      (node) => (node.getAttribute('aria-label') || node.textContent) === name
    )!;
  const dialog = () => host.querySelector('[role="dialog"]');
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
    expect(button('Inspect file').closest('[inert]')).not.toBeNull();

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
