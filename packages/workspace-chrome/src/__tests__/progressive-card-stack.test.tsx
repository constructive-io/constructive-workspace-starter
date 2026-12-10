// @vitest-environment jsdom
import { act, type ChangeEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import {
  ProgressiveCardStack,
  useProgressiveCardNavigation,
  useProgressiveCardState,
} from '../progressive-card-stack.tsx';
import { resolveProgressiveLayout } from '../progressive-layout.ts';

it('bounds unequal card exposure and falls back to one full-width surface', () => {
  const entries = [360, 280, 520, 320, 360].map((width, i) => ({
    id: String(i),
    policy: { width },
  }));
  const layout = (width: number, peek2?: number) =>
    resolveProgressiveLayout(entries, width, { peek2 }, new Map()).placements;
  expect(
    [...layout(1024)].map(([id, p]) => [id, p.role, p.exposed, p.offset])
  ).toEqual([
    ['4', 'position-1', 360, 360],
    ['3', 'position-2', 320, 688],
    ['2', 'peek-1', 24, 712],
    ['1', 'peek-2', 6, 718],
  ]);
  expect([...layout(1024, 0).keys()]).toEqual(['4', '3', '2']);
  expect([...layout(390)]).toEqual([
    [
      '4',
      expect.objectContaining({
        role: 'position-1',
        exposed: 390,
        offset: 390,
      }),
    ],
  ]);
  expect(layout(704).get('2')?.exposed).toBe(16);
});

it('resolves contextual rules, explicit conflicts, nearest pins and concealed mount budgets', () => {
  const entries = [
    { id: 'older', policy: { pin: true, mount: 'keep-alive' as const } },
    {
      id: 'parent',
      policy: { pin: true, width: 320, mount: 'keep-alive' as const },
    },
    { id: 'step', policy: { peek: 0, mount: 'keep-alive' as const } },
    {
      id: 'detail',
      rules: [{ when: { parent: 'step' }, policy: { width: 200 } }],
      policy: { width: { preferred: 'flex' as const, min: 300, max: 400 } },
    },
    {
      id: 'expanded',
      rules: [
        { when: { parent: 'detail' }, policy: { layout: 'breakout' as const } },
      ],
    },
  ];
  const options = { keepAliveLimit: 1 };
  const layout = (length: number) =>
    resolveProgressiveLayout(entries.slice(0, length), 950, options, new Map());
  const stack = layout(4);
  expect(stack.placements.get('detail')?.width).toBe(400);
  expect(stack.placements.get('parent')?.role).toBe('position-2');
  expect(stack.placements.has('step')).toBe(false);
  const breakout = layout(5);
  expect([...breakout.placements.keys()]).toEqual(['expanded']);
  expect(breakout.placements.get('expanded')?.exposed).toBe(950);
  expect([...breakout.mounted]).toEqual(['expanded', 'step']);
  expect(layout(4).placements).toEqual(stack.placements);
});

function Draft() {
  const [draft, setDraft] = useProgressiveCardState<string>('note', '');
  return (
    <input
      aria-label="Note"
      value={draft}
      onChange={(event: ChangeEvent<HTMLInputElement>) =>
        setDraft(event.target.value)
      }
    />
  );
}

it('returns focus and restores the draft and scroll after a card is virtualized', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const clientWidth = vi
    .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
    .mockReturnValue(1100);

  function Demo({
    interactivePeeks = false,
    modal = false,
  }: {
    interactivePeeks?: boolean;
    modal?: boolean;
  }) {
    const { entries, push, pop, popTo } = useProgressiveCardNavigation();
    const open = (index: number, opener?: HTMLElement) =>
      push({
        id: `step-${index}`,
        title: `Step ${index}`,
        opener,
        policy: { motion: 'none', backdrop: modal ? 'dim' : 'none' },
        content: (
          <>
            {index === 1 && <Draft />}
            <button onClick={() => open(index + 1)}>Next</button>
          </>
        ),
      });
    return (
      <ProgressiveCardStack
        entries={entries}
        onBack={pop}
        onPeek={interactivePeeks ? popTo : undefined}
      >
        <button onClick={() => open(1)}>Inspect</button>
        {modal && (
          <button onClick={(event) => open(1, event.currentTarget)}>
            Inspect another
          </button>
        )}
      </ProgressiveCardStack>
    );
  }

  const active = () =>
    host.querySelector<HTMLElement>('[data-position="position-1"]')!;
  const back = () =>
    [...active().querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Back'
    )!;
  const next = () =>
    [...active().querySelectorAll('button')].find(
      (b) => b.textContent === 'Next'
    )!;
  const note = () =>
    host.querySelector<HTMLInputElement>('input[aria-label="Note"]')!;
  const scrollArea = () =>
    active().querySelector(
      '[data-slot="progressive-card-scroll"]'
    ) as HTMLElement;
  try {
    await act(() => root.render(<Demo />));
    const inspect = host.querySelector('button')!;
    await act(() => {
      inspect.focus();
      inspect.click();
    });
    expect(active()).toBe(document.activeElement);
    expect(
      active().querySelector('h2') ??
        active().querySelector('[data-slot="card-title"]')
    ).toHaveProperty('textContent', 'Step 1');
    await act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      )!.set!.call(note(), 'Check schema');
      note().dispatchEvent(new Event('input', { bubbles: true }));
      scrollArea().scrollTop = 71;
      scrollArea().dispatchEvent(new Event('scroll'));
    });
    for (let index = 2; index <= 5; index++) await act(() => next().click());
    await act(async () => {
      await vi.waitFor(() => expect(note()).toBeNull());
    });
    expect(
      host.querySelectorAll('[data-position^="peek"][inert]')
    ).toHaveLength(2);

    for (let index = 5; index > 1; index--) await act(() => back().click());
    expect(note().value).toBe('Check schema');
    expect(scrollArea().scrollTop).toBe(71);
    expect(active()).toBe(document.activeElement);
    for (const composition of [{ isComposing: true }, { keyCode: 229 }]) {
      await act(() => {
        note().focus();
        note().dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
            ...composition,
          })
        );
      });
      expect(note().value).toBe('Check schema');
      expect(note()).toBe(document.activeElement);
    }
    const canvasHitTarget = inspect.closest('[inert]')!.parentElement!;
    await act(() => {
      note().blur();
      canvasHitTarget.click();
    });
    expect(canvasHitTarget).toBe(document.activeElement);
    await act(() =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true,
        })
      )
    );
    expect(active()).toBeNull();
    expect(inspect).toBe(document.activeElement);

    await act(() => root.render(<Demo modal />));
    await act(() => inspect.click());
    expect(active().getAttribute('aria-modal')).toBe('true');
    const shade = host.querySelector<HTMLElement>(
      '[data-slot="progressive-backdrop"]'
    )!;
    await act(() => shade.click());
    expect(active()).toBeNull();
    expect(inspect).toBe(document.activeElement);

    await act(async () => {
      await vi.waitFor(() => expect(shade.isConnected).toBe(false));
    });
    const another = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === 'Inspect another'
    )!;
    await act(() => another.click());
    const reopenedShade = host.querySelector<HTMLElement>(
      '[data-slot="progressive-backdrop"]'
    )!;
    await act(() => reopenedShade.click());
    expect(active()).toBeNull();
    expect(another).toBe(document.activeElement);

    await act(() => root.render(<Demo interactivePeeks />));
    await act(() => inspect.click());
    for (let index = 2; index <= 4; index++) await act(() => next().click());
    expect(
      host.querySelector('button[aria-label="Back to Step 1"]')
    ).toBeNull();
    const primaryPeek = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Back to Step 2"]'
    )!;
    expect(primaryPeek.closest('[inert]')).toBeNull();
    expect(primaryPeek.tabIndex).toBe(0);
    primaryPeek.focus();
    expect(primaryPeek).toBe(document.activeElement);
    await act(() => primaryPeek.click());
    expect(active().dataset.cardId).toBe('step-2');
    expect(active()).toBe(document.activeElement);
  } finally {
    await act(() => root.unmount());
    clientWidth.mockRestore();
    vi.unstubAllGlobals();
    host.remove();
  }
});

