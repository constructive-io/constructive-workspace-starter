'use client';

import { easings, transitions } from '@constructive-io/ui';
import { Button } from '@constructive-io/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@constructive-io/ui/card';
import { ArrowLeft, ChevronLeft } from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useIsPresent,
  useReducedMotion,
} from 'motion/react';
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { tabbable } from 'tabbable';

import type { Json } from '@constructive-workspace/core';
import {
  resolveProgressiveLayout,
  type ProgressiveCardDefinition,
  type ProgressiveLayoutOptions,
  type ProgressivePlacement,
} from './progressive-layout.ts';

export type {
  ProgressiveCardPolicy,
  ProgressiveCardRule,
  ProgressiveLayoutOptions,
  ProgressiveWidth,
} from './progressive-layout.ts';

export type ProgressiveCardEntry = ProgressiveCardDefinition & {
  title: string;
  description?: string;
  content: ReactNode;
  opener?: HTMLElement;
};

export function useProgressiveCardNavigation() {
  const [entries, setEntries] = useState<readonly ProgressiveCardEntry[]>([]);
  const push = useCallback((entry: ProgressiveCardEntry) => {
    setEntries((stack) => {
      const existing = stack.findIndex(({ id }) => id === entry.id);
      return existing < 0 ? [...stack, entry] : stack.slice(0, existing + 1);
    });
  }, []);
  const pop = useCallback(() => setEntries((stack) => stack.slice(0, -1)), []);
  const popTo = useCallback((id: string) => {
    setEntries((stack) => {
      const index = stack.findIndex((entry) => entry.id === id);
      return index < 0 ? stack : stack.slice(0, index + 1);
    });
  }, []);
  return { entries, push, pop, popTo };
}

type Snapshot = { data: Map<string, Json>; scrollTop: number };
const CardSnapshot = createContext<Snapshot | null>(null);

export function useProgressiveCardState<T extends Json>(
  key: string,
  initial: T
): [T, Dispatch<SetStateAction<T>>] {
  const snapshot = useContext(CardSnapshot);
  if (!snapshot)
    throw new Error('Card state needs a ProgressiveCardStack entry.');
  const [value, setValue] = useState(() =>
    snapshot.data.has(key) ? (snapshot.data.get(key) as T) : initial
  );
  useLayoutEffect(() => {
    snapshot.data.set(key, value);
  }, [key, snapshot, value]);
  return [value, setValue];
}

