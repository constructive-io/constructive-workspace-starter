import { lazy } from 'react';

import {
  API_VERSION,
  column,
  content,
  defineCommand,
  defineExtension,
  definePane,
  fixed,
  pane,
  setTransient,
} from '@constructive-workspace/core';

// The id of the drawer in the frame below. Keys and commands name it.
export const DRAWER = 'terminal';

export default defineExtension({
  id: 'terminal',
  apiVersion: API_VERSION,
  panes: {
    // Registered as `terminal.console`.
    console: definePane({
      title: 'Terminal',
      description: 'Runs workspace commands',
      single: true,
      internal: true,
      targetable: false,
      Visual: lazy(() => import('./terminal.tsx')),
      // These work only while the terminal is the pane in use. They are at
      // the pane level, so they get the key before the workspace's own
      // bindings: Escape closes the drawer here and dismisses the palette
      // everywhere else.
      keys: [
        { key: 'mod+l', command: 'terminal.clear' },
        {
          key: 'escape',
          command: 'workspace.toggle',
          args: { id: DRAWER, show: false },
        },
      ],
    }),
  },
  commands: {
    clear: defineCommand({
      title: 'Clear the terminal',
      history: false,
      run: (store) => setTransient(store, 'terminal', {}),
    }),
  },
  frames: {
    // The default chrome with a drawer between the content and the command
    // line. The drawer is a pane of the frame that starts hidden.
    drawer: {
      title: 'Top bar, terminal drawer and command line',
      build: () =>
        column(
          pane('chrome.topbar', { size: fixed(40), locked: true }),
          content(),
          pane('terminal.console', {
            id: DRAWER,
            frame: 'drawer',
            size: fixed(220),
            locked: true,
            hidden: true,
          }),
          pane('chrome.commandline', { size: fixed(34), locked: true })
        ),
    },
  },
  // At the workspace level: they open the drawer from anywhere.
  keys: [
    { key: 'ctrl+`', command: 'workspace.toggle', args: { id: DRAWER } },
    { key: 'mod+j', command: 'workspace.toggle', args: { id: DRAWER } },
  ],
});
