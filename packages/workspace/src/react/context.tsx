import {
  createContext,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import type { CommandArgs } from '../extension.ts';
import { findPane, type PaneNode, type WorkspaceState } from '../model.ts';
import type { WorkspaceStore } from '../store.ts';

const StoreContext = createContext<WorkspaceStore | null>(null);

export function WorkspaceProvider({
  store,
  children,
}: {
  store: WorkspaceStore;
  children: ReactNode;
}) {
  return <StoreContext value={store}>{children}</StoreContext>;
}

export function useWorkspaceStore(): WorkspaceStore {
  const store = useContext(StoreContext);
  if (!store)
    throw new Error(
      'useWorkspaceStore is used inside <Workspace> or <WorkspaceProvider>.'
    );
  return store;
}

// Reads one thing out of the state and re-renders only when it changes.
// The selector returns a value kept in the state or a primitive, not a new
// object: `(s) => s.focus`, not `(s) => ({ focus: s.focus })`.
export function useWorkspace<Selected>(
  selector: (state: WorkspaceState) => Selected
): Selected {
  const store = useWorkspaceStore();
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState())
  );
}

export const usePane = (id: string): PaneNode | undefined =>
  useWorkspace((state) => findPane(state, id));

export const useFocused = (id: string): boolean =>
  useWorkspace((state) => state.focus === id);

// A function that runs a registered command. Stable for the store's life.
export function useCommand(): (command: string, args?: CommandArgs) => void {
  return useWorkspaceStore().run;
}