it('uses the active card backdrop policy, makes the surfaces behind it inert, and dismisses from the shade or Escape', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const width = vi
    .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
    .mockReturnValue(1000);
  const onBack = vi.fn();
  const onWorkspaceKey = vi.fn();
  const onCardKey = vi.fn();
  const pressShortcut = (element: HTMLElement) =>
    element.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'k',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
  const top = {
    id: 'editor',
    title: 'Editor',
    content: <button onKeyDown={onCardKey}>Save</button>,
    rules: [
      { when: { parent: 'inspector' }, policy: { backdrop: 'dim' as const } },
    ],
  };
  const render = (policy?: { backdrop: 'none' }) =>
    root.render(
      <ProgressiveCardStack
        defaultPolicy={{ backdrop: 'none', motion: 'none' }}
        entries={[
          {
            id: 'inspector',
            title: 'Inspector',
            content: <button>Configure</button>,
          },
          { ...top, policy },
        ]}
        onBack={onBack}
      >
        <button>Canvas</button>
      </ProgressiveCardStack>
    );
  window.addEventListener('keydown', onWorkspaceKey);
  try {
    await act(() => render());
    const dialog = host.querySelector(
      '[role="dialog"][aria-modal="true"]'
    ) as HTMLElement;
    expect(dialog.dataset.cardId).toBe('editor');
    expect(dialog).toBe(document.activeElement);
    const save = [...dialog.querySelectorAll('button')].find(
      (button) => button.textContent === 'Save'
    )!;
    await act(() => {
      expect(pressShortcut(save)).toBe(true);
    });
    expect(onCardKey).toHaveBeenCalledTimes(1);
    expect(onWorkspaceKey).not.toHaveBeenCalled();
    const configure = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === 'Configure'
    )!;
    expect(configure.closest('[inert]')).not.toBeNull();
    configure.focus();
    expect(dialog).toBe(document.activeElement);
    const shade = host.querySelector<HTMLElement>(
      '[data-slot="progressive-backdrop"]'
    )!;
    await act(() => shade.click());
    await act(() =>
      dialog.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true,
        })
      )
    );
    expect(onBack).toHaveBeenCalledTimes(2);
    await act(() => render({ backdrop: 'none' }));
    expect(host.querySelector('[aria-modal="true"]')).toBeNull();
    expect(configure.closest('[inert]')).toBeNull();
    await act(() => {
      pressShortcut(save);
    });
    expect(onWorkspaceKey).toHaveBeenCalledTimes(1);
    expect(
      resolveProgressiveLayout(
        [{ ...top, rules: [] }],
        1000,
        {
          defaultPolicy: { backdrop: 'viewport-dim' },
        },
        new Map()
      ).policies.get('editor')?.backdrop
    ).toBe('viewport-dim');
  } finally {
    window.removeEventListener('keydown', onWorkspaceKey);
    await act(() => root.unmount());
    width.mockRestore();
    vi.unstubAllGlobals();
    host.remove();
  }
});
