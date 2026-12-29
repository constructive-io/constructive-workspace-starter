---
name: workspace-chrome
description: How workspace chrome works - top bar, command line, palette, pane header and empty state are registered panes inside a frame. Use when changing, replacing or removing a bar, header or overlay, or adding a new one.
---

# Chrome

The core draws nothing of its own. `<Workspace>` renders three things from state: the frame tree, the content where the frame's `content()` node is, and the overlay above. Bars are panes; the header around a pane is a registered pane frame. The default set is the extension in `packages/workspace-chrome`.

## A frame

A frame is a tree with exactly one `content()`:

```ts
frames: {
  default: {
    title: 'Sidebar, top bar and command line',
    build: () =>
      row(
        pane('chrome.sidebar', { size: 'auto', locked: true }),
        column(
          pane('chrome.topbar', { size: fixed(40), locked: true }),
          content(),
          pane('chrome.commandline', { size: fixed(34), locked: true })
        )
      ),
  },
},
```

The app picks one: `createWorkspaceStore({ frame: 'chrome.default' })`. `frame chrome.bare` on the command line switches at run time; the content is untouched. Switching layout never touches the frame.

## A bar

A bar is a pane with `frame: 'none'`, `single: true`, `internal: true`, placed in a frame with a `fixed` size and `locked: true`. It reads state with `useWorkspace` and acts with `store.run`. A sidebar is the same thing in a `row`.

The default sidebar uses `size: 'auto'` so it can animate its width. It lists
registered non-internal panes using their `title` and optional `icon` and opens
them with `workspace.open`. `chrome.toggleSidebar` (Ctrl/⌘+\) toggles the rail
without changing the frame or content. A frame without a sidebar keeps the
pane launchers in `chrome.topbar`.

## An overlay

`store.run('workspace.overlay', { kind: 'chrome.palette' })` puts a pane above the workspace; `workspace.dismiss` (bound to Escape) removes it. The pane fills the workspace, so it draws its own scrim and box.

## The pane frame

`paneFrames: { default: PaneFrame }` registers the component drawn around every pane that does not say `frame: 'none'`. It gets `pane`, `focused`, `store`, `definition` and `children`. Register another name (`paneFrames: { card: Card }`) and a pane opts in with `frame: 'card'`.

The default frame also marks a pane as `active`, `target` or `follows ...` in its header (see `workspace-processes`).

## The tab bar

`tabBar: TabBar` registers the component drawn around a group of tabs. It gets `tabs` (the group), `shown` (the tab in view), `store` and `children` (the shown pane, already in its pane frame). A tab is shown by focusing its pane: `store.run('workspace.focus', { id })`. The last extension to give a `tabBar` wins; with none, a group draws the shown tab and no bar.

## The empty state

`empty: 'chrome.empty'` names the pane shown where the content is when no pane is open.

## Changing the chrome

| Want                    | Do                                                                         |
| ----------------------- | -------------------------------------------------------------------------- |
| Another top bar         | Register your pane and a frame that uses it; start the app with that frame |
| A different pane header | Register `paneFrames.default` in an extension that comes after chrome      |
| A different tab bar     | Set `tabBar` in an extension that comes after chrome                       |
| A different empty state | Set `empty` in an extension that comes after chrome                        |
| No chrome               | Use `chrome.bare`, or leave the chrome extension out                       |
| A status bar            | Add a pane, and a frame with it below `content()`                          |
| A drawer                | The same, with `hidden: true` on the pane; see below                       |

## Drawers

For right-side drawers that overlay the workspace and stack, use
`useWorkspaceDrawers()` from `@constructive-workspace/chrome/drawers` inside
the shell's `WorkspaceDrawerProvider`. Use this hidden frame pane pattern
instead when the panel should take space in the layout, like the terminal.

A frame drawer is a pane that starts hidden. Any node can have `hidden: true`: it keeps its place and its state, stays mounted, and takes no room. `workspace.toggle` shows it and focuses it, or hides it and gives the focus back to the content. A key opens it (see `workspace-commands`, "Where a key works"). `examples/terminal-drawer` is one to copy:

