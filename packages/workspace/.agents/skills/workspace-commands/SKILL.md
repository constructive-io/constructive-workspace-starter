---
name: workspace-commands
description: How to define and run a workspace command, declare its typed arguments, make it async, run it from a component, bind it to a key, and how the command line reads, completes and explains it. Use when adding a new command, wiring a button or shortcut to an action, calling a host service from a command, or changing how the command line or palette behaves.
---

# Commands

A command is a named, typed action. Buttons, keys, the palette, the command line and other extensions all go through `store.run`, so there is one path to test and one place a change is named.

Source: `packages/workspace/src/args.ts` (arguments), `extension.ts` (`defineCommand`), `store.ts` (`run`), `syntax.ts` and `command-line.ts` (the command line).

## Define one

```ts
import {
  API_VERSION,
  arg,
  defineCommand,
  defineExtension,
  updateNode,
} from '@constructive-workspace/core';

export const currency = defineCommand({
  title: 'Set currency',
  args: {
    code: arg.enum(['USD', 'EUR']),
    id: arg
      .string()
      .optional()
      .describe('The pane; the focused one when left out'),
  },
  run(store, { code, id }) {
    // code: 'USD' | 'EUR', id: string | undefined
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
});

export default defineExtension({
  id: 'pricing',
  apiVersion: API_VERSION,
  commands: { currency },
});
```

It is `pricing.currency`. The `args` are declared once: they type `run`, they are what `store.run` checks, and they are the command line's syntax, help and completion. Never write the argument type by hand.

## Arguments

| Builder                   | `run` gets          | On a command line                              |
| ------------------------- | ------------------- | ---------------------------------------------- |
| `arg.string()`            | `string`            | a word, or `"two words"`                       |
| `arg.number()`            | `number`            | `2`, `-0.5`; anything else is refused          |
| `arg.boolean()`           | `boolean`           | `--pin`, `--no-pin`, `--pin=false`; never bare |
| `arg.enum(['a', 'b'])`    | `'a' \| 'b'`        | one of the words                               |
| `arg.array(arg.string())` | `readonly string[]` | every bare word that is left; declare it last  |
| `arg.json<T>()`           | `T` (any JSON)      | JSON, or text when it is not JSON              |

Each can be followed by:

- `.optional()`: may be left out; `run` gets `undefined`.
- `.default(value)`: may be left out; `run` always has a value.
- `.describe('...')`: shown by `help` and completion.
- `.alias('d')`: `-d` on a command line.
- `.options((store) => [...])`: what Tab and palettes offer. An enum offers its words without it.

## Rules

- **Throw to refuse.** A command that cannot run throws an `Error` whose message says what is wrong in the user's terms. Whoever ran it decides how to show it; the default chrome shows it in the command line.
- **One `store.update` per command**, so one undo step undoes it.
- **`history: false`** on the command documents that it changes nothing worth undoing; pass `{ history: false }` to the `update` too.
- **`internal: true`** hides it from the palette, `help` and completion.
- **Arguments are JSON.** Take a pane id, not a pane.
- **Do not reach around.** A command changes state through `store.update` or by running other commands; it does not touch the DOM.
- **Return or `print` text to say something.** `run` may return a string, and `context.print(line)` adds lines as it goes. `help` does this.

## Async commands and services

A command that reads a file, calls a backend or starts a process is an `async run`. It reaches the outside only through `context.services`, which the host passes to the store, so the command is testable with a fake.

```ts
declare module '@constructive-workspace/core' {
  interface WorkspaceServices {
    files: { read(path: string, signal: AbortSignal): Promise<string> };
  }
}

export const openFile = defineCommand({
  title: 'Open a file',
  args: { path: arg.string() },
  async run(store, { path }, { services, signal, print }) {
    print(`reading ${path}`);
    const text = await services.files.read(path, signal);
    if (signal.aborted) return;
    store.run('workspace.open', { kind: 'files.editor' });
    return `${text.length} characters`;
  },
});

createWorkspaceStore({ extensions, services: { files } });
```

