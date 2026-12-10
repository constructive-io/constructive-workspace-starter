---
name: workspace-panes
description: How to define, register and open a pane, give it typed context, lazy-load it, and choose its frame. Use when adding a new pane or screen to a workspace, changing what a pane remembers, or debugging a pane that does not appear.
---

# Panes

A pane is a React component registered under a name. Source: `packages/workspace/src/extension.ts`; worked example: `examples/hello-pane`.

## Define one

In a layout, set `closeable: false` on a pane to protect it from `workspace.close`. Use `size: fixed(pixels)` to reserve a fixed amount of space in its parent split.

```tsx
// src/prices.tsx
import type { PaneProps } from '@constructive-workspace/core';

export type PricesContext = { currency: string };

export default function Prices({ pane }: PaneProps<PricesContext>) {
  return <p>Prices in {pane.context.currency}</p>;
}
```

```ts
// src/index.ts
import { lazy } from 'react';
import {
  API_VERSION,
  defineExtension,
  definePane,
} from '@constructive-workspace/core';
import type { PricesContext } from './prices.tsx';

export default defineExtension({
  id: 'pricing',
  apiVersion: API_VERSION,
  panes: {
    prices: definePane<PricesContext>({
      title: 'Prices',
      initialContext: { currency: 'USD' },
      Visual: lazy(() => import('./prices.tsx')),
    }),
  },
});
```

The pane is `pricing.prices`. Once the app depends on the package it appears in the top bar, the empty state and `open pricing.prices` with no other edit (see the `workspace-extensions` skill).

## Options

| Option                         | Meaning                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| `title`, `description`, `icon` | Shown by chrome. `icon` is a component taking `className`.                         |
| `Visual`                       | The component. Use `React.lazy` so its code loads when first shown.                |
| `initialContext`               | The context of a newly opened pane.                                                |
| `single`                       | One at a time: opening it again focuses the open one.                              |
| `frame`                        | The registered pane frame around it. Default `'default'`; `'none'` draws no frame. |
| `targetable`                   | `false` for a pane that tabs should not be opened onto: a sidebar, an inspector.   |
| `internal`                     | Hidden from "open a pane" lists. For chrome.                                       |

## Rules

- **Props, not globals.** A `Visual` gets `pane`, `focused` and `store`. Do not import a store singleton; there is none.
- **Context is the pane's memory.** Anything that must survive a reload or an undo goes in `pane.context` as JSON. Change it with a command that calls `updatePane` or `updateNode` (see `hello.greet`). What is selected in the pane goes in the workspace's selection instead (`workspace.select`, `useSelection`), so followers can show it.
- **Change the workspace through commands.** `store.run('workspace.close', { id: pane.id })`, not `store.update` from a click handler.
- **No header in the Visual.** The title bar and close button are the pane frame's. A pane that needs to draw everything sets `frame: 'none'`.
- **A pane may throw.** Each pane has its own error boundary and `Suspense`; a failure shows in that pane only.
- **Fill the space.** The pane body is a flex child that scrolls; do not set a fixed height.

## Opening panes

- By the user: the top bar button, `open pricing.prices`, or `open pricing.prices -d column` to put it below the pane in use, `-t` to open it as a tab with the target, `-f active` to open it as a follower.
- In code: `store.run('workspace.open', { kind: 'pricing.prices' })`, or `openPane(store, kind, { context, direction, id, tab, from, follow })` to pass a context.
- In a layout: `pane('pricing.prices', { context: { currency: 'EUR' }, size: fixed(320) })`. `tabs(pane(...), pane(...))` puts panes in one place.

A pane that shows what another pane is doing (a detail view, a preview, an inspector) is a follower: read `workspace-processes` before writing it.

## Layouts

A layout is a named tree of panes that replaces the content:

```ts
layouts: {
  compare: {
    title: 'Compare',
    build: () =>
      row(pane('pricing.prices'), column(pane('pricing.prices'), pane('hello.greeting'))),
  },
},
```

`layout pricing.compare` on the command line applies it. The frame (bars) stays.

## When a pane does not appear

1. Is the package in the app's `package.json`, and does its own `package.json` have `constructive.workspace.extension`?
2. Is it in `store.registry.refused`? The reason is there.
3. Is the pane `internal`?
4. "There is no pane ..." on screen means saved state names a kind no installed extension registers.

## Testing

Render with `renderToStaticMarkup(<Workspace store={store} />)` or test the command against a store; neither needs a DOM. See `packages/workspace/src/__tests__/render.test.tsx`.
