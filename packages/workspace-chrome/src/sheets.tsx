import { TooltipProvider } from '@constructive-io/ui/tooltip';
import {
  API_VERSION,
  createWorkspaceStore,
  defineExtension,
  flex,
  row,
  type PaneDraft,
  type WorkspaceOptions,
  type WorkspaceStore,
} from '@constructive-workspace/core';
import {
  Workspace,
  WorkspaceProvider,
} from '@constructive-workspace/core/react';

import { WorkspaceDrawerProvider } from './drawers.tsx';

export {
  useWorkspaceDrawers,
  type DrawerInjectedProps,
  type DrawerSpec,
} from './drawers.tsx';
export {
  ProgressiveCardStack,
  useProgressiveCardNavigation,
  useProgressiveCardState,
} from './progressive-card-stack.tsx';

export type SheetsWorkspaceOptions = Omit<
  WorkspaceOptions,
  'frame' | 'layout'
> & {
  sheet: PaneDraft;
  files?: PaneDraft;
};

export function createSheetsWorkspaceStore({
  extensions,
  sheet,
  files,
  ...options
}: SheetsWorkspaceOptions): WorkspaceStore {
  const main = { frame: 'headerless', closeable: false, ...sheet };
  const preset = defineExtension({
    id: 'sheets-preset',
    apiVersion: API_VERSION,
    layouts: {
      sheets: {
        title: 'Sheets',
        build: () =>
          files
            ? row(
                { ...main, size: main.size ?? flex(4) },
                {
                  frame: 'headerless',
                  closeable: false,
                  size: flex(),
                  targetable: false,
                  ...files,
                }
              )
            : main,
      },
    },
  });

  return createWorkspaceStore({
    ...options,
    extensions: [...extensions, preset],
    frame: 'chrome.sheets',
    layout: 'sheets-preset.sheets',
  });
}

export function SheetsWorkspace({ store }: { store: WorkspaceStore }) {
  return (
    <TooltipProvider delay={350}>
      <WorkspaceProvider store={store}>
        <WorkspaceDrawerProvider>
          <Workspace
            store={store}
            className="h-full bg-background font-sans text-foreground"
          />
        </WorkspaceDrawerProvider>
      </WorkspaceProvider>
    </TooltipProvider>
  );
}
