# Constructive Workspace Starter

An MIT-licensed starter for building your own workspace. Compose dynamic panes into layouts, connect inspectors to the panes they follow, and add app features or flow-based programming tools as plugins. The shell runs locally without a backend or credentials; extensions can bring their own data sources.

## Run the starter

Requires Node.js 24 or later and pnpm 10.

```sh
git clone https://github.com/constructive-io/constructive-workspace-starter.git
cd constructive-workspace-starter
pnpm install --frozen-lockfile
pnpm dev
```

Try these in the command line at the bottom of the workspace:

| Command                  | What to try                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| `layout hello.followers` | Click an item in either list. The detail pane shows the active list's context and selection. |
| `open hello.list --tab`  | Add a tab to the target pane's group. Use `--preview` instead for a replaceable tab.         |
| `layout hello.flow`      | Follow the steps in a sample flow using the inline card stack.                               |

The left sidebar opens the demo panes (Greeting, List, Detail, Cards, Files,
and Flow inspector), and the **Layout** menu switches between the demo layouts.
Use the sidebar toggle or Ctrl/⌘+\ to switch between the labeled sidebar and
the icon rail. The Terminal drawer opens with Ctrl/⌘+J.

## Install published plugins

Six `@constructive-workspace/*` packages are published on npm and ready to compose in `apps/shell`:

| Package                                       | What it provides                                                                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `@constructive-workspace/plugin-constructive` | Named GraphQL APIs (`constructive.apis`), auth sign-in (`constructive.account`), `createConstructiveWorkspace`, and `constructiveOf(store)` |
| `@constructive-workspace/plugin-sheets`       | Spreadsheet grid (`sheets.grid`), table picker (`sheets.tables`), database connection (`sheets.connect`), and `sheets.workspace` layout     |
| `@constructive-workspace/plugin-storage`      | Bucket and file browser (`storage.browser`) with uploads, previews, and drawer inspection                                                   |
| `@constructive-workspace/forms`               | Forms list (`forms.list`), visual form builder (`forms.builder`), publish/share commands, and `forms.workspace` layout                      |
| `@constructive-workspace/assistant`           | Collapsible workspace chat panel (`assistant.panel`, Ctrl/⌘+Shift+A) powered by `agentic-kit` and live page context                         |
| `@constructive-workspace/page-context`        | Companion `PageContextProvider` and plugin context/action registry used by forms and assistant (library package, not an extension)          |

Install whichever packages you need into `apps/shell`:

```sh
pnpm --filter @constructive-workspace/shell add \
  @constructive-workspace/plugin-constructive \
  @constructive-workspace/plugin-sheets \
  @constructive-workspace/plugin-storage \
  @constructive-workspace/forms \
  @constructive-workspace/assistant \
  @constructive-workspace/page-context
```

`@constructive-workspace/vite-plugin` automatically discovers every installed extension package via its `constructive.workspace.extension` entry and includes it in `virtual:workspace-extensions`. `apps/shell/src/index.css` already scans `node_modules/@constructive-workspace/*/dist` for Tailwind utilities, and `apps/shell/vite.config.ts` deduplicates React, core, chrome, page context, and Blocks UI.

If you install `@constructive-workspace/plugin-sheets`, also add `@constructive-io/sheets` to `apps/shell` and import its stylesheet in `apps/shell/src/index.css`:

```css
@import '@constructive-io/sheets/styles.css';
```

### Compose installed plugins in `apps/shell/src/main.tsx`

To wire up Constructive APIs/auth, Forms, Assistant, and Page Context together, swap `createWorkspaceStore` for `createConstructiveWorkspace` and wrap `<WorkspaceProvider>` in `<PageContextProvider>`:

