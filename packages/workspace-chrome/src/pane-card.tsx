import { Card, type CardProps } from '@constructive-io/ui/card';

export type PaneCardProps = Omit<CardProps, 'variant' | 'size'> & {
  appearance?: 'body' | 'inset';
};

export function PaneCard({
  appearance = 'body',
  className,
  ...props
}: PaneCardProps) {
  const body = appearance === 'body';
  return (
    <Card
      {...props}
      variant={body ? 'ghost' : 'flat'}
      size="sm"
      className={`min-w-0 shrink-0 gap-3 wrap-anywhere ${body ? 'rounded-none [--card-pad:0rem]' : ''} ${className ?? ''}`}
    />
  );
}
