import {
  API_VERSION,
  column,
  content,
  defineExtension,
  fixed,
  pane,
} from '@constructive-workspace/core';

import { PaneFrame, TabBar, panes } from './panes.tsx';
import { workspaceMotion } from './motion.tsx';

export { attempt, submit } from './panes.tsx';

// The default chrome. Nothing here is special to the core: leave this
// extension out, or register another frame, and the workspace has other
// chrome or none.
export default defineExtension({
  id: 'chrome',
  apiVersion: API_VERSION,
  panes,
  paneFrames: { default: PaneFrame, drawer: PaneFrame },
  motion: workspaceMotion,
  tabBar: TabBar,
  empty: 'chrome.empty',
  frames: {
    default: {
      title: 'Top bar and command line',
      build: () =>
        column(
          pane('chrome.topbar', { size: fixed(40), locked: true }),
          content(),
          pane('chrome.commandline', { size: fixed(34), locked: true })
        ),
    },
    bare: {
      title: 'No chrome',
      build: () => content(),
    },
  },
  keys: [
    {
      key: 'mod+k',
      command: 'workspace.overlay',
      args: { kind: 'chrome.palette' },
    },
    { key: 'escape', command: 'workspace.dismiss' },
    { key: 'mod+z', command: 'workspace.undo' },
    { key: 'mod+shift+z', command: 'workspace.redo' },
  ],
});
