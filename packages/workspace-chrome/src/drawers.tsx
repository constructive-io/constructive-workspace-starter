import { SheetStackProvider } from '@constructive-io/ui/sheet';
import {
  CardStackProvider,
  CardStackViewport,
  StackHeader,
  parseWidthToPixels,
  useCardStack,
  useIsTopCard,
  useStackCards,
  useStackContext,
  useStackResponsive,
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
  const { device, viewportWidth } = useStackResponsive();
  const { defaultWidth } = useStackContext().config;
  const tabletWideThreshold = (parseWidthToPixels(defaultWidth) ?? 480) * 1.5;
  const [front, behind] = useStackCards()
    .slice(-2)
    .reverse()
    .map((spec) => {
      const pixels = parseWidthToPixels(spec.width ?? defaultWidth);
      const wide =
        pixels === undefined
          ? spec.width !== undefined
          : pixels > tabletWideThreshold;
      return {
        id: spec.id,
        width:
          device === 'tablet'
            ? wide
              ? viewportWidth
              : Math.floor(viewportWidth / 2)
            : pixels,
      };
    });
  const availableWidth =
    device === 'tablet' ? viewportWidth : viewportWidth - 32;
  const sideBySide =
    device !== 'phone' &&
    !!front?.width &&
    !!behind?.width &&
    front.width + behind.width <= availableWidth;
  const besideId = sideBySide ? behind.id : undefined;
  const beside = present && card.id === besideId;
  const usable = active || beside;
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
    if (usable) panel.setAttribute('role', active ? 'dialog' : 'region');
    else panel.removeAttribute('role');
    // A modal dialog would hide the card beside it from assistive technology.
    if (active && !besideId) panel.setAttribute('aria-modal', 'true');
    else panel.removeAttribute('aria-modal');
  }, [active, present, usable, besideId]);

  useLayoutEffect(() => {
    if (active)
      header.current
        ?.closest<HTMLElement>('[data-slot="stack-card"]')
        ?.focus({ preventScroll: true });
  }, [active]);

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

      const besidePanel = [
        ...panel.ownerDocument.querySelectorAll<HTMLElement>(
          '[data-slot="stack-card"]'
        ),
      ].find((node) => node.dataset.cardId === besideId);
      const panels = besidePanel ? [besidePanel, panel] : [panel];
      const stops = panels.flatMap((node) => tabbable(node));
      const focused = panel.ownerDocument.activeElement;
      if (!(focused instanceof HTMLElement)) return;

      let next: { focus(): void } | undefined;
      const at = panels.indexOf(focused);
      if (at >= 0) {
        const before = panels
          .slice(0, at)
          .flatMap((node) => tabbable(node)).length;
        next = event.shiftKey
          ? stops.at(before - 1)
          : stops[before % stops.length];
      } else if (focused === (event.shiftKey ? stops[0] : stops.at(-1))) {
        next = event.shiftKey ? stops.at(-1) : stops[0];
      } else return;

      event.preventDefault();
      next?.focus();
    };

    panel.ownerDocument.addEventListener('keydown', loopTab);
    return () => panel.ownerDocument.removeEventListener('keydown', loopTab);
  }, [active, besideId]);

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
