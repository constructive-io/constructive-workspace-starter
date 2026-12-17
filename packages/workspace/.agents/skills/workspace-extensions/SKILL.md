---
name: workspace-extensions
description: How a workspace extension is defined, discovered and registered. Use when adding a package of panes, commands, layouts, frames or node types to a workspace app, when an extension does not show up, or when deciding where new workspace code belongs.
---

# Workspace extensions

Everything on screen comes from an extension. The core (`@constructive-workspace/core`) has no pane, bar or header of its own; it has a layout tree, a store, and this contract.

## The contract

An extension is the default export of a module. Importing it registers nothing.

```ts
import { API_VERSION, defineExtension } from '@constructive-workspace/core';

export default defineExtension({
  id: 'pricing', // lowercase letters, digits, dashes
  apiVersion: API_VERSION,
  panes: {}, // registered as pricing.<name>
  commands: {}, // registered as pricing.<name>
  layouts: {}, // registered as pricing.<name>
  frames: {}, // registered as pricing.<name>
  onboardingSteps: {}, // ordered setup steps, registered as pricing.<name>
  settingsSections: {}, // settings navigation, registered as pricing.<name>
  nodes: [], // registered as <category>:<name>
  paneFrames: {}, // registered under the bare name
  keys: [],
  empty: 'pricing.start', // the pane shown when no pane is open
});
```

Names are namespaced by the extension id, so two extensions cannot collide. The exceptions are deliberate: `paneFrames` and `empty` use bare names so that a later extension can replace the `default` pane frame or the empty pane.

## How an app finds extensions

1. The package declares its extension module in `package.json`:

   ```json
   { "constructive": { "workspace": { "extension": "./src/index.ts" } } }
   ```

2. The app depends on the package.
3. `@constructive-workspace/vite-plugin` reads the app's `package.json` at build time and generates `virtual:workspace-extensions`, a module of static imports.
4. The app passes that list to `createWorkspaceStore({ extensions })`.

To add an extension to the starter: `pnpm --filter @constructive-workspace/shell add <package>`. Nothing else is edited.

Order matters only for replacement: extensions register in the order of the plugin's `first` option, then `package.json` order. An extension module that lives in the app itself is listed in the plugin's `local` option.

Nothing is compiled, fetched or evaluated at run time. A package ships TypeScript or built JavaScript; the app's bundler handles it.

## Refusals

An extension is taken whole or not at all. It is refused when its `apiVersion` is not the core's, its id is already taken or malformed, a name is malformed, or one of its node types is already registered. Refusals are in `store.registry.refused` as `{ id, reason }`; the app decides how to show them.

## Where code goes

| What                                                | Where                                                        |
| --------------------------------------------------- | ------------------------------------------------------------ |
| A pane, command, layout or node type for one app    | An extension package the app depends on, or a `local` module |
| Something several apps use                          | A package in `constructive-workspace-plugins`                |
| A change to how state, layout or registration works | `packages/workspace` (the core), with a test                 |
| Bars, headers, palettes                             | An extension. Never the core                                 |

## Checks

`pnpm typecheck && pnpm test` from the repo root. Copy `examples/hello-pane` to start a new extension.
