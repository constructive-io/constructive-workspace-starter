---
name: workspace-processes
description: How panes are processes - pane ids as process ids, the active pane, the target pane, recent order, selection, followers and leaders, links, tabs, and what happens when a pane closes. Use when a pane should show what another pane is doing (an inspector, a preview, a detail view), when a command needs "the active pane" or "where to open this", when adding tabs, or when reading or changing selection.
---

# Processes, followers, target and tabs

Source: `packages/workspace/src/process.ts`. Tests: `src/__tests__/process.test.tsx`. A working example: `examples/hello-pane` (`list.tsx`, `detail.tsx`, the `hello.followers` layout).

## A pane is a process

There is no process table. A pane's `id` is its process id, and what the process is doing is the pane's `context` (see `workspace-state`) and its selection. `processes(state)` lists the content panes this way, and `ps` on the command line prints them.

```
a  hello.list  active  target  followed by detail  selected: apple
b  hello.list
detail  hello.detail  follows active (a)  selected: apple
```

Ids are stable: a pane keeps its id when it is moved, tabbed or split, so anything stored by id stays right.

## recent, active, target

Three fields of the state name content panes. All are **derived** by `settle` (which the store runs after every change, undo and redo) and are never set: a change that writes them is overwritten.

| Field    | What it is                                              | Used for                               |
| -------- | ------------------------------------------------------- | -------------------------------------- |
| `recent` | Content pane ids, last used first                       | The other two, and which tab is shown  |
| `active` | The first in `recent` that is not a follower, or `null` | What `follow: 'active'` followers show |
| `target` | The first in `recent` that is targetable, or `null`     | Where "open as a tab" lands            |

"Used" means focused: `workspace.focus` (which the pane frame runs on mouse down) moves a pane to the front of `recent`. A pane in the frame or the overlay can have the focus, but is never in `recent`, so typing in the command line does not change `active` or `target`.

To change them, change what they are derived from: focus a pane, close one, make one a follower, or change its targetability.

`focus` is not `active`. Focus a follower and `focus` is the follower while `active` stays the pane it shows, which is why a follower does not start showing itself when it is clicked.

### Targetable

A follower is never the target. Else the pane's own `targetable` decides, then its definition's, and it is `true` when neither says.

```ts
definePane({ title: 'Outline', targetable: false, Visual }); // a sidebar: never opened onto
pane('files.editor', { targetable: false }); // this one pane
```

`workspace.targetable <id>` and `workspace.targetable <id> --off` set the pane's own.

## Selection

`state.selection[paneId]` is a list of strings. The pane decides what they name (paths, row ids, node ids). It is kept outside the pane's context so that selecting is not an undo step and any pane can read it.

```tsx
const selection = useSelection(pane.id); // in a component
store.run('workspace.select', { id: pane.id, items: ['a.md'] }); // from a click handler
selectionOf(state, id); // outside React
```

A closed pane's selection is dropped. Selection is not undone and not restored by undo.

## Followers

A pane with `follow` set has no process of its own. It shows its **leader's**.

```ts
type Follow = 'active' | { pane: string };
```

- `'active'`: whichever pane is active at the time. Focus another pane and the follower shows that one.
- `{ pane: id }`: that one pane, whatever is active.

### Writing a pane that can follow

Read the process through `useFollowed` instead of the pane's own props. The pane then works on its own and as a follower, of any pane kind, and the pane it follows needs no code for it.

```tsx
import { useFollowed } from '@constructive-workspace/core/react';

function Detail({ pane }: PaneProps) {
  const { leader, selection } = useFollowed(pane.id);
  if (!leader) return <p>No pane to show.</p>;
  return (
    <p>
      {leader.id}: {selection.join(', ')}
    </p>
  );
}
```

`leader` is the pane itself when it does not follow, so `leader.context` is always "the process this pane shows". It is `undefined` only when the pane follows the active pane and there is none. Check `leader.kind` before reading a kind's context.

Outside React: `followed(state, id)`, `leaderOf(state, id)`, `followersOf(state, id)`.

### Making a follower

```ts
pane('hello.detail', { follow: 'active' }); // in a layout
openPane(store, 'hello.detail', { follow: { pane: 'editor' } }); // in code
```

```
open hello.detail -f active      # on the command line
follow detail                    # an open pane follows the active one
follow detail editor             # ...or one pane
unfollow detail
```

### Rules the store keeps

- A follower is never `active` and never `target`.
- A follower is not followed. Following a follower follows its leader (`follow b d` where `d` follows `a` makes `b` follow `a`), and when a leader becomes a follower, its followers move to its leader.
- A pane does not follow itself, or a pane that follows it: the command refuses.
- When a leader closes, its followers follow `'active'`. Undo brings back the leader and the followers' `{ pane }`.
- Selecting in a follower selects in its leader.

## Links

`pane.link` is the id of the pane that things opened _from_ this pane go to, instead of the target. `routeOf(state, id)` gives the linked pane while it is open, else `state.target`. A link to a closed pane is removed; undo restores it. Links and followers are separate: a pane may have either, both or neither.

```
link outline editor     # what outline opens goes to editor's tabs
link outline            # back to the target
```

## Tabs

A group of tabs is a node, `{ type: 'tabs', children: PaneNode[] }`, anywhere a pane can be in the content. Its children are panes, in the order of the bar.

- **The shown tab is not stored.** It is the child that comes first in `recent`: `shownTab(state, tabs)`. Focus a tab to show it. Close the shown tab and the one used before it shows.
- Tabs left with one child become that pane.
- Only the shown tab is rendered. A hidden tab keeps its context and selection in the state, not its component state.
- Opening a pane beside a tab splits the whole group, never inside it.
- The bar is the extension's registered `tabBar` (see `workspace-chrome`); with none, a group draws the shown tab and no bar.

```ts
tabs(pane('files.editor'), pane('files.editor')); // in a layout
openPane(store, 'files.editor', { tab: true }); // a tab with the target
openPane(store, 'files.editor', { tab: true, from: pane.id }); // ...or with what `from` is linked to
tabsOf(state, id); // the group a pane is in
```

```
open files.editor -t
```

## Closing a pane

`closePane` removes the pane and moves the focus to the pane used before it. `settle` does the rest in the same change, so no listener sees a half-repaired state:

| Closed           | What happens                                     |
| ---------------- | ------------------------------------------------ |
| The active pane  | The next pane in `recent` that is not a follower |
| The target       | The next targetable pane in `recent`, or `null`  |
| A leader         | Its followers follow `'active'`                  |
| A linked-to pane | The link is removed                              |
| The shown tab    | The tab used before it shows                     |
| Any pane         | Its selection is dropped                         |

Undo restores the trees (with each pane's `follow`, `link` and `targetable`) and `recent`, and everything else is derived again.

## When you add to this

- New derived state goes in `settle`, computed from the trees and `recent`. Do not add a field that a command has to remember to update.
- `settle` returns the state it was given when nothing changed. Keep that: selectors compare by identity.
- Per-pane facts (`follow`, `link`, `targetable`) live on the pane node, so they move, save and undo with it.

## Not built yet

Moving a pane into or out of tabs by command or drag, preview tabs that the next preview replaces, focus by direction, and `closeable` / fixed-size flags.
