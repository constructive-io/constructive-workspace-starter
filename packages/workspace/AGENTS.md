# Workspace core

`@constructive-workspace/core` is the layout tree, the store and the extension contract. It has no chrome and no pane of its own.

Read the skill for what you are about to do before you do it. They live in `.agents/skills/` beside this file and ship with the package, so a clone or a copy carries them.

| Doing                                                                         | Skill                  |
| ----------------------------------------------------------------------------- | ---------------------- |
| Adding a package of panes, commands or nodes; an extension that does not load | `workspace-extensions` |
| Reading or changing state; selectors; where a pane keeps data                 | `workspace-state`      |
| Adding or changing a pane or a layout                                         | `workspace-panes`      |
| Followers, the active pane, the target, selection, tabs, links                | `workspace-processes`  |
| Adding a command or a key binding                                             | `workspace-commands`   |
| Adding a node type                                                            | `workspace-nodes`      |
| Bars, pane headers, overlays, the empty state                                 | `workspace-chrome`     |

## Rules for the core

- Nothing is hard-coded: a bar, header or overlay is a registered pane or pane frame, never markup in `<Workspace>`.
- State is immutable JSON and changes only through `store.update`; everything outside the core changes it by running a command.
- Extensions are data returned by `defineExtension`. Importing a module registers nothing, and nothing is compiled or loaded at run time.
- `src/index.ts` has no React at run time; React code is under `src/react` and exported as `@constructive-workspace/core/react`.
- Messages say what is wrong in the user's terms: `There is no pane "x.y".`
- A change to behavior comes with a test. When a skill's instructions stop being true, change the skill in the same commit.