- Check `signal.aborted` after every `await` and before changing state: the user may have moved on.
- State still changes only through `store.update` or `store.run`, after the wait.
- `store.run` of an async command returns a promise; of any other command, the value. The type follows the definition.

## Running

```ts
store.run(currency, { code: 'EUR' }); // by definition: arguments and result are typed
store.run('pricing.currency', { code: 'EUR' }); // by name: checked when it runs
```

Prefer the definition in TypeScript. It must be registered by an extension; the name it runs under is the one it was registered with. Bad arguments throw either way: `"pricing.currency" needs code.`, `code is USD or EUR, not "GBP".`

In a component, from `@constructive-workspace/core/react`:

```tsx
const setCurrency = useCommand(currency); // typed, stable
<button onClick={() => setCurrency({ code: 'EUR' })} />;

const run = useCommand(); // by name

const file = useCommandRun(openFile); // async: follows the run
<button disabled={file.pending} onClick={() => file.run({ path })} />;
{
  file.error?.message ?? file.output;
}
```

`useCommandRun` gives `run`, `stop`, `pending`, `output` and `error`, stops a run that is still going when `run` is called again, and stops it when the component goes away.

## The command line

`runLine(store, text, options?)` runs text the user typed. It resolves with what the commands said and rejects with a `CommandLineError` (`message`, `span` into the text, and `output`: what earlier commands had said).

```
open hello.greeting --direction column; focus greeting
```

- A command is its full name, or its last part when only one command ends that way: `open` for `workspace.open`.
- Bare words are the arguments in the order declared. Every argument also has a flag: `--code EUR`, `--code=EUR`, `-c EUR` with an alias. Camel-case names are also read as `--kebab-case`.
- `;` or a new line separates commands. They run in order; each waits for the one before it, and the line stops at the first that fails.
- `"double"` and `'single'` quotes keep spaces; `\` escapes one character; `#` starts a comment; `--` ends the flags.
- `{"name": "pricing.currency", "args": {"code": "EUR"}}` runs a command written as JSON.
- `|`, `||`, `&&` and `&` are refused, not ignored.

`complete(store, text)` gives what could be typed at the end of the text and where the word being typed starts. `usage(name, command)` and `describeCommand(name, command)` give the help text; `help` and `help <command>` print it. `parseScript(text)` gives the statements and words with their positions, for highlighting.

When building a line in code, write values with `quote(value)`. Better: do not build a line, call `store.run`.

## The core's commands

| Command                            | Arguments                               | Does                                                                                                                                  |
| ---------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `workspace.open`                   | `kind`, `direction?`, `tab?`, `follow?` | Opens a pane beside (`row`) or below (`column`) the one in use; `-t` as a tab with the target; `-f active` or `-f <id>` as a follower |
| `workspace.close`                  | `id?`                                   | Closes a pane; refuses locked and frame panes                                                                                         |
| `workspace.focus`                  | `id`                                    | Focuses a pane                                                                                                                        |
| `workspace.follow`                 | `id`, `leader?`                         | Makes a pane show the active pane's process, or one pane's                                                                            |
| `workspace.unfollow`               | `id`                                    | Gives a pane its own process back                                                                                                     |
| `workspace.targetable`             | `id`, `off?`                            | Lets a pane be the target, or with `--off` never                                                                                      |
| `workspace.link`                   | `id`, `to?`                             | Sends what a pane opens to another pane's tabs; no `to` removes it                                                                    |
| `workspace.select`                 | `id`, `items...`                        | Sets what is selected in a pane (not undone)                                                                                          |
| `workspace.ps`                     |                                         | Lists the panes as processes: active, target, followers, selection                                                                    |
| `workspace.layout`                 | `name`                                  | Replaces the content with a layout                                                                                                    |
| `workspace.frame`                  | `name`                                  | Replaces the chrome with a frame                                                                                                      |
| `workspace.overlay`                | `kind`                                  | Shows a pane above the workspace                                                                                                      |
| `workspace.toggle`                 | `id`, `show?`                           | Shows or hides a pane, split or tabs by id (a drawer); showing focuses it, hiding gives the focus back                                |
| `workspace.keys`                   | `order?`                                | Lists the keys and the path a key takes now; `up` or `down` sets the way keys travel                                                  |
| `workspace.dismiss`                |                                         | Removes the top overlay pane                                                                                                          |
| `workspace.help`                   | `command?`                              | Lists the commands, or explains one                                                                                                   |
| `workspace.undo`, `workspace.redo` |                                         |                                                                                                                                       |

