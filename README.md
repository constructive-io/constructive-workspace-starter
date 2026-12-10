# Constructive Workspace Starter

An empty workspace shell to clone and build on. Everything on screen is registered by an extension: panes, layouts, commands, node types, and the chrome itself (top bar, command line, command palette, pane headers, empty state). The core hard-codes none of it.

```sh
pnpm install
pnpm dev
```

Requires Node.js 22.18 or later and pnpm 10.

The shell and its example extensions use [Constructive Blocks](https://constructive-io.github.io/blocks/) (`@constructive-io/ui`) and Tailwind CSS v4. The app loads the theme once in `apps/shell/src/index.css` and follows the system light/dark setting. Use Blocks components and semantic utilities in your extension; if its source sits outside the shell's existing Tailwind sources, add it to that stylesheet with `@source`.

## Add a pane

1. Copy `examples/hello-pane` to a new package and give it a name and an extension id.
2. Define the pane:

   ```ts
   export default defineExtension({
     id: 'pricing',
     apiVersion: API_VERSION,
     panes: {
       prices: definePane<{ currency: string }>({
         title: 'Prices',
         initialContext: { currency: 'USD' },
         Visual: lazy(() => import('./prices.tsx')),
       }),
     },
   });
   ```

3. Add the package to the app: `pnpm --filter @constructive-workspace/shell add @your-scope/pricing --workspace`.

The pane is now in the top bar, the empty state and the command line (`open pricing.prices`). You don't need to register it in the app's TypeScript: a Vite plugin reads `package.json` at build time and imports every dependency that declares

```json
{ "constructive": { "workspace": { "extension": "./src/index.ts" } } }
```

## Use Blocks cards in a pane

Open `hello.cards` from the toolbar or command line to see a pane body, metric
tiles, and a list built with the Blocks card slots.

- Import `PaneCard` from `@constructive-workspace/chrome/pane-card`. Use the default
  appearance for a card that **is** the pane body: the default frame already
  provides the edge, background, title bar, padding, and vertical scrolling.
- Use `appearance="inset"` for discrete cards **within** the body. It gives
  each card a quiet outline and compact padding, without a second shadow.
- Keep importing `CardHeader`, `CardContent`, and `CardFooter` from
  `@constructive-io/ui/card`. The slots share the card's padding. Let ordinary
  content scroll with the pane; wrap intrinsically wide content (such as a
  table) in its own horizontal scroller. Use container queries when a layout
  depends on pane width rather than browser width.

If your app doesn't already scan the chrome package, add its `src` directory
to the Tailwind `@source` list.

## Inspect a flow with Progressive Card Stack

Open **Flow inspector** from the pane launcher or run `layout hello.flow`.
Select **Receive events**, then follow the next steps. The two newest
inspectors share the canvas, two older edges peek out, and deeper cards stay
in history without taking space. Use **Back** or Escape to retrace the flow,
or click a peek to return directly to that card;
try writing a draft note before navigating deeper. **Expand result set**
temporarily fills the stack host and returns to the same history.

Extensions can import `ProgressiveCardStack` from
`@constructive-workspace/chrome/progressive-card-stack`. It's an inline,
right-anchored surface, not a modal drawer. Pass ordered `entries` with unique,
stable IDs, a canvas as children, and an `onBack` action. The optional
`useProgressiveCardNavigation()` helper provides `push`, `pop` and `popTo`;
pushing an ID already in the history returns to that entry.

- Position 1 and Position 2 stay full-size if both fit. Peeks use leftover
  space (24 px and 6 px by default); `peek2={0}` disables the secondary edge.
  If both cards cannot fit, Position 1 fills the host and the others are
  concealed. Pass `onPeek={popTo}` to make exposed peeks navigable by click or
  keyboard; otherwise they're decorative. The canvas is inert while cards are open.
- Configure `peek1`, `peek2`, `gap`, `edgeShadows`, `duration` (seconds), and
  `ease` (cubic Bézier). Motion follows the system's reduced-motion setting.
- Policies resolve from `defaultPolicy` through matching `rules` in listed
  order (by neighboring parent/child ID) to an entry's explicit `policy`.
  Width is fixed, intrinsic to content, or flexible, optionally with min/max.
  The nearest pinned ancestor gets Position 2, subject to available space.
- Concealed bodies virtualize by default. A bounded `keepAliveLimit`
  (default two concealed entries) keeps the nearest opted-in bodies mounted.
  Stack scroll and values registered through `useProgressiveCardState` are
  restored before exposure. Use stable keys and JSON values for drafts, or
  manage durable data in the extension's own store.

## Open a workspace drawer

Open the **Files** pane (or run `open hello.files`), click **Browse files**,
then select a file. Its details slide in from the right, leaving the bucket's
edge visible behind it. **Next file** replaces the top drawer. **All files**,
the close button, or Escape pops it; clicking the backdrop closes the stack.
On narrow screens the active drawer fills the viewport.

The shell mounts `WorkspaceDrawerProvider` once around the workspace. Panes
and other React plugin UI can use its typed API:

```tsx
import { Button } from '@constructive-io/ui/button';
import {
  useWorkspaceDrawers,
  type DrawerInjectedProps,
  type DrawerSpec,
} from '@constructive-workspace/chrome/drawers';

type DetailsProps = { fileName: string };

function Details({ fileName, card }: DetailsProps & DrawerInjectedProps) {
  return <Button onClick={card.close}>Done with {fileName}</Button>;
}

function FileAction({ fileName }: DetailsProps) {
  const drawers = useWorkspaceDrawers();
  const details: DrawerSpec<DetailsProps> = {
    id: 'my-plugin.file-details',
    title: fileName,
    Component: Details,
    props: { fileName },
  };
  return <Button onClick={() => drawers.push(details)}>Inspect file</Button>;
}
```

Use `pop()` to go back, `replaceTop(spec)` to switch the current drawer
without adding a level, or `clear()` to close the stack. A drawer's injected
`card.push(spec)` opens a child from that drawer. Namespace IDs by plugin.
Drawer state is local to the provider, not persisted in workspace state.
Use the card stack for navigation between drawers; the same provider also
hosts Blocks' `SheetStackProvider` for plugins that render nested Sheets.

## What is here

| Path                             | What                                                                                                                                                                                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/workspace`             | `@constructive-workspace/core`: the layout tree, the store, the typed extension contract (`defineExtension`, `definePane`, `defineCommand` with `arg.*`, `defineNode`), the command line (`runLine`, `complete`), and `<Workspace>` with React hooks under `/react` |
| `packages/workspace-chrome`      | The default chrome as an extension. Replace any part of it, or leave it out                                                                                                                                                                                         |
| `packages/vite-plugin-workspace` | Build-time discovery of extensions                                                                                                                                                                                                                                  |
| `examples/hello-pane`            | Example panes, commands, layouts, and a node type                                                                                                                                                                                                                   |
| `examples/terminal-drawer`       | A terminal in a bottom drawer: a hidden frame pane, a key that toggles it, and keys that work only while it is in use                                                                                                                                               |
| `apps/shell`                     | The app                                                                                                                                                                                                                                                             |

## For agents and for people

How state works, how to add panes, commands and node types, and how the chrome is built are documented as agent skills inside the core, in `packages/workspace/.agents/skills/`, so that every clone and copy carries them. Start at [`AGENTS.md`](AGENTS.md).

## Checks

```sh
pnpm typecheck
pnpm test
pnpm build
```

For changes to the UI, also run `pnpm dev` and review full-window browser screenshots in both themes. Check the default layout, command palette (Ctrl/⌘+K), tabs (`open hello.list --tab`), and terminal drawer (press Ctrl and the backtick key).

Use `open hello.list --preview` to open a replaceable tab. Double-click its tab, run `pin`, or edit its pane context to keep it open. Use Ctrl/⌘+Alt+Arrow to focus another visible content pane. Use `move <pane> <destination-pane-or-group>` to move a pane into tabs, or `move <pane> -d column` to move it out below the remaining tabs (omit `-d column` to put it to their right).

## Related

- [constructive-workspace-plugins](https://github.com/constructive-io/constructive-workspace-plugins): panes and plugins for this shell.
