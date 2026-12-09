import type { PaneProps } from '@constructive-workspace/core';
import { useSelection } from '@constructive-workspace/core/react';

export type ListContext = { title: string; items: readonly string[] };

// A pane with a selection. What is selected is kept in the workspace state
// under the pane's id, so any other pane can show it by following this one.
export default function List({ pane, store }: PaneProps<ListContext>) {
  const selection = useSelection(pane.id);
  return (
    <div className="space-y-3 p-2 sm:p-3">
      <h3 className="text-base font-semibold tracking-tight">
        {pane.context.title}
      </h3>
      <ul
        className="divide-y overflow-hidden rounded-lg border bg-background"
        role="listbox"
        aria-label={pane.context.title}
      >
        {pane.context.items.map((item) => (
          <li
            key={item}
            role="option"
            aria-selected={selection.includes(item)}
            className="cursor-pointer px-3 py-2 text-sm transition-colors hover:bg-accent aria-selected:bg-primary/10 aria-selected:font-medium"
            onClick={() =>
              store.run('workspace.select', { id: pane.id, items: [item] })
            }
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
