'use client';

import { Card, type CardProps } from '@constructive-io/ui/card';
import { transitions, variants } from '@constructive-io/ui';
import { useAnimate, useReducedMotion } from 'motion/react';
import { useImperativeHandle, useLayoutEffect } from 'react';

export type PaneCardProps = Omit<CardProps, 'variant' | 'size'> & {
  appearance?: 'body' | 'inset';
};

export function PaneCard({
  appearance = 'body',
  className,
  ref,
  ...props
}: PaneCardProps) {
  const body = appearance === 'body';
  const reduced = useReducedMotion();
  const [scope, animate] = useAnimate<HTMLDivElement>();
  useImperativeHandle(ref, () => scope.current, [scope]);
  useLayoutEffect(() => {
    if (body || reduced || !scope.current) return;
    const { initial, animate: visible } = variants.fadeSlideUp;
    const controls = animate(
      scope.current,
      {
        opacity: [initial.opacity, visible.opacity],
        y: [initial.y, visible.y],
      },
      transitions.enterExit
    );
    return () => controls.cancel();
  }, [animate, body, reduced, scope]);
  return (
    <Card
      {...props}
      ref={scope}
      variant={body ? 'ghost' : 'flat'}
      size="sm"
      className={`min-w-0 shrink-0 gap-3 wrap-anywhere ${body ? 'rounded-none [--card-pad:0rem]' : ''} ${className ?? ''}`}
    />
  );
}
