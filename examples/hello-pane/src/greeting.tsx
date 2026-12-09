import { Badge } from '@constructive-io/ui/badge';
import { Button } from '@constructive-io/ui/button';
import type { PaneProps } from '@constructive-workspace/core';

export type GreetingContext = { name: string; count: number };

// A pane keeps what it must remember in its context: plain JSON in the
// workspace state, so it is saved, restored and undone with everything else.
export default function Greeting({ pane, store }: PaneProps<GreetingContext>) {
  const { name, count } = pane.context;
  return (
    <div className="m-auto flex flex-col items-center gap-5 px-3 py-6 text-center">
      <Badge
        variant="outline"
        className="border-primary/20 bg-primary/8 px-2.5 py-1 text-info-foreground"
      >
        Hello example
      </Badge>
      <div className="space-y-2">
        <h3 className="text-2xl font-semibold tracking-tight">
          Hello, {name}.
        </h3>
        <p className="text-sm text-muted-foreground">
          This pane is{' '}
          <code className="rounded bg-muted px-1 py-0.5 text-xs">
            {pane.id}
          </code>
          .
        </p>
      </div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => store.run('hello.greet', { id: pane.id })}
      >
        Greeted {count} {count === 1 ? 'time' : 'times'}
      </Button>
    </div>
  );
}