function ProgressiveSurface({
  entry,
  placement,
  available,
  noMotion,
  duration,
  ease,
  edgeShadows,
  modal,
  viewportDim,
  breakout,
  intrinsic,
  reportWidth,
  snapshots,
  onBack,
  onPeek,
}: {
  entry: ProgressiveCardEntry;
  placement?: ProgressivePlacement;
  available: number;
  noMotion: boolean;
  duration?: number;
  ease?: readonly [number, number, number, number];
  edgeShadows: boolean;
  modal: boolean;
  viewportDim: boolean;
  breakout: boolean;
  intrinsic: boolean;
  reportWidth: (id: string, width: number) => void;
  snapshots: Map<string, Snapshot>;
  onBack: () => void;
  onPeek?: (id: string) => void;
}) {
  const present = useIsPresent();
  const titleId = useId();
  const [snapshot] = useState<Snapshot>(
    () => snapshots.get(entry.id) ?? { data: new Map(), scrollTop: 0 }
  );
  const viewport = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const previousPlacement = useRef(placement);
  const active = present && placement?.role === 'position-1';
  const docked = active && viewportDim;
  const fullHeight = (active && modal) || breakout;
  const full =
    placement?.role === 'position-1' || placement?.role === 'position-2';
  const expanded = present && (active || (!modal && full));
  const peek = placement?.role === 'peek-1' || placement?.role === 'peek-2';
  const primaryPeek = placement?.role === 'peek-1';
  const peekAction = present && primaryPeek && !modal ? onPeek : undefined;

  useLayoutEffect(() => {
    if (present) snapshots.set(entry.id, snapshot);
  }, [entry.id, present, snapshot, snapshots]);
  useLayoutEffect(() => {
    if (placement) previousPlacement.current = placement;
  }, [placement]);
  useLayoutEffect(() => {
    if (expanded && viewport.current)
      viewport.current.scrollTop = snapshot.scrollTop;
    if (active) panel.current?.focus({ preventScroll: true });
  }, [active, expanded, snapshot]);
  useLayoutEffect(() => {
    const node = measure.current;
    if (!intrinsic || !expanded || !node) return;
    const update = () =>
      reportWidth(entry.id, Math.ceil(node.getBoundingClientRect().width));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [entry.id, expanded, intrinsic, reportWidth]);

  const zero = 'inset(0px 0px 0px 0px)';
  const width = placement?.width ?? previousPlacement.current?.width ?? 0;
  const concealed = `inset(0px ${width}px 0px 0px)`;
  const x = docked
    ? 0
    : available -
      (placement?.offset ?? previousPlacement.current?.offset ?? 0);
  const clipPath = placement
    ? `inset(0px ${placement.width - placement.exposed}px 0px 0px)`
    : concealed;
  const transition = noMotion
    ? { duration: 0 }
    : {
        ...transitions.enterExit,
        duration: duration ?? transitions.enterExit.duration,
        ease: [...(ease ?? easings.snappy)] as [number, number, number, number],
      };

  return (
    <motion.section
      ref={panel}
      data-slot="progressive-card"
      data-card-id={entry.id}
      data-position={present ? placement?.role : undefined}
      aria-labelledby={expanded ? titleId : undefined}
      role={active && modal ? 'dialog' : undefined}
      aria-modal={active && modal ? true : undefined}
      aria-hidden={(!expanded && !peekAction) || undefined}
      inert={!expanded && !peekAction}
      tabIndex={active ? -1 : undefined}
      initial={
        noMotion
          ? false
          : active
            ? { x: available, clipPath: zero }
            : { x: x + 16, clipPath: concealed }
      }
      animate={{ x, clipPath }}
      variants={{
        exit: ({ ids, width }: { ids: Set<string>; width: number }) =>
          ids.has(entry.id) ? { x: x + 16, clipPath: concealed } : { x: width },
      }}
      exit="exit"
      transition={transition}
      style={{ width, zIndex: active && modal ? 6 : (placement?.layer ?? 0) }}
      className={`group/progressive flex outline-none ${docked ? 'fixed inset-y-0 right-0 max-w-full max-sm:w-full!' : `absolute left-0 ${fullHeight ? 'inset-y-0' : 'top-0 max-h-full'}`}`}
    >
      <Card
        inert={!expanded}
        size="sm"
        variant="flat"
        className={`relative min-h-0 w-full gap-0 overflow-hidden py-0 [--progressive-surface:var(--card)] ${docked ? 'rounded-none border-0 border-l border-border' : 'rounded-xl'} ${active ? 'dark:[--progressive-surface:color-mix(in_oklch,var(--card),var(--foreground)_9%)]' : ''} ${peek ? (primaryPeek ? 'border-0 bg-muted' : 'border-0 bg-border/70') : 'bg-(--progressive-surface)'}`}
      >
        {peek && edgeShadows && (
          <div className="pointer-events-none absolute inset-y-0 left-0 w-px bg-foreground/8" />
        )}
        <div
          className={`flex min-h-0 flex-1 flex-col ${full ? '' : 'invisible'}`}
        >
          <div
            ref={viewport}
            data-slot="progressive-card-scroll"
            onScroll={(event) => {
              if (expanded) snapshot.scrollTop = event.currentTarget.scrollTop;
            }}
            className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain"
          >
            <div
              ref={measure}
              style={
                intrinsic
                  ? { width: 'max-content', maxWidth: available }
                  : undefined
              }
            >
              <CardHeader className="sticky top-0 z-10 gap-1 border-b border-foreground/5 bg-(--progressive-surface) py-4 pr-20">
                {active && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onBack}
                    className="absolute right-2 top-2.5 w-fit text-muted-foreground"
                  >
                    <ArrowLeft aria-hidden /> Back
                  </Button>
                )}
                <CardTitle id={titleId} className="text-base">
                  {entry.title}
                </CardTitle>
                {entry.description && (
                  <CardDescription>{entry.description}</CardDescription>
                )}
              </CardHeader>
              <CardSnapshot.Provider value={snapshot}>
                {entry.content}
              </CardSnapshot.Provider>
            </div>
          </div>
        </div>
      </Card>
      {peekAction && (
        <Button
          variant="ghost"
          aria-label={`Back to ${entry.title}`}
          className="absolute inset-y-0 left-0 h-full min-w-0 flex-col justify-start gap-2 overflow-hidden rounded-l-xl rounded-r-none p-0 pt-4 text-muted-foreground hover:bg-foreground/8 hover:text-foreground focus-visible:bg-foreground/8 focus-visible:outline-offset-[-2px]"
          style={{ width: placement?.exposed }}
          onClick={() => peekAction(entry.id)}
        >
          <ChevronLeft aria-hidden className="size-3.5 shrink-0" />
          <span
            aria-hidden
            className="rotate-180 truncate text-[11px] [writing-mode:vertical-rl]"
          >
            {entry.title}
          </span>
        </Button>
      )}
    </motion.section>
  );
}

