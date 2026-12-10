# Contributing

This is a pnpm workspace. Use Node.js 22.18 or later and pnpm 10, then run
`pnpm install --frozen-lockfile` from the repository root. Start the example
shell with `pnpm dev`; it does not require an account or backend.

## Where changes go

- Put new panes, commands, layouts, and node types in extension packages.
  Start with [the Hello Pane example](examples/hello-pane) and the
  [core's authoring guides](packages/workspace/README.md#boilerplate-and-authoring-skills).
- Change the model, store, registration, or renderer in [the core](packages/workspace).
  Add a test when changing behavior.
- Change the default shell UI in [the chrome extension](packages/workspace-chrome).
  Keep the [app](apps/shell) focused on wiring extensions together.

Use permissively licensed dependencies (MIT, BSD, Apache-2.0, or ISC).
Keep credentials, local environment files, and generated output out of commits.

## Before opening a pull request

From the repository root, run the same checks as CI:

```sh
pnpm typecheck
pnpm test
pnpm build
```

Use `pnpm exec prettier --check <changed files>` to check formatting. For UI
changes, review the affected surface in both themes using `pnpm dev`. For
changes to the shell, also check the default layout, command palette (Ctrl/⌘+K),
tabs (`open hello.list --tab`), and terminal drawer (Ctrl and the backtick key).
In the pull request, explain what changed and how you verified it.
