'use client';

import {
  useRef,
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Button } from '@constructive-io/ui/button';
import { Check } from 'lucide-react';

/** Top heading for a Settings section with subtle hairline divider. */
export function SectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4 border-b border-border/60 pb-4">
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold tracking-tight text-foreground">
          {title}
        </h3>
        {description && (
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** Sub-section heading inside a Settings section. */
export function SubHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <div>
        <h4 className="text-xs font-medium text-foreground">{title}</h4>
        {description && (
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
};

/** Compact segmented radiogroup control for discrete settings (e.g. System / Light / Dark). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  disabled,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  ariaLabel: string;
  disabled?: boolean;
}) {
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let delta = 0;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') delta = 1;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') delta = -1;
    else return;
    event.preventDefault();
    const enabled = options
      .map((option, index) => (option.disabled ? -1 : index))
      .filter((index) => index >= 0);
    if (enabled.length === 0) return;
    const currentIndex = options.findIndex((option) => option.value === value);
    const position = enabled.indexOf(currentIndex);
    const nextIndex =
      enabled[(position + delta + enabled.length) % enabled.length]!;
    onChange(options[nextIndex]!.value);
    buttonsRef.current[nextIndex]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className="inline-flex items-center rounded-md border border-border/70 bg-muted/40 p-0.5"
    >
      {options.map((option, index) => {
        const active = option.value === value;
        const isDisabled = disabled || option.disabled;
        return (
          <button
            key={option.value}
            ref={(el) => {
              buttonsRef.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            disabled={isDisabled}
            onClick={() => onChange(option.value)}
            className={`inline-flex h-6 items-center gap-1.5 rounded-[5px] px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 ${
              active
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** A quiet group shared by onboarding and settings forms. */
export function SettingsGroup({
  title,
  divided = false,
  children,
}: {
  title?: string;
  divided?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      {title && (
        <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
      )}
      <div className={divided ? 'divide-y divide-border/60' : 'space-y-1'}>
        {children}
      </div>
    </section>
  );
}

export type SettingsRowProps = {
  title: ReactNode;
  description?: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  children?: ReactNode;
};

export function SettingsRow({
  title,
  description,
  icon: Icon,
  children,
}: SettingsRowProps) {
  return (
    <div className="flex min-h-14 min-w-0 flex-wrap items-center gap-3 py-3">
      {Icon && (
        <Icon className="size-5 shrink-0 text-foreground/80 stroke-[1.5]" />
      )}
      <div className="min-w-0 flex-1 text-left">
        <div className="text-[13px] font-medium text-foreground">{title}</div>
        {description && (
          <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            {description}
          </div>
        )}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  );
}

/** Selection semantics stay explicit; providers can use this without copying chrome. */
export function OnboardingOption({
  selected,
  onClick,
  ...props
}: SettingsRowProps & { selected: boolean; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      aria-pressed={selected}
      onClick={onClick}
      className="h-auto w-full justify-start whitespace-normal rounded-xl px-3 hover:bg-muted/60 [&>div]:w-full"
    >
      <SettingsRow {...props}>
        <span
          className={`grid size-5 place-items-center rounded-full ${selected ? 'bg-primary text-primary-foreground' : 'border border-border'}`}
        >
          {selected && <Check className="size-3.5" aria-hidden="true" />}
        </span>
      </SettingsRow>
    </Button>
  );
}

export function ordered<T extends { order?: number }>(
  items: ReadonlyMap<string, T>
): [string, T][] {
  return [...items].sort((a, b) => (a[1].order ?? 0) - (b[1].order ?? 0));
}
