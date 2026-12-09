import type { PaneProps } from '@constructive-workspace/core';
import { useSelection } from '@constructive-workspace/core/react';

export type ListContext = { title: string; items: readonly string[] };

// A pane with a selection. What is selected is kept in the workspace state
// under the pane's id, so any other pane can show it by following this one.
export default function List({ pane, store }: PaneProps<ListContext>) {
  const selection = useSelection(pane.id);
  return (
    <div>
      <p>{pane.context.title}</p>
      <ul role="listbox" aria-label={pane.context.title}>
        {pane.context.items.map((item) => (
          <li
            key={item}
            role="option"
            aria-selected={selection.includes(item)}
            style={{
              cursor: 'pointer',
              fontWeight: selection.includes(item) ? 700 : 400,
            }}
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
