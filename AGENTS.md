# Constructive Workspace Starter

A cloneable workspace shell. Panes, commands, layouts, node types and all chrome are registered by extensions; the core hard-codes none of them.

| Path                             | What                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `packages/workspace`             | `@constructive-workspace/core`: layout tree, store, extension contract, `<Workspace>` |
| `packages/workspace-chrome`      | The default chrome, as an extension                                                   |
| `packages/vite-plugin-workspace` | Finds the extensions an app depends on at build time                                  |
| `examples/hello-pane`            | An example extension to copy                                                          |
| `apps/shell`                     | The app: mounts one workspace                                                         |

Before changing anything, read `packages/workspace/AGENTS.md` and the skill it points to for your task. The skills are in `packages/workspace/.agents/skills/` (also reachable as `.agents/skills/`).

- Before you finish: `pnpm typecheck && pnpm test && pnpm build` from the root.
- TypeScript and TSX only, strict. No `any` in an exported type unless a comment says why.
- New panes and features go in an extension package, not in `apps/shell` and not in the core.
- For right-side overlays, use `useWorkspaceDrawers()` and
  `DrawerSpec<Props>` from `@constructive-workspace/chrome/drawers`. See the
  [typed drawer example](README.md#open-a-workspace-drawer); a hidden frame pane
  such as the terminal drawer is a different pattern.
- This is V2. Do not copy APIs or names from `constructive-desktop` or `constructive-desktop-plugins`.
- Permissive licenses only (MIT, BSD, Apache-2.0, ISC) for any dependency.
