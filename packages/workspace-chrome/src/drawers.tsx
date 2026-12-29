import { SheetStackProvider } from '@constructive-io/ui/sheet';
import {
  CardStackProvider,
  CardStackViewport,
  StackHeader,
  useCardIndex,
  useCardStack,
  useIsMobile,
  useIsTopCard,
  useStackCards,
  type CardSpec,
  type CardStackApi,
} from '@constructive-io/ui/stack';
import { useIsPresent } from 'motion/react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { tabbable } from 'tabbable';

export type {
  CardInjectedProps as DrawerInjectedProps,
  CardSpec as DrawerSpec,
} from '@constructive-io/ui/stack';

export type WorkspaceDrawers = Pick<
  CardStackApi,
  'push' | 'pop' | 'replaceTop' | 'clear'
>;

export function useWorkspaceDrawers(): WorkspaceDrawers {
  return useCardStack();
}

export function WorkspaceDrawerProvider({ children }: { children: ReactNode }) {
  return (
    <SheetStackProvider>
      <CardStackProvider
        layoutMode="side-by-side"
        defaultWidth={432}
        defaultPeekOffset={48}
      >
        <DrawerLayer>{children}</DrawerLayer>
      </CardStackProvider>
    </SheetStackProvider>
  );
}

function DrawerLayer({ children }: { children: ReactNode }) {
  const open = useStackCards().length > 0;
  const opener = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!open && opener.current?.isConnected)
      opener.current.focus({ preventScroll: true });
  }, [open]);

  return (
    <>
      <div
        inert={open}
        onFocusCapture={(event) => {
          if (!open && event.target instanceof HTMLElement)
            opener.current = event.target;
        }}
        className="relative isolate h-full"
      >
        {children}
      </div>
      <CardStackViewport
        className="font-sans [&_[data-slot=stack-card]]:outline-none"
        peekDepth={3}
        backdrop={{ className: 'bg-black/25 dark:bg-black/50' }}
        renderHeader={(card, api) => <DrawerHeader card={card} api={api} />}
      />
    </>
  );
}

function DrawerHeader({ card, api }: { card: CardSpec; api: CardStackApi }) {
  const top = useIsTopCard(card.id);
  const present = useIsPresent();
  const active = top && present;
  const mobile = useIsMobile();
  const second = useCardIndex(card.id) === useStackCards().length - 2;
  // The card beside the top one is fully visible, except on full-screen mobile.
  const usable = active || (second && present && !mobile);
  const header = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const panel = header.current?.closest('[data-slot="stack-card"]');
    panel?.setAttribute('aria-label', card.title ?? 'Workspace drawer');
    panel?.setAttribute('tabindex', '-1');
  }, [card.title]);

  useLayoutEffect(() => {
    const panel = header.current?.closest<HTMLElement>(
      '[data-slot="stack-card"]'
    );
    if (!panel) return;
    // Keep the peek hit area interactive while covered content is inert.
    panel
      .querySelector('[data-slot="stack-card-content"]')
      ?.toggleAttribute('inert', !usable);
    panel.toggleAttribute('inert', !present);
    if (active) {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.focus({ preventScroll: true });
    } else {
      panel.removeAttribute('role');
      panel.removeAttribute('aria-modal');
    }
  }, [active, present, usable]);

  useLayoutEffect(() => {
    const panel = header.current?.closest<HTMLElement>(
      '[data-slot="stack-card"]'
    );
    if (!active || !panel) return;

    const loopTab = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.key !== 'Tab' ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;

      const stops = tabbable(panel);
      const first = stops[0];
      const last = stops.at(-1);
      const boundary = event.shiftKey ? first : last;
      const focused = panel.ownerDocument.activeElement;
      if (!(focused instanceof HTMLElement) || !panel.contains(focused)) return;
      if (focused !== boundary && focused !== panel) return;

      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    };

    panel.ownerDocument.addEventListener('keydown', loopTab);
    return () => panel.ownerDocument.removeEventListener('keydown', loopTab);
  }, [active]);

  return (
    <div ref={header} inert={!usable} className="shrink-0 bg-muted/25">
      <StackHeader
        card={card}
        className="gap-3 px-6"
        onClose={() => api.dismiss(card.id)}
      />
    </div>
  );
}
