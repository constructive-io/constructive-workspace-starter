---
name: workspace-nodes
description: How to define and register a node type with typed inputs, outputs and props. Use when adding a computation node to a workspace extension or reading node type definitions.
---

# Node types

A node type is a definition (plain data) plus the function that computes it. Source: `packages/workspace/src/nodes.ts`.

```ts
import { defineNode } from '@constructive-workspace/core';

export const tax = defineNode({
  definition: {
    category: 'pricing',
    name: 'tax',
    description: 'Adds tax to an amount.',
    inputs: [
      { name: 'amount', type: 'number' },
      { name: 'label', type: 'string', optional: true },
    ],
    outputs: [{ name: 'value', type: 'number' }],
    props: [{ name: 'rate', type: 'number', default: 0.2 }],
  },
  run: ({ amount }, { rate }) => ({ value: amount * (1 + rate) }),
});
```

Register it in the extension: `nodes: [tax]`. Its id is `pricing:tax` (`nodeTypeId(definition)`).

## What the types give you

`run`'s arguments and result are inferred from the definition: `amount` is `number`, `label` is `string | undefined`, `rate` is `number`, and returning anything but `{ value: number }` is a type error. There is nothing to annotate. Port types are `number`, `string`, `boolean` and `json`.

## Rules

- **The definition is data.** No functions or components in it: it can be listed, saved and documented without running an implementation.
- **`run` is pure.** Same inputs and props, same outputs; no state, no I/O.
- **A category and a name are letters, digits, `-` or `_`.** The id is global: an extension whose node type is already registered is refused whole.
- **A prop with no value uses its `default`.** `runNode(tax, { amount: 100 })` applies defaults.

## What the scaffold does not have yet

The registry holds node types (`store.registry.nodes`); there is no graph editor pane or graph evaluator in the core. Those are extensions that read the registry.