```tsx
import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import extensions from 'virtual:workspace-extensions';

import { PortalRoot } from '@constructive-io/ui/portal';
import { TooltipProvider } from '@constructive-io/ui/tooltip';
import { createAssistantService } from '@constructive-workspace/assistant';
import { WorkspaceDrawerProvider } from '@constructive-workspace/chrome/drawers';
import { initThemeMode } from '@constructive-workspace/chrome/settings';
import {
  Workspace,
  WorkspaceProvider,
} from '@constructive-workspace/core/react';
import {
  createFormsService,
  createInMemoryFormPageAdapter,
} from '@constructive-workspace/forms';
import { PageContextProvider } from '@constructive-workspace/page-context';
import { createConstructiveWorkspace } from '@constructive-workspace/plugin-constructive';

const stopThemeSync = initThemeMode();
const assistantService = createAssistantService();
const formsService = createFormsService({
  adapter: createInMemoryFormPageAdapter(),
});

const { store, dispose } = createConstructiveWorkspace({
  extensions,
  frame: 'terminal.drawer',
  layout: 'sheets.workspace',
  services: {
    assistant: assistantService,
    forms: formsService,
  },
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    stopThemeSync();
    dispose();
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider delay={350}>
      <PageContextProvider className="h-full">
        <WorkspaceProvider store={store}>
          <WorkspaceDrawerProvider>
            <Workspace
              store={store}
              className="h-full flex-col bg-muted/60 font-sans text-foreground [&_[data-workspace-node=content]]:p-2.5 sm:[&_[data-workspace-node=content]]:p-3 [&_[data-workspace-node=content]_[data-workspace-split]]:gap-2.5"
            />
            <PortalRoot />
          </WorkspaceDrawerProvider>
        </WorkspaceProvider>
      </PageContextProvider>
    </TooltipProvider>
  </StrictMode>
);
```

Then run `pnpm dev` and switch between plugin layouts from the **Layout** menu or command line:

- `layout sheets.workspace` — connect a Constructive database and edit tables
- `layout storage.browser` — browse buckets and upload files
- `layout forms.workspace` — list, build, and publish forms
- `layout assistant.workspace` — open the collapsible assistant panel
- `layout constructive.setup` — manage named GraphQL APIs and sign in

## How the workspace fits together

Two design specs explain how the workspace fits together. These public references describe what's implemented in this starter:

