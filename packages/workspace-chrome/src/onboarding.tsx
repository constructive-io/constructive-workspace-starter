'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { LoaderCircle, Sparkles } from 'lucide-react';
import { transitions } from '@constructive-io/ui';
import { Button } from '@constructive-io/ui/button';
import {
  Dialog,
  DialogDescription,
  DialogPortal,
  DialogPopup,
  DialogTitle,
} from '@constructive-io/ui/dialog';
import type {
  OnboardingNavigation,
  OnboardingStepDefinition,
  WorkspaceStore,
} from '@constructive-workspace/core';
import { ordered } from './preferences-ui.tsx';

export {
  OnboardingOption,
  SettingsGroup,
  SettingsRow,
} from './preferences-ui.tsx';

export type OnboardingWizardProps = {
  store: WorkspaceStore;
  steps?: ReadonlyMap<string, OnboardingStepDefinition>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
};

/** Controlled, backend-agnostic setup. The host owns completion persistence. */
export function OnboardingWizard({
  open,
  onOpenChange,
  ...props
}: OnboardingWizardProps) {
  const active = useRef(open);
  const popup = useRef<HTMLDivElement>(null);
  active.current = open;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        active.current = next;
        onOpenChange(next);
      }}
    >
      <DialogPortal>
        {/* Frost the real workspace into diffuse color, rather than revealing
            individual controls or replacing the app with an opaque fill.
            Use the visual viewport even when the workspace overflows on mobile. */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-0 top-0 z-[var(--z-layer-modal-content)] h-dvh w-dvw bg-background/15 backdrop-blur-3xl"
        />
      </DialogPortal>
      <DialogPopup
        ref={popup}
        initialFocus={popup}
        showCloseButton={false}
        bottomStickOnMobile={false}
        className="fixed left-[50dvw] top-[50dvh] h-[min(540px,calc(100dvh-3rem))] max-w-[min(38rem,calc(100dvw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border-border/80 bg-card shadow-2xl outline-none [font-family:system-ui,sans-serif]"
      >
        <WizardBody
          {...props}
          active={active}
          onCancel={() => {
            active.current = false;
            onOpenChange(false);
          }}
        />
      </DialogPopup>
    </Dialog>
  );
}

function StepBody({
  step,
  store,
  update,
}: {
  step: OnboardingStepDefinition;
  store: WorkspaceStore;
  update: (value: OnboardingNavigation) => void;
}) {
  const Visual = step.Visual;
  return <Visual store={store} setNavigation={update} />;
}

function WizardBody({
  store,
  steps = store.registry.onboardingSteps,
  onComplete,
  onCancel,
  active,
}: Omit<OnboardingWizardProps, 'open' | 'onOpenChange'> & {
  onCancel: () => void;
  active: RefObject<boolean>;
}) {
  const entries = ordered(steps);
  const [index, setIndex] = useState(0);
  const [visited, setVisited] = useState(() => new Set([entries[0]?.[0]]));
  const [navigation, setNavigation] = useState<
    Record<string, OnboardingNavigation>
  >({});
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const alive = useRef(true);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const previousIndex = useRef(index);
  const reduced = useReducedMotion();
  const current = entries[index];
  const updates = useRef(
    new Map<string, (value: OnboardingNavigation) => void>()
  );
  const updater = useCallback((id: string) => {
    if (!updates.current.has(id))
      updates.current.set(id, (value) =>
        setNavigation((prev) => ({ ...prev, [id]: value }))
      );
    return updates.current.get(id)!;
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (previousIndex.current !== index) heading.current?.focus();
    previousIndex.current = index;
  }, [index]);

  const move = (next: number) => {
    setError('');
    setVisited((previous) => new Set([...previous, entries[next]?.[0]]));
    setIndex(next);
  };
  const advance = async (skip = false) => {
    if (pending.current || !current) return;
    const nav = navigation[current[0]];
    if (!skip && nav?.disabled) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      if (!skip && (await nav?.onNext?.()) === false) return;
      if (!alive.current || !active.current) return;
      if (index === entries.length - 1) onComplete();
      else move(index + 1);
    } catch (error) {
      if (alive.current)
        setError(
          error instanceof Error
            ? error.message
            : 'Could not continue. Please try again.'
        );
    } finally {
      pending.current = false;
      if (alive.current) setBusy(false);
    }
  };

  if (!current)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-5 p-8 text-center">
        <DialogTitle>You're all set</DialogTitle>
        <DialogDescription>
          There are no setup steps for this workspace.
        </DialogDescription>
        <Button onClick={onComplete}>Open workspace</Button>
      </div>
    );
  const [id, step] = current;
  const Icon = step.icon ?? Sparkles;
  const nav = navigation[id];

  return (
    <div className="flex h-full min-h-0 flex-col" aria-busy={busy}>
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 px-5 sm:px-6">
        <span className="text-xs font-medium text-muted-foreground">
          Workspace setup
        </span>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={onCancel}
          className="shrink-0 text-xs text-muted-foreground"
        >
          Set up later
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-7 sm:px-12">
        <motion.div
          key={id}
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0 } : transitions.enterExit}
          className="mx-auto flex max-w-md flex-col items-center pt-4 text-center"
        >
          <div className="mb-5 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/15">
            <Icon className="size-7 stroke-[1.5]" />
          </div>
          <DialogTitle
            ref={heading}
            tabIndex={-1}
            className="pe-0 text-balance text-2xl font-semibold tracking-tight outline-none [font-family:inherit]"
          >
            {step.title}
          </DialogTitle>
          <DialogDescription className="mt-2 max-w-xs text-balance text-[13px] leading-relaxed">
            {step.description ??
              'Make this workspace yours, one step at a time.'}
          </DialogDescription>
        </motion.div>
        <div className="mx-auto mt-7 max-w-sm">
          {entries.map(
            ([stepId, definition], position) =>
              visited.has(stepId) && (
                <div
                  key={stepId}
                  hidden={position !== index}
                  inert={position !== index}
                >
                  <StepBody
                    step={definition}
                    store={store}
                    update={updater(stepId)}
                  />
                </div>
              )
          )}
        </div>
        {error && (
          <p
            role="alert"
            className="mx-auto mt-4 max-w-xl text-center text-sm text-destructive"
          >
            {error}
          </p>
        )}
      </div>
      <footer className="flex shrink-0 items-center gap-2 border-t border-border/70 bg-muted/30 px-5 py-4 sm:px-6">
        <div className="me-auto flex flex-col gap-1.5">
          <span
            aria-label={`Step ${index + 1} of ${entries.length}`}
            className="text-[11px] tabular-nums text-muted-foreground"
          >
            {index + 1} of {entries.length}
          </span>
          <div
            aria-hidden="true"
            className="h-0.5 w-12 overflow-hidden rounded-full bg-primary/15"
          >
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${((index + 1) / entries.length) * 100}%` }}
            />
          </div>
        </div>
        {index > 0 && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => move(index - 1)}
            className="rounded-lg px-4 text-xs"
          >
            Back
          </Button>
        )}
        <div className="flex justify-end gap-2">
          {step.optional && (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => void advance(true)}
              size="sm"
              className="rounded-lg text-xs text-muted-foreground"
            >
              Skip
            </Button>
          )}
          <Button
            size="sm"
            wrap
            disabled={busy || nav?.disabled}
            onClick={() => void advance()}
            className="min-w-24 rounded-lg px-4 text-xs"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
            {nav?.nextLabel ??
              step.nextLabel ??
              (index === entries.length - 1 ? 'Open workspace' : 'Continue')}
          </Button>
        </div>
      </footer>
    </div>
  );
}
