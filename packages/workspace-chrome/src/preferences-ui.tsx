'use client';

import type { ComponentType, ReactNode } from 'react';
import { Button } from '@constructive-io/ui/button';
import { Card } from '@constructive-io/ui/card';
import { Check } from 'lucide-react';

/** A quiet, inset group shared by onboarding and settings forms. */
export function SettingsGroup({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      {title && <h3 className="px-1 text-xs font-semibold">{title}</h3>}
      <Card
        variant="flat"
        className="gap-0 overflow-hidden rounded-xl border-border/70 bg-background py-0"
      >
        <div className="divide-y divide-border/60 px-4 sm:px-5">{children}</div>
      </Card>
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
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/8 text-primary">
          <Icon className="size-4" />
        </span>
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
