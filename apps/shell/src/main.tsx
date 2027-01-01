import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import extensions from 'virtual:workspace-extensions';

import { PortalRoot } from '@constructive-io/ui/portal';
import { TooltipProvider } from '@constructive-io/ui/tooltip';
import { WorkspaceDrawerProvider } from '@constructive-workspace/chrome/drawers';
import { initThemeMode } from '@constructive-workspace/chrome/settings';
import { createWorkspaceStore } from '@constructive-workspace/core';
import {
  Workspace,
  WorkspaceProvider,
} from '@constructive-workspace/core/react';

const stopThemeSync = initThemeMode();
if (import.meta.hot) {
  import.meta.hot.dispose(stopThemeSync);
}

// The app decides only which frame and layout to start with. Everything on
// screen comes from an extension in package.json.
const store = createWorkspaceStore({
  extensions,
  frame: 'terminal.drawer',
  layout: 'hello.welcome',
});

for (const { id, reason } of store.registry.refused)
  console.warn(`The extension "${id}" was left out. ${reason}`);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TooltipProvider delay={350}>
      <WorkspaceProvider store={store}>
        <WorkspaceDrawerProvider>
          <Workspace
            store={store}
            className="h-full flex-col bg-muted/60 font-sans text-foreground [&_[data-workspace-node=content]]:p-2.5 sm:[&_[data-workspace-node=content]]:p-3 [&_[data-workspace-node=content]_[data-workspace-split]]:gap-2.5"
          />
          <PortalRoot />
        </WorkspaceDrawerProvider>
      </WorkspaceProvider>
    </TooltipProvider>
  </StrictMode>
);