- **[Workspace state and pane processes](packages/workspace/README.md#workspace-state-and-pane-processes):** a pane's stable ID, JSON context, and selection are enough to describe its process. Focus, the pane an inspector follows, and the target for opening a new tab need not be the same.
- **[Registered chrome and local extension discovery](packages/workspace/README.md#registered-chrome-and-local-extension-discovery):** panes and shell UI are registered through the same extension contract. The app assembles the installed extensions at build time with Vite, not by loading plugins at runtime.

At build time the Vite plugin generates a module with static imports. The shell passes that module's extension list to `createWorkspaceStore`, chooses a starting frame and layout, then renders `<Workspace>`. The renderer reads the store's tree and resolves pane visuals and chrome through the registry. UI actions run named commands; the store updates the tree and notifies subscribers.

### State and dynamic panes

- **Frame** surrounds the content and has one insertion point for it. The default chrome extension registers the sidebar, top bar, command line, pane headers, tab bar, empty state, and command palette. Applying a layout replaces **content**, not the frame; overlays sit above both.
- **Content** is a tree of panes, row or column splits, and tab groups. Use `open` to add a pane, `move` to regroup it, and `layout` to swap the content tree. The most recently used child is the shown tab. Double-click a preview tab, run `pin`, or edit its context to keep it open.
- **Pane state** lives in JSON context and a selection keyed by pane ID. The store derives **active** (most recently used non-follower) and **target** (most recently used targetable pane) from content recency. A follower can read the active pane or a specific pane by ID without becoming the active process itself. A link instead routes tab opens to a chosen pane.

Use Ctrl/⌘+Alt+Arrow to focus a visible content pane. To move a pane into tabs,
run `move <pane> <destination-pane-or-group>`. To split it out of tabs,
omit the destination: run `move <pane> -d column` for a split below or
`move <pane> -d row` for a split to the right.

### Flow-based programming

In a flow, nodes declare inputs and outputs, and connections pass data from one node's outputs to another's inputs. An extension registers a node type with `defineNode`: its serializable port and property definitions are separate from its typed `run` function. See the [greeting node](examples/hello-pane/src/nodes.ts) for a minimal example. The core registers node types and can run an individual node; it does not ship a graph editor or graph evaluator.

The companion [Constructive Workspace Plugins](https://github.com/constructive-io/constructive-workspace-plugins) repository hosts the published `@constructive-workspace/*` npm packages along with additional source plugins such as [flow graphs](https://github.com/constructive-io/constructive-workspace-plugins/tree/main/plugins/flow-graph), [parameters](https://github.com/constructive-io/constructive-workspace-plugins/tree/main/plugins/parameters), and a [run log](https://github.com/constructive-io/constructive-workspace-plugins/tree/main/plugins/run-log). The starter's own Flow inspector uses sample data to demonstrate navigation; it doesn't execute the flow.

## Write and register a custom plugin

1. Use the [`examples/hello-pane`](examples/hello-pane) package as boilerplate for a new directory under `examples/` or `packages/`. Give your package its own name and repository metadata, and pick a unique extension ID.
2. Replace the example source and tests with your own. In `src/index.ts`, default-export an extension. Here's a minimal entry point for a plugin with one pane and a React component in `prices.tsx`:

   ```ts
   import { lazy } from 'react';
   import {
     API_VERSION,
     defineExtension,
     definePane,
   } from '@constructive-workspace/core';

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

3. Keep the extension entry point in the plugin's `package.json` so Vite can find it:

   ```json
   { "constructive": { "workspace": { "extension": "./src/index.ts" } } }
   ```

4. Add the workspace package to the app: `pnpm --filter @constructive-workspace/shell add @your-scope/pricing --workspace`. Run `pnpm dev` and enter `open pricing.prices`. There is no app-side import to edit.

The component receives `pane`, `focused`, and `store` through its props. Read the pane's typed context from `pane.context`; use commands for mutations. The same plugin can register commands, layouts, frames, and node types. For extension contracts, boilerplate, a typed component example, and authoring skills, see the [core package guide](packages/workspace/README.md).

The shell and examples use [Constructive Blocks](https://constructive-io.github.io/blocks/) (`@constructive-io/ui`) and Tailwind CSS v4. The app loads the theme once in [its stylesheet](apps/shell/src/index.css) and follows the system light/dark setting. To use Tailwind classes in an extension outside the shell's existing sources, add its source directory to that stylesheet with `@source`.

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
or click the labeled peek to return directly to that card;
try writing a draft note before navigating deeper. **Expand result set**
temporarily fills the stack host and returns to the same history.

Extensions can import `ProgressiveCardStack` from
`@constructive-workspace/chrome/progressive-card-stack`. It's an inline,
right-anchored surface, not a modal drawer. Pass ordered `entries` with unique,
stable IDs, a canvas as children, and an `onBack` action. The optional
`useProgressiveCardNavigation()` helper provides `push`, `pop` and `popTo`;
pushing an ID already in the history returns to that entry.
Pass the activating button as the first entry's `opener` (for example, from
`event.currentTarget`) to restore focus when the stack closes, even on browsers
that don't focus buttons on click.

- Position 1 and Position 2 stay full-size if both fit. Peeks use leftover
  space (24 px and 6 px by default); `peek2={0}` disables the secondary edge.
  If both cards cannot fit, Position 1 fills the host and the others are
  concealed. Pass `onPeek={popTo}` to make the labeled primary peek navigable
  by click or keyboard. The thin secondary edge is decorative. The canvas is
  inert while cards are open.
- Configure `peek1`, `peek2`, `gap`, `edgeShadows`, `duration` (seconds), and
  `ease` (cubic Bézier). Motion follows the system's reduced-motion setting.
- Policies resolve from `defaultPolicy` through matching `rules` in listed
  order (by neighboring parent/child ID) to an entry's explicit `policy`.
  Width is fixed, intrinsic to content, or flexible, optionally with min/max.
  The nearest pinned ancestor gets Position 2, subject to available space.
- The active card's resolved `backdrop` defaults to `'none'`. Set `'dim'` to
  shade the stack host or `'viewport-dim'` to shade the entire workspace viewport.
  Both keep focus in the active card and dismiss on a shade click or Escape.
  In Flow inspector, **Normalize records** dims the host; **Preview output**
  dims the viewport.
- Concealed bodies virtualize by default. A bounded `keepAliveLimit`
  (default two concealed entries) keeps the nearest opted-in bodies mounted.
  Stack scroll and values registered through `useProgressiveCardState` are
  restored before exposure. Use stable keys and JSON values for drafts, or
  manage durable data in the extension's own store.

## Open a workspace drawer

Open the **Files** pane (or run `open hello.files`), click **Browse files**,
then select a file. Its details slide in from the right, with the bucket still
usable beside them. **Next file** replaces the top drawer. **All files**,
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

## Start a spreadsheet workspace

Use the sheets preset with the chrome extension and your app's registered
panes. The sheet fills the workspace (or gets most of the width with an optional
file browser beside it). By default, there's no sidebar, workspace toolbar,
command line, or pane header. Neither pane can be closed by default.

```tsx
import extensions from 'virtual:workspace-extensions';
import {
  createSheetsWorkspaceStore,
  SheetsWorkspace,
} from '@constructive-workspace/chrome/sheets';
import { pane } from '@constructive-workspace/core';

const store = createSheetsWorkspaceStore({
  extensions,
  sheet: pane('my-app.spreadsheet'),
  files: pane('my-app.files'), // Omit for a full-width sheet.
});

// Render inside a full-height app root.
root.render(<SheetsWorkspace store={store} />);
```

`SheetsWorkspace` mounts the drawer provider. File actions can import
`useWorkspaceDrawers` and `DrawerSpec` from the same `/sheets` entry point and
push a preview without leaving the sheet. For a stack inside the sheet pane
instead of a workspace overlay, import `ProgressiveCardStack` and
`useProgressiveCardNavigation` from that entry point.

## What is here

| Path                             | What                                                                                                                                                                                                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/workspace`             | `@constructive-workspace/core`: the layout tree, the store, the typed extension contract (`defineExtension`, `definePane`, `defineCommand` with `arg.*`, `defineNode`), the command line (`runLine`, `complete`), and `<Workspace>` with React hooks under `/react` |
| `packages/workspace-chrome`      | The default chrome as an extension. Replace any part of it, or leave it out                                                                                                                                                                                         |
| `packages/vite-plugin-workspace` | Build-time discovery of extensions                                                                                                                                                                                                                                  |
| `examples/hello-pane`            | Example panes, commands, layouts, and a node type                                                                                                                                                                                                                   |
| `examples/terminal-drawer`       | A terminal in a bottom drawer: a hidden frame pane, a key that toggles it, and keys that work only while it is in use                                                                                                                                               |
| `apps/shell`                     | The app                                                                                                                                                                                                                                                             |

## Onboarding and settings

The default chrome includes a blurred setup wizard and a separate, searchable
settings window. Open **Settings** in the toolbar (Ctrl/⌘+,), choose **Open setup**
under General, or run `chrome.onboard`. These are reusable UI, not an inference
provider or credential store. Plugins add their own steps and settings:

```tsx
import { useEffect, useState } from 'react';
import {
  API_VERSION,
  defineExtension,
  type OnboardingStepProps,
} from '@constructive-workspace/core';
import {
  SettingsGroup,
  SettingsRow,
} from '@constructive-workspace/chrome/settings';

function ConnectStep({ setNavigation }: OnboardingStepProps) {
  const [accepted, setAccepted] = useState(false);
  useEffect(() => {
    setNavigation({ disabled: !accepted });
  }, [accepted, setNavigation]);
  return (
    <SettingsGroup>
      <SettingsRow
        title={<label htmlFor="example-ready">Ready to continue</label>}
      >
        <input
          id="example-ready"
          type="checkbox"
          checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)}
        />
      </SettingsRow>
    </SettingsGroup>
  );
}

export default defineExtension({
  id: 'example',
  apiVersion: API_VERSION,
  onboardingSteps: {
    connect: { title: 'Connect your tools', order: 0, Visual: ConnectStep },
  },
  settingsSections: {
    connections: {
      title: 'Connections',
      group: 'Tools',
      keywords: ['providers', 'keys'],
      Visual: () => (
        <SettingsGroup>
          <SettingsRow title="Your connection preferences go here" />
        </SettingsGroup>
      ),
    },
  },
});
```

Steps and sections sort by ascending `order` (default 0), with registration order
breaking ties. Built-in welcome and keyboard steps use -1000 and 1000. A step
can be `optional` (enables Skip) or set `nextLabel`. Its `setNavigation` callback
accepts `{disabled?, nextLabel?, onNext?}`: an async `onNext` is awaited with
duplicate submissions blocked; return `false` to remain on the step, or throw a
user-facing validation error. Visited forms stay mounted when navigating Back
or between sections, and reset when the window closes.

Use `store.run('chrome.settings', {section: 'example.connections'})` to open a
specific section. For custom host wiring, import controlled `OnboardingWizard`
from `@constructive-workspace/chrome/onboarding` or `SettingsWindow` from
`@constructive-workspace/chrome/settings`. Both take `store`, `open`, and
`onOpenChange`; the wizard also takes `onComplete`. They default to the store's
registered contributions, or accept explicit `steps` / `sections` maps.
`SettingsGroup`, `SettingsRow`, and selectable `OnboardingOption` are exported
for plugins to reuse the same quiet, divider-free styling. Default feature icons
are neutral and untiled; the wizard has a centered action above quiet step dots,
without a separate footer bar. Solid color remains reserved for actions and
explicitly colored plugin icon surfaces; selected settings navigation is neutral.

### Automatic icon contrast

Settings sections and onboarding steps accept `iconBackground`, a solid CSS
color such as `#7134c7`, `oklch(...)`, or `var(--provider-accent)`. Chrome picks
white or black for the icon using relative luminance and WCAG contrast—not an
arbitrary brightness cutoff. Plugin authors supply only the background:

```tsx
settingsSections: {
  connections: {
    title: 'Connections',
    icon: Cable,
    iconBackground: 'var(--provider-accent)',
    Visual: ConnectionSettings,
  },
}
```

Custom plugin UI can use the same behavior:

```tsx
import { ContrastSurface } from '@constructive-workspace/chrome/theme';

<ContrastSurface
  background="var(--provider-accent)"
  className="grid size-8 place-items-center rounded-lg"
>
  <Cable aria-hidden="true" className="size-4" />
</ContrastSurface>;
```

The browser resolves CSS variables and modern color syntax, composites alpha
over ancestor background colors, and updates the foreground when ancestor
theme attributes/styles or the system color scheme change. Use solid-color
surfaces; images, gradients, blending, and ancestor opacity are not sampled.
The exported `contrastingForeground([red, green, blue])` helper takes opaque
sRGB bytes and returns the higher-contrast `#ffffff` or `#000000`.

The shell's `--primary-strong` / `--primary-strong-foreground` pair gives the
wizard a deeper Constructive blue with white action labels. These are separate
from `--primary-foreground`, preserving readable labels on brighter surfaces.
Settings uses a neutral `--accent-subtle` selected row (falling back to
`--accent`) and monochrome icons. `createChrome({ about: { name, version } })`
fills Settings → About.

### Browser and native Settings hosts

The default `chrome` extension opens Settings **inside the app**, with a regular
close button. It does not imitate macOS traffic lights. Onboarding stays in the
app with its frosted workspace backdrop.

An Electron host can replace the default extension with `createChrome(options)`:

```tsx
import {
  createChrome,
  type SettingsHost,
} from '@constructive-workspace/chrome';

// `desktop` is a narrow bridge supplied by your own Electron preload.
const settingsHost: SettingsHost = {
  openSettings: (request) => desktop.openSettings(request),
};
const hostChrome = createChrome({ settingsHost: 'native' });
const store = createWorkspaceStore({
  // Replace, rather than append to, the auto-discovered default chrome.
  extensions: extensions.map((extension) =>
    extension.id === 'chrome' ? hostChrome : extension
  ),
  services: { settingsHost },
});
```

The `settingsHost` option defaults to `'in-app'`. In native mode, all
`chrome.settings` entry points (including the keyboard shortcut and section
deep links) call `context.services.settingsHost.openSettings({section?})` instead
of creating an overlay. Native mode without that service is an error.
Unknown sections are rejected before calling the host; errors are not converted
into a fake native-looking dialog. Only the section ID crosses this boundary,
not the store, registered components, credentials, or form drafts.

Render the same content inside the native Settings window with `SettingsPanel`
from `@constructive-workspace/chrome/settings`. It has no Dialog dependency or
custom window controls, and accepts `store`, `initialSection?`, `sections?`, and
`className?`. Wrap it in the usual Workspace/Blocks providers and give its root
a bounded height (for example, `h-dvh`). The native renderer loads the same plugin
contributions and theme as the main renderer; it does **not** serialize a store
through IPC. To request onboarding from that detached renderer, configure its
chrome with:

```tsx
const settingsChrome = createChrome({
  settingsHost: 'native',
  onboardingHost: 'main-window',
});
// Supply this renderer's bridge through its store's services as well.
const settingsServices = {
  settingsHost: {
    openSettings: (request) => desktop.openSettings(request),
    openOnboarding: () => desktop.openMainOnboarding(),
  },
} satisfies { settingsHost: SettingsHost };
```

The Electron host owns real `BrowserWindow` creation, native title-bar controls,
single-window reuse/focus, forwarding section requests to the Settings renderer,
and closing/focusing windows when `openMainOnboarding()` asks the main renderer
to run `chrome.onboard`. Mount/re-key `SettingsPanel` for a new section request;
simply focusing the existing window can preserve its drafts. Keep the bridge
allowlisted, with context isolation and no renderer Node integration. Plugins
remain responsible for their preference storage and cross-window updates.

This starter provides the host contract and standalone UI, **not an Electron
runtime or preload implementation**. No user-agent sniffing, browser popups,
or Electron imports are needed by the web bundle.

The host decides when to show first-run setup and persists completion through
its own storage. `chrome.completeOnboarding` sets only the ephemeral
`transient.chrome.onboardingCompleted` flag and dismisses setup. The plugin owns
credential storage and connection logic: **never put secrets in workspace state,
pane context, transient state, or command arguments**.

## Contributing and license

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks, and where to put changes. The starter is released under the [MIT License](LICENSE); the [bundled fonts](apps/shell/src/fonts/README.md) have their own licenses.
