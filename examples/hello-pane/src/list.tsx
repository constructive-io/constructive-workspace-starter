import { CardContent, CardHeader, CardTitle } from '@constructive-io/ui/card';
import { PaneCard } from '@constructive-workspace/chrome/pane-card';
import type { PaneProps } from '@constructive-workspace/core';
import { useSelection } from '@constructive-workspace/core/react';

export type ListContext = { title: string; items: readonly string[] };

// A pane with a selection. What is selected is kept in the workspace state
// under the pane's id, so any other pane can show it by following this one.
export default function List({ pane, store }: PaneProps<ListContext>) {
  const selection = useSelection(pane.id);
  return (
    <PaneCard>
      <CardHeader>
        <CardTitle>
          <h3>{pane.context.title}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul
          className="divide-y border-y"
          role="listbox"
          aria-label={pane.context.title}
        >
          {pane.context.items.map((item) => (
            <li
              key={item}
              role="option"
              aria-selected={selection.includes(item)}
              className="cursor-pointer px-2.5 py-2 text-sm transition-colors hover:bg-accent aria-selected:bg-primary/10 aria-selected:font-medium"
              onClick={() =>
                store.run('workspace.select', { id: pane.id, items: [item] })
              }
            >
              {item}
            </li>
          ))}
        </ul>
      </CardContent>
    </PaneCard>
  );
}
