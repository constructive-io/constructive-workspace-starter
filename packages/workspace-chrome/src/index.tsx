import {
  API_VERSION,
  column,
  content,
  defineCommand,
  defineExtension,
  fixed,
  pane,
  row,
  setTransient,
} from '@constructive-workspace/core';

import {
  HeaderlessPaneFrame,
  PaneFrame,
  TabBar,
  hasSidebar,
  panes,
} from './panes.tsx';
import { workspaceMotion } from './motion.tsx';
import { createPreferenceContributions } from './preferences.tsx';
import type { PreferencesOptions } from './settings-host.ts';

export { attempt, submit } from './panes.tsx';
export type { SettingsHost, SettingsOpenRequest } from './settings-host.ts';
export type ChromeOptions = PreferencesOptions;

// The default chrome. Nothing here is special to the core: leave this
// extension out, or register another frame, and the workspace has other
// chrome or none.
export function createChrome(options: ChromeOptions = {}) {
  const preferenceContributions = createPreferenceContributions(options);
  return defineExtension({
    id: 'chrome',
    apiVersion: API_VERSION,
    panes: { ...panes, ...preferenceContributions.panes },
    onboardingSteps: preferenceContributions.onboardingSteps,
    settingsSections: preferenceContributions.settingsSections,
    paneFrames: {
      default: PaneFrame,
      drawer: PaneFrame,
      headerless: HeaderlessPaneFrame,
    },
    motion: workspaceMotion,
    tabBar: TabBar,
    empty: 'chrome.empty',
    commands: {
      ...preferenceContributions.commands,
      toggleSidebar: defineCommand({
        title: 'Toggle sidebar',
        history: false,
        run(store, _args, { key }) {
          const { frame, transient } = store.getState();
          if (!hasSidebar(frame)) {
            if (key) return key.pass();
            throw new Error('This frame has no visible sidebar.');
          }
          setTransient(store, 'chrome', {
            ...transient.chrome,
            sidebarCollapsed: transient.chrome?.sidebarCollapsed !== true,
          });
        },
      }),
    },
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
      bare: {
        title: 'No chrome',
        build: () => content(),
      },
      sheets: {
        title: 'Spreadsheet workspace',
        build: () => content(),
      },
    },
    keys: [
      { key: 'mod+,', command: 'chrome.settings' },
      { key: 'mod+\\', command: 'chrome.toggleSidebar' },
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
}

export default createChrome();
