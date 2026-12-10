'use client';

import { Card, type CardProps } from '@constructive-io/ui/card';
import { transitions, variants } from '@constructive-io/ui';
import { motion, useReducedMotion } from 'motion/react';

const MotionCard = motion.create(function MotionCardRoot({
  cardProps,
  ref,
  style,
}: Pick<CardProps, 'ref' | 'style'> & {
  cardProps: Omit<CardProps, 'ref' | 'style'>;
}) {
  return <Card {...cardProps} ref={ref} style={style} />;
});

export type PaneCardProps = Omit<CardProps, 'variant' | 'size'> & {
  appearance?: 'body' | 'inset';
};

export function PaneCard({
  appearance = 'body',
  className,
  ref,
  style,
  ...props
}: PaneCardProps) {
  const body = appearance === 'body';
  const reduced = useReducedMotion();
  const animated = !body && !reduced;
  return (
    <MotionCard
      ref={ref}
      style={style}
      initial={animated ? variants.fadeSlideUp.initial : false}
      animate={animated ? variants.fadeSlideUp.animate : undefined}
      transition={transitions.enterExit}
      cardProps={{
        ...props,
        variant: body ? 'ghost' : 'flat',
        size: 'sm',
        className: `min-w-0 shrink-0 gap-3 wrap-anywhere ${body ? 'rounded-none [--card-pad:0rem]' : ''} ${className ?? ''}`,
      }}
    />
  );
}
