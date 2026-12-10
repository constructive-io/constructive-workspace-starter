# @constructive-workspace/core

The MIT-licensed workspace model, store, and extension contract. The core entry
point has no React runtime dependency; the renderer and hooks are available
from `@constructive-workspace/core/react`. See the
[starter README](https://github.com/constructive-io/constructive-workspace-starter#run-the-starter)
to run the shell.

## Workspace state and pane processes

The state spec treats each pane as a process, not as a separate record in a
process table or an operating-system process. Moving a pane into a split or
tab group does not change its ID. Its JSON context describes what it is
showing, and the store tracks selection by pane ID.

| Pointer  | What it represents                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------ |
| `focus`  | The pane receiving focus, which can be in the chrome or an inspector.                                  |
| `recent` | Content panes in last-used order. A tab group shows its most recently used child.                      |
| `active` | The first non-follower in `recent`. An inspector following `'active'` does not take over when focused. |
| `target` | The first targetable pane in `recent`. A follower is never targetable.                                 |

A pane can follow `'active'` or pin its source with `{ pane: id }`. In React,
`useFollowed(pane.id)` returns the leader and its selection without the
follower needing to know the leader's pane kind. A **link**, by contrast, is
a destination for tab opens from a pane, ahead of the default target. When a
content pane's leader closes, it goes back to following the active process;
closing a linked destination removes the link.

Use `store.run` or `useCommand` for UI actions. Commands make immutable
changes through `store.update`. Keep independent pane data in `pane.context`,
non-durable shared data in an extension's `transient` state, and visual-only
details in React state. The host can save workspace state without `overlay`
or `transient` and pass the saved data back to `createWorkspaceStore`; the
starter doesn't automatically persist it. See [the state skill](.agents/skills/workspace-state/SKILL.md)
for selectors, undo, and restore behavior.

## Registered chrome and local extension discovery

The chrome spec keeps the renderer generic. A frame tree contains a
`content()` slot; a layout builds the content tree of panes, splits, and tabs
that occupies that slot. Switching one does not replace the other. Overlays
render above both. A frame can contain registered panes for bars and sidebars;
registered pane frames, a tab bar, and an empty pane provide the surrounding
UI. The default chrome is a separate extension, not a dependency of the core.

The registration spec keeps extension contributions explicit and local to
each store. `defineExtension` returns typed data without registering anything
at import time. A package declares its entry point under
`constructive.workspace.extension`. The starter's Vite plugin reads direct
dependencies and dev dependencies, then generates a default export containing
the statically imported extensions as `virtual:workspace-extensions`.
`createWorkspaceStore({ extensions })` builds the registry and exposes
validation failures in `store.registry.refused`. This is build-time discovery,
not runtime downloading or loading arbitrary plugin files.

## Boilerplate and authoring skills

Start with the
[Hello Pane extension](https://github.com/constructive-io/constructive-workspace-starter/tree/main/examples/hello-pane)
for panes, commands, layouts, and a typed computation node;
use the
[terminal example](https://github.com/constructive-io/constructive-workspace-starter/tree/main/examples/terminal-drawer)
for a keyboard-toggled frame pane. A pane visual for the pricing example in the
starter README can be as small as:

```tsx
import type { PaneProps } from '@constructive-workspace/core';

export default function Prices({ pane }: PaneProps<{ currency: string }>) {
  return <p>Prices in {pane.context.currency}</p>;
}
```

The package carries these guides for people and coding agents:

- [Extension registration](.agents/skills/workspace-extensions/SKILL.md)
- [Panes and layouts](.agents/skills/workspace-panes/SKILL.md)
- [Processes, followers, and tabs](.agents/skills/workspace-processes/SKILL.md)
- [Commands and key bindings](.agents/skills/workspace-commands/SKILL.md)
- [Typed nodes](.agents/skills/workspace-nodes/SKILL.md)
- [Chrome](.agents/skills/workspace-chrome/SKILL.md)
