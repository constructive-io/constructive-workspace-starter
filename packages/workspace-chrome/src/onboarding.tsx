'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, LoaderCircle, Sparkles } from 'lucide-react';
import { transitions } from '@constructive-io/ui';
import { Button } from '@constructive-io/ui/button';
import {
  Dialog,
  DialogDescription,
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
      <DialogPopup
        ref={popup}
        initialFocus={() =>
          popup.current?.querySelector<HTMLElement>(
            '[data-slot="dialog-title"]'
          )
        }
        showCloseButton={false}
        bottomStickOnMobile={false}
        className="fixed left-[50dvw] top-[50dvh] h-[min(680px,84dvh)] max-w-[min(56rem,calc(100dvw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-3xl bg-background shadow-2xl"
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
      <div className="flex min-h-14 shrink-0 items-center justify-between gap-3 px-5 py-2 sm:px-8">
        <span className="min-w-0 text-[10px] font-medium tracking-wide text-muted-foreground sm:text-xs">
          WELCOME TO YOUR WORKSPACE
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
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 sm:px-12">
        <motion.div
          key={id}
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0 } : transitions.enterExit}
          className="mx-auto flex max-w-xl flex-col items-center pt-4 text-center sm:pt-6"
        >
          <div className="mb-5 grid size-16 place-items-center rounded-[20px] border border-border/60 bg-muted/60 shadow-sm">
            <Icon className="size-7 text-foreground" />
          </div>
          <DialogTitle
            ref={heading}
            tabIndex={-1}
            className="pe-0 text-balance text-3xl font-semibold tracking-tight outline-none sm:text-[38px] sm:leading-tight"
          >
            {step.title}
          </DialogTitle>
          <DialogDescription className="mt-3 max-w-md text-balance text-sm leading-relaxed sm:text-base">
            {step.description ??
              'Make this workspace yours, one step at a time.'}
          </DialogDescription>
        </motion.div>
        <div className="mx-auto mt-8 max-w-xl">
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
      <footer className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 px-5 pb-6 pt-3 sm:px-8 sm:pb-7">
        <div>
          {index > 0 && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => move(index - 1)}
              className="rounded-xl"
            >
              <ArrowLeft className="size-4" />
              <span className="hidden sm:inline">Back</span>
            </Button>
          )}
        </div>
        <div
          aria-label={`Step ${index + 1} of ${entries.length}`}
          className="flex items-center gap-1.5"
        >
          {entries.map(([stepId], position) => (
            <span
              key={stepId}
              aria-hidden="true"
              className={`h-1.5 rounded-full transition-[width] motion-reduce:transition-none ${position === index ? 'w-5 bg-foreground' : 'w-1.5 bg-foreground/20'}`}
            />
          ))}
        </div>
        <div className="flex justify-end gap-2">
          {step.optional && (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => void advance(true)}
              className="rounded-xl text-muted-foreground"
            >
              Skip
            </Button>
          )}
          <Button
            disabled={busy || nav?.disabled}
            onClick={() => void advance()}
            className="rounded-xl bg-foreground px-4 text-background hover:bg-foreground/90 sm:px-5"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
            {nav?.nextLabel ??
              step.nextLabel ??
              (index === entries.length - 1 ? 'Open workspace' : 'Continue')}
            {!busy && <ArrowRight className="size-4" />}
          </Button>
        </div>
      </footer>
    </div>
  );
}
