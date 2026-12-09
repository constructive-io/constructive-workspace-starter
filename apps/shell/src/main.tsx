import '@constructive-workspace/chrome/styles.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import extensions from 'virtual:workspace-extensions';

import { createWorkspaceStore } from '@constructive-workspace/core';
import { Workspace } from '@constructive-workspace/core/react';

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
    <Workspace
      store={store}
      style={{ height: '100%', flexDirection: 'column' }}
    />
  </StrictMode>
);
