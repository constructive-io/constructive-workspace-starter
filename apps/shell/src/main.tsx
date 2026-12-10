import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import extensions from 'virtual:workspace-extensions';

import { TooltipProvider } from '@constructive-io/ui/tooltip';
import { WorkspaceDrawerProvider } from '@constructive-workspace/chrome/drawers';
import { createWorkspaceStore } from '@constructive-workspace/core';
import {
  Workspace,
  WorkspaceProvider,
} from '@constructive-workspace/core/react';

const scheme = window.matchMedia('(prefers-color-scheme: dark)');
const updateTheme = () =>
  document.documentElement.classList.toggle('dark', scheme.matches);
updateTheme();
scheme.addEventListener('change', updateTheme);
if (import.meta.hot) {
  import.meta.hot.dispose(() =>
    scheme.removeEventListener('change', updateTheme)
  );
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
        </WorkspaceDrawerProvider>
      </WorkspaceProvider>
    </TooltipProvider>
  </StrictMode>
);
