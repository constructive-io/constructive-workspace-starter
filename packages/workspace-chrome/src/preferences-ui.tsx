'use client';

import type { ComponentType, ReactNode } from 'react';
import { Button } from '@constructive-io/ui/button';
import { Check } from 'lucide-react';

/** A quiet, divider-free group shared by onboarding and settings forms. */
export function SettingsGroup({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      {title && (
        <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
      )}
      <div className="space-y-1">{children}</div>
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
