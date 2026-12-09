import type { PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';

// A pane that shows a process: its own, or its leader's when it follows.
// It knows nothing about the pane it follows. `useFollowed` gives it that
// pane and what is selected there, whatever kind of pane it is.
export default function Detail({ pane }: PaneProps) {
  const { leader, selection } = useFollowed(pane.id);
  if (!leader)
    return <p className="p-2 text-muted-foreground">No pane to show.</p>;
  if (leader.id === pane.id)
    return (
      <p className="p-2 text-muted-foreground">
        Following nothing. Run: <code>follow {pane.id}</code>
      </p>
    );
  return (
    <dl
      data-detail-of={leader.id}
      className="grid gap-1 p-2 text-sm sm:p-3 [&_dt]:text-xs [&_dt]:font-medium [&_dt]:text-muted-foreground"
    >
      <dt>Showing</dt>
      <dd className="mb-3">
        <code className="rounded bg-muted px-1 py-0.5 text-xs">
          {leader.id}
        </code>{' '}
        ({leader.kind})
      </dd>
      <dt>Selected there</dt>
      <dd className="mb-3" data-detail-selection="">
        {selection.join(', ') || 'nothing'}
      </dd>
      <dt>Its context</dt>
      <dd className="overflow-auto rounded-lg border bg-muted/60 p-2">
        <code className="text-xs">{JSON.stringify(leader.context)}</code>
      </dd>
    </dl>
  );
}
