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
import { ContrastSurface } from './theme.tsx';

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
        className="fixed left-[50dvw] top-[50dvh] h-[min(540px,calc(100dvh-3rem))] max-w-[min(38rem,calc(100dvw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border-0 bg-card shadow-2xl outline-none [font-family:system-ui,sans-serif]"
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
      <div className="flex h-12 shrink-0 items-center justify-end px-5 sm:px-6">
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
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-4 sm:px-12">
        <motion.div
          key={id}
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0 } : transitions.enterExit}
          className="mx-auto flex max-w-md flex-col items-center pt-4 text-center"
        >
          {step.iconBackground ? (
            <ContrastSurface
              background={step.iconBackground}
              className="mb-5 grid size-14 shrink-0 place-items-center rounded-2xl"
            >
              <Icon className="size-7 stroke-[1.5]" />
            </ContrastSurface>
          ) : (
            <div className="mb-5 grid size-14 shrink-0 place-items-center text-foreground">
              <Icon className="size-11 stroke-[1.25]" />
            </div>
          )}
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
      <footer className="shrink-0 px-4 pb-7 pt-5 sm:px-8">
        <div className="grid grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2">
          <div className="justify-self-end">
            {index > 0 && (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => move(index - 1)}
                className="rounded-lg px-2 text-xs text-muted-foreground"
              >
                Back
              </Button>
            )}
          </div>
          <Button
            size="sm"
            wrap
            disabled={busy || nav?.disabled}
            onClick={() => void advance()}
            className="min-h-9 min-w-28 max-w-[50dvw] rounded-lg bg-[var(--primary-strong,var(--primary))] px-5 text-xs text-[color:var(--primary-strong-foreground,var(--primary-foreground))] hover:bg-[color-mix(in_oklab,var(--primary-strong,var(--primary)),black_8%)]"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
            {nav?.nextLabel ??
              step.nextLabel ??
              (index === entries.length - 1 ? 'Open workspace' : 'Continue')}
          </Button>
          <div className="justify-self-start">
            {step.optional && (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => void advance(true)}
                size="sm"
                className="rounded-lg px-2 text-xs text-muted-foreground"
              >
                Skip
              </Button>
            )}
          </div>
        </div>
        <div
          role="status"
          aria-label={`Step ${index + 1} of ${entries.length}`}
          className="mt-4 flex flex-wrap justify-center gap-1.5"
        >
          {entries.map(([stepId], position) => (
            <span
              key={stepId}
              aria-hidden="true"
              className={`size-1.5 rounded-full forced-colors:border forced-colors:border-[CanvasText] forced-colors:[forced-color-adjust:none] ${position === index ? 'bg-primary forced-colors:bg-[CanvasText]' : 'bg-muted-foreground/25 forced-colors:bg-[Canvas]'}`}
            />
          ))}
        </div>
      </footer>
    </div>
  );
}