function StackShade({
  onBack,
  noMotion,
}: {
  onBack: () => void;
  noMotion: boolean;
}) {
  const present = useIsPresent();
  return (
    <motion.div
      data-slot="progressive-backdrop"
      aria-hidden="true"
      className={`absolute inset-0 z-5 bg-black/25 dark:bg-black/50 ${present ? '' : 'pointer-events-none'}`}
      initial={noMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={noMotion ? { duration: 0 } : transitions.fade}
      onMouseDown={(event) => event.preventDefault()}
      onClick={present ? onBack : undefined}
    />
  );
}

export type ProgressiveCardStackProps = ProgressiveLayoutOptions & {
  entries: readonly ProgressiveCardEntry[];
  onBack: () => void;
  onPeek?: (id: string) => void;
  children: ReactNode;
  className?: string;
  edgeShadows?: boolean;
  duration?: number;
  ease?: readonly [number, number, number, number];
};

export function ProgressiveCardStack({
  children,
  entries,
  onBack,
  onPeek,
  className,
  edgeShadows = true,
  duration,
  ease,
  ...options
}: ProgressiveCardStackProps) {
  const host = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const snapshots = useRef(new Map<string, Snapshot>()).current;
  const [available, setAvailable] = useState(0);
  const [viewportBounds, setViewportBounds] = useState<CSSProperties>();
  const [intrinsicWidths, setIntrinsicWidths] = useState(
    new Map<string, number>()
  );
  const reducedMotion = useReducedMotion();
  const reportWidth = useCallback((id: string, width: number) => {
    if (!width) return;
    setIntrinsicWidths((previous) =>
      previous.get(id) === width ? previous : new Map(previous).set(id, width)
    );
  }, []);
  const ids = new Set(entries.map(({ id }) => id));
  if (ids.size !== entries.length)
    throw new Error('Progressive card IDs must be unique.');
  const { policies, placements, mounted } = resolveProgressiveLayout(
    entries,
    available,
    options,
    intrinsicWidths
  );
  const top = entries.at(-1)?.id;
  const initialOpener = entries[0]?.opener;
  const activePolicy = top === undefined ? undefined : policies.get(top);
  const backdrop = activePolicy?.backdrop ?? 'none';
  const modal = backdrop !== 'none';
  const viewportDim = backdrop === 'viewport-dim';
  const modalPanel = () =>
    dialog.current?.querySelector<HTMLElement>('[aria-modal="true"]');

  useLayoutEffect(() => {
    const node = host.current!;
    const update = () => setAvailable(node.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!viewportDim) return;
    const element = dialog.current!;
    const anchor = host.current!;
    const update = () => {
      const { x, y, width, height } = anchor.getBoundingClientRect();
      setViewportBounds({
        left: x,
        top: y,
        width,
        height,
        borderRadius: getComputedStyle(anchor).borderRadius,
      });
    };
    element.close();
    element.showModal();
    element
      .querySelector<HTMLElement>('[aria-modal="true"]')
      ?.focus({ preventScroll: true });
    update();
    const view = anchor.ownerDocument.defaultView;
    view?.addEventListener('resize', update);
    view?.addEventListener('scroll', update, true);
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(update);
    observer?.observe(anchor);
    return () => {
      observer?.disconnect();
      view?.removeEventListener('resize', update);
      view?.removeEventListener('scroll', update, true);
      element.close();
      element.open = true;
    };
  }, [viewportDim]);
  useLayoutEffect(() => {
    if (!modal) return;
    const element = dialog.current!;
    const panel = element.querySelector<HTMLElement>('[aria-modal="true"]');
    if (!panel) return;
    const keepFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target))
        panel.focus({ preventScroll: true });
    };
    if (!panel.contains(panel.ownerDocument.activeElement))
      panel.focus({ preventScroll: true });
    panel.ownerDocument.addEventListener('focusin', keepFocus);
    return () => panel.ownerDocument.removeEventListener('focusin', keepFocus);
  }, [modal, top]);
  useLayoutEffect(() => {
    if (initialOpener) opener.current = initialOpener;
    else if (!top && opener.current?.isConnected)
      opener.current.focus({ preventScroll: true });
  }, [initialOpener, top]);
  useLayoutEffect(() => {
    const current = new Set(entries.map(({ id }) => id));
    for (const id of snapshots.keys())
      if (!current.has(id)) snapshots.delete(id);
    setIntrinsicWidths((previous) =>
      [...previous.keys()].some((id) => !current.has(id))
        ? new Map([...previous].filter(([id]) => current.has(id)))
        : previous
    );
  }, [entries, snapshots]);

  return (
    <div
      ref={host}
      className={`relative isolate h-full min-h-0 overflow-hidden ${className ?? ''}`}
    >
      <dialog
        ref={dialog}
        open
        role="presentation"
        className={`m-0 h-full w-full max-h-none max-w-none overflow-hidden border-0 bg-transparent p-0 text-inherit backdrop:bg-transparent ${viewportDim ? 'fixed inset-0' : 'relative inset-auto rounded-[inherit]'}`}
        onCancel={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (modal) event.stopPropagation();
          if (
            modal &&
            event.key === 'Tab' &&
            !event.defaultPrevented &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey
          ) {
            const panel = modalPanel();
            if (!panel) return;
            const stops = tabbable(panel);
            const first = stops[0];
            const last = stops.at(-1);
            if (
              event.target === panel ||
              event.target === (event.shiftKey ? first : last)
            ) {
              event.preventDefault();
              (event.shiftKey ? last : first)?.focus();
            }
          }
          if (
            top &&
            event.key === 'Escape' &&
            !event.defaultPrevented &&
            !event.nativeEvent.isComposing &&
            event.nativeEvent.keyCode !== 229
          ) {
            event.preventDefault();
            onBack();
          }
        }}
      >
        <AnimatePresence>
          {modal && (
            <StackShade
              key="shade"
              onBack={onBack}
              noMotion={Boolean(
                reducedMotion || activePolicy?.motion === 'none'
              )}
            />
          )}
        </AnimatePresence>
        <div
          tabIndex={-1}
          className={
            viewportDim
              ? 'absolute overflow-hidden outline-none'
              : 'relative h-full outline-none'
          }
          style={viewportDim ? viewportBounds : undefined}
          onClick={(event) => {
            if (top && !modal && event.target === event.currentTarget)
              event.currentTarget.focus({ preventScroll: true });
          }}
        >
          <div
            className="h-full"
            inert={Boolean(top)}
            onFocusCapture={(event) => {
              if (!top && event.target instanceof HTMLElement)
                opener.current = event.target;
            }}
            onClickCapture={(event) => {
              const focused = event.currentTarget.ownerDocument.activeElement;
              if (
                !top &&
                focused instanceof HTMLElement &&
                event.currentTarget.contains(focused)
              )
                opener.current = focused;
            }}
          >
            {children}
          </div>
          <AnimatePresence custom={{ ids, width: available }}>
            {entries.map((entry) => {
              if (!mounted.has(entry.id)) return null;
              const policy = policies.get(entry.id)!;
              const preferred =
                typeof policy.width === 'object'
                  ? policy.width.preferred
                  : policy.width;
              return (
                <ProgressiveSurface
                  key={entry.id}
                  entry={entry}
                  placement={placements.get(entry.id)}
                  available={available}
                  noMotion={Boolean(reducedMotion || policy.motion === 'none')}
                  duration={duration}
                  ease={ease}
                  edgeShadows={edgeShadows}
                  modal={modal}
                  viewportDim={viewportDim}
                  breakout={policy.layout === 'breakout'}
                  intrinsic={preferred === 'intrinsic'}
                  reportWidth={reportWidth}
                  snapshots={snapshots}
                  onBack={onBack}
                  onPeek={onPeek}
                />
              );
            })}
          </AnimatePresence>
        </div>
      </dialog>
    </div>
  );
}
