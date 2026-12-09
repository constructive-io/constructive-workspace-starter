import type { PaneProps } from '@constructive-workspace/core';

export type GreetingContext = { name: string; count: number };

// A pane keeps what it must remember in its context: plain JSON in the
// workspace state, so it is saved, restored and undone with everything else.
export default function Greeting({ pane, store }: PaneProps<GreetingContext>) {
  const { name, count } = pane.context;
  return (
    <div>
      <p>
        Hello, {name}. This pane is <code>{pane.id}</code>.
      </p>
      <button
        type="button"
        onClick={() => store.run('hello.greet', { id: pane.id })}
      >
        Greeted {count} {count === 1 ? 'time' : 'times'}
      </button>
    </div>
  );
}
