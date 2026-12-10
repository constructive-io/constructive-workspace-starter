'use client';

import { easings, transitions } from '@constructive-io/ui';
import { Button } from '@constructive-io/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@constructive-io/ui/card';
import { ArrowLeft } from 'lucide-react';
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
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';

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
  const full =
    placement?.role === 'position-1' || placement?.role === 'position-2';
  const expanded = present && full;
  const peek = placement?.role === 'peek-1' || placement?.role === 'peek-2';
  const peekAction = present && peek ? onPeek : undefined;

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
  const x =
    available - (placement?.offset ?? previousPlacement.current?.offset ?? 0);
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
      style={{ width, zIndex: placement?.layer ?? 0 }}
      className="group/progressive absolute inset-y-0 left-0 outline-none"
    >
      <Card
        inert={!expanded}
        size="sm"
        variant="flat"
        className={`relative h-full gap-0 overflow-hidden py-0 ${peek ? 'bg-muted' : ''}`}
      >
        {peek && edgeShadows && (
          <div className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-linear-to-r from-foreground/10 to-transparent" />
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
              <CardHeader className="sticky top-0 z-10 gap-1 border-b border-border/50 bg-card py-4 pr-20">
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
          className="absolute inset-y-0 left-0 h-full min-w-0 p-0 hover:bg-primary/15 focus-visible:bg-primary/20 focus-visible:outline-offset-[-2px]"
          style={{ width: placement?.exposed }}
          onClick={() => peekAction(entry.id)}
        />
      )}
    </motion.section>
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
  const opener = useRef<HTMLElement | null>(null);
  const snapshots = useRef(new Map<string, Snapshot>()).current;
  const [available, setAvailable] = useState(0);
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
    if (!top && opener.current?.isConnected) {
      opener.current.focus({ preventScroll: true });
      opener.current = null;
    }
  }, [top]);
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
      tabIndex={-1}
      className={`relative isolate h-full min-h-0 overflow-hidden ${className ?? ''}`}
      onClick={(event) => {
        if (top && event.target === event.currentTarget)
          event.currentTarget.focus({ preventScroll: true });
      }}
      onKeyDown={(event) => {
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
      <div
        className="h-full"
        inert={Boolean(top)}
        onFocusCapture={(event) => {
          if (!top && event.target instanceof HTMLElement)
            opener.current = event.target;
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
  );
}
