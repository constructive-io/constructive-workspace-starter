---
name: workspace-commands
description: How to define and run a workspace command, declare its arguments, bind it to a key, and report errors. Use when adding a new command, wiring a button or shortcut to an action, or changing how the command line or palette behaves.
---

# Commands

A command is a named, typed change to the workspace. Buttons, keys, the palette, the command line and other extensions all go through `store.run(name, args)`, so there is one path to test and one place a change is named.

> This is the base contract the scaffold ships. The typed command language (argument parsing, help, completion, effects) builds on it; when that lands, prefer its helpers and keep this skill in step.

## Define one

```ts
import {
  API_VERSION,
  defineCommand,
  defineExtension,
  updateNode,
} from '@constructive-workspace/core';

export default defineExtension({
  id: 'pricing',
  apiVersion: API_VERSION,
  commands: {
    currency: defineCommand<{ code: string; id?: string }>({
      title: 'Set currency',
      params: {
        code: { type: 'string', required: true, options: () => ['USD', 'EUR'] },
        id: {
          type: 'string',
          description: 'The pane; the focused one when left out',
        },
      },
      run(store, { code, id }) {
        const target = id ?? store.getState().focus;
        if (!target) throw new Error('Set currency needs a pane.');
        store.update((state) => ({
          ...state,
          content: updateNode(state.content, target, (node) =>
            node.type === 'pane'
              ? { ...node, context: { ...node.context, currency: code } }
              : node
          ) as typeof state.content,
        }));
      },
    }),
  },
});
```

It is `pricing.currency`. `params` must have one entry per key of the argument type; their order is the order of bare words on the command line.

## Rules

- **Throw to refuse.** A command that cannot run throws an `Error` whose message says what is wrong in the user's terms. Whoever ran it decides how to show it; the default chrome shows it in the command line.
- **One `store.update` per command**, so one undo step undoes it.
- **`history: false`** on the command documents that it changes nothing worth undoing; pass `{ history: false }` to the `update` too.
- **`internal: true`** hides it from the palette.
- **Arguments are JSON.** Take a pane id, not a pane.
- **Do not reach around.** A command changes state through `store.update` or by running other commands; it does not touch the DOM.

## The core's commands

| Command                            | Arguments            | Does                                                            |
| ---------------------------------- | -------------------- | --------------------------------------------------------------- |
| `workspace.open`                   | `kind`, `direction?` | Opens a pane beside (`row`) or below (`column`) the focused one |
| `workspace.close`                  | `id?`                | Closes a pane; refuses locked and frame panes                   |
| `workspace.focus`                  | `id`                 | Focuses a pane                                                  |
| `workspace.layout`                 | `name`               | Replaces the content with a layout                              |
| `workspace.frame`                  | `name`               | Replaces the chrome with a frame                                |
| `workspace.overlay`                | `kind`               | Shows a pane above the workspace                                |
| `workspace.dismiss`                |                      | Removes the top overlay pane                                    |
| `workspace.undo`, `workspace.redo` |                      |                                                                 |

## Running

```ts
store.run('pricing.currency', { code: 'EUR' }); // anywhere

const run = useCommand(); // in a component
run('workspace.undo');
```

On the default command line: `pricing.currency EUR`, `currency code=EUR`, or just `currency EUR` when no other command ends in `.currency`.

## Keys

```ts
keys: [{ key: 'mod+shift+e', command: 'pricing.currency', args: { code: 'EUR' } }],
```

`mod` is Cmd on macOS and Ctrl elsewhere. A binding without `mod` or `alt` is ignored while the user is typing in a field, except `escape`.

## Testing

```ts
const store = createWorkspaceStore({
  extensions: [pricing],
  layout: 'pricing.compare',
});
store.run('pricing.currency', { code: 'EUR', id: 'prices' });
expect(findPane(store.getState(), 'prices')?.context.currency).toBe('EUR');
```