```ts
frames: {
  drawer: {
    title: 'With a terminal drawer',
    build: () =>
      column(
        pane('chrome.topbar', { size: fixed(40), locked: true }),
        content(),
        pane('terminal.console', { id: 'terminal', frame: 'drawer', size: fixed(220), locked: true, hidden: true }),
        pane('chrome.commandline', { size: fixed(34), locked: true })
      ),
  },
},
keys: [{ key: 'ctrl+`', command: 'workspace.toggle', args: { id: 'terminal' } }],
```

The default chrome's `drawer` frame animates a fixed-height pane in a column without unmounting its contents. Use `frame: 'drawer'` on the pane in the layout to opt in.

Do not add markup to `<Workspace>` or special-case a pane kind in the core. If chrome needs something the tree cannot express, extend the model for every pane.

## Onboarding and settings

The default chrome registers `chrome.onboard` (setup wizard) and
`chrome.settings` (settings window, also Ctrl/⌘+,). Plugins contribute
`onboardingSteps` and `settingsSections` records through `defineExtension`;
their keys are namespaced like panes. Both have `title`, `description?`,
`icon?`, `order?` (ascending, default 0), and `Visual`. Settings sections
also have `group?` and searchable `keywords?`; their Visual receives `{store}`.
Onboarding steps can be `optional` and customize `nextLabel`; their Visual
receives `{store, setNavigation}`. Call `setNavigation` from an effect with
`{disabled?, nextLabel?, onNext?}`. Async `onNext` is awaited; return false
to stay, or throw a user-facing error. Only optional steps offer Skip.

Open a section with `store.run('chrome.settings', {section: 'plugin.models'})`.
`OnboardingWizard` and `SettingsWindow` are also controlled components exported
from `@constructive-workspace/chrome/onboarding` and `/settings`; both receive
`store`, `open`, and `onOpenChange`. The wizard takes `onComplete`, and can
receive an explicit `steps` map; settings accepts `sections` and `initialSection`.
`SettingsGroup`, `SettingsRow`, `SectionHeading`, `SubHeading`, `Segmented`,
and `OnboardingOption` provide reusable form surfaces (`SettingsGroup` accepts
`divided` for hairline row dividers). `SettingsPanel` supports Back/Forward
history (`Cmd/Ctrl+[`, `Cmd/Ctrl+]`, `Alt+ArrowLeft/Right`), search focus
(`Cmd/Ctrl+F`, `Enter` to select and keep the query, `Escape` clears search
before closing and stays in a section's own text field),
`nativeTitleBar`, and `useSettingsNavigationLock`. `initThemeMode` /
`useThemeMode` manage `system | light | dark` appearance, and
`computeSettingsBounds` / `buildSettingsWindowUrl` help Electron hosts size and
address a native Settings `BrowserWindow`. Visited forms stay mounted (hidden
and inert) until the window closes.
Keep default feature icons neutral and untiled.
The wizard centers its main action above quiet dots, without numeric progress or
a separate footer bar. Selected settings navigation is a neutral
`--accent-subtle` row. A section renders its own `SectionHeading`; the panel adds
no intro above it, and `description` is only searched. The About section shows
`createChrome({ about: { name, version } })`.

Both contributions accept `iconBackground?: string`, a solid CSS color or
variable. Explicit settings icon tiles and optional onboarding hero tiles automatically
choose white/black by WCAG contrast. The reusable `ContrastSurface` and
`contrastingForeground` helper export from `@constructive-workspace/chrome/theme`.
Use `<ContrastSurface background="var(--plugin-accent)">` for custom plugin icons
or labels; children inherit the foreground, so do not hard-code their color.
CSS variables, modern colors, theme attribute/style changes, system color-scheme
changes, and alpha over solid ancestor colors are supported. Images, gradients,
blending, and ancestor opacity are not sampled. Settings icons are monochrome
without an `iconBackground`.
The wizard uses `--primary-strong` / `--primary-strong-foreground` (falling back
to the primary pair) for white labels on a sufficiently deep brand-blue action.
Keep its hero mark distinct from feature icons and avoid excess space before
the centered action.

The default Settings surface is an in-app dialog with a regular close button,
never simulated OS traffic lights. A host can replace the default extension with
`createChrome({settingsHost: 'native'})` from
`@constructive-workspace/chrome`. Native mode passes `{section?}` to the host
instead of opening an overlay; all command and shortcut entry points share this
path, using the store's `services.settingsHost.openSettings` adapter. A missing
native service is an error, not an in-app fallback. Replace the auto-discovered
chrome extension, do not register it twice.
`SettingsPanel` from `/settings` renders the same content without a Dialog or
custom OS controls for a real native window. It takes `store`, `sections?`,
`initialSection?`, `className?`, and optional `onClose` (omit for OS controls).
The native host owns window creation, focus/reuse, theme and plugin-state sync,
and forwarding section requests (mount/re-key the panel for a new request).
Onboarding remains in the main app. A detached Settings renderer configures
`createChrome({settingsHost: 'native', onboardingHost: 'main-window'})` and
`services.settingsHost.openOnboarding` to ask its host to focus the main window
and run `chrome.onboard` there. The starter does not ship an Electron
runtime or preload. See the root README for wiring and host responsibilities.

Do not put credentials in pane context, transient state, command arguments, or
core state. The plugin owns form state, validation and secure persistence. The
host owns first-run policy and durable completion; the default completion only
sets `transient.chrome.onboardingCompleted` for this store and dismisses setup.
See the root README's onboarding example.

## Floating window

For a surface that floats above the workspace and can be pinned, dragged freely,
or docked into a Workspace pane, import from
`@constructive-workspace/chrome/floating-window`:

- `createFloatingWindowStore({ storageKey?, defaultMode? })` and
  `useFloatingWindow(store)` manage `'popover' | 'pinned' | 'docked'` state,
  drag offset, drop-zone state, and dock/undock flight transitions.
- `FloatingWindow` renders the draggable floating card with Pin/Unpin, Dock,
  Close, outside-click dismissal (popover only), and right-edge drag-to-dock
  with `FloatingWindowDropZone`.
- `FloatingWindowTrigger` toggles the surface from a toolbar;
  `FloatingWindowDockedControls` undocks a docked pane back into a pinned card.
- `useWorkspaceFloatingPane(floatingStore, workspaceStore, paneKind)` links
  dock/undock directly to `workspace.open` / `workspace.close`.

## Styling

The shell loads Tailwind v4 and the Constructive Blocks theme in `apps/shell/src/index.css`. Use public `@constructive-io/ui` imports, including `@constructive-io/ui/workspace-kit` for surfaces, and semantic Tailwind utilities such as `bg-card` and `text-muted-foreground` instead of fixed colors. Declare Blocks as a dependency of the extension that imports it. When adding a new extension outside the shell's existing Tailwind sources, add its source to the shell's `@source` list so the build generates its utilities. The core handles only the layout and stays unstyled.

Check changes in a browser in both light and dark. Capture the full workspace and the chrome states affected by the change, not just an isolated component.