## Keys

```ts
keys: [{ key: 'mod+shift+e', command: 'pricing.currency', args: { code: 'EUR' } }],
```

`mod` is Cmd on macOS and Ctrl elsewhere; `ctrl` is the Control key everywhere. A binding without `mod`, `ctrl` or `alt` is ignored while the user is typing in a field, except `escape`.

### Where a key works

A key travels a path, the way an event bubbles, but through the workspace's own state and not the DOM. The path starts at the pane in use (`focus`, else the active pane):

`selection` (only when something is selected) › `pane` › `tabs` (only when it is in a group) › `region` (`content`, `frame` or `overlay`) › `workspace`

`when` says where a binding works, and the innermost thing it names is its level. With no `when` it is at the workspace level: it works everywhere, and gets the key last.

```ts
keys: [
  { key: 'mod+j', command: 'workspace.toggle', args: { id: 'terminal' } }, // workspace
  { key: 'mod+w', command: 'workspace.close', when: { region: 'content' } }, // region
  { key: 'mod+]', command: 'files.nextTab', when: { tabs: true } }, // tabs
  { key: 'mod+s', command: 'files.save', when: { pane: 'files.editor' } }, // pane
  { key: 'delete', command: 'files.remove', when: { pane: 'files.tree', selection: true } }, // selection
],
```

A pane kind can carry its own: `definePane({ keys: [{ key: 'mod+s', command: 'files.save' }] })` is the same as `when: { pane: '<that kind>' }`.

| What                             | How                                                                                       |
| -------------------------------- | ----------------------------------------------------------------------------------------- |
| The first binding that runs wins | The default. The key stops there and the host's own action for it is prevented            |
| "Not for me"                     | The command calls `context.key?.pass()`; the key goes on as if the binding were not there |
| Run this and the outer ones too  | `propagate: true` on the binding                                                          |
| Stop even a propagating key      | The command calls `context.key?.stopPropagation()`                                        |
| Keep the browser's own action    | `preventDefault: false` on the binding                                                    |
| Prevent it though the key passed | The command calls `context.key?.preventDefault()`                                         |
| Outermost first                  | `workspace.keys down` (state `keyOrder`); `workspace.keys up` is the default              |
| See what a key would do          | `workspace.keys` lists every binding with its level, and the path now                     |

Within one level the binding registered last is tried first. A command that throws counts as having had the key. `context.key` is only set when a key ran the command, and only works before the command's first `await`.

`dispatchKey(store, 'mod+s')` is the whole model and needs no DOM, so tests call it directly; `keyBindings(store, key)` says what a key would reach. `<Workspace>` only turns a keyboard event into that call if the event's default has not already been prevented.

## Testing

```ts
const store = createWorkspaceStore({
  extensions: [pricing],
  layout: 'pricing.compare',
});
store.run(currency, { code: 'EUR', id: 'prices' });
expect(findPane(store.getState(), 'prices')?.context.currency).toBe('EUR');

expect(await runLine(store, 'currency EUR prices')).toBe('');
await expect(runLine(store, 'currency GBP')).rejects.toThrow(
  'code is USD or EUR'
);
```

Test the command line form of a command when its argument order or flags matter to users.
