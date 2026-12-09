import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import type { ArgShape, CommandInput, InputOf } from '../args.ts';
import type { CommandDefinition, CommandResult } from '../extension.ts';
import { findPane, type PaneNode, type WorkspaceState } from '../model.ts';
import { followed, type Followed } from '../process.ts';
import type { RunOptions, WorkspaceStore } from '../store.ts';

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
// The selector returns a value kept in the state or a primitive:
// `(s) => s.focus`. To select a new object or array, say when two of them
// are the same: `useWorkspace((s) => panesIn(s.content), shallowEqual)`.
export function useWorkspace<Selected>(
  selector: (state: WorkspaceState) => Selected,
  isEqual: (a: Selected, b: Selected) => boolean = Object.is
): Selected {
  const store = useWorkspaceStore();
  const last = useRef<{ value: Selected } | null>(null);
  const read = () => {
    const next = selector(store.getState());
    if (last.current && isEqual(last.current.value, next))
      return last.current.value;
    last.current = { value: next };
    return next;
  };
  return useSyncExternalStore(store.subscribe, read, read);
}

// Equal when both hold the same values under the same keys or indexes.
export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const keys = Object.keys(a) as (keyof T)[];
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]))
  );
}

export const usePane = (id: string): PaneNode | undefined =>
  useWorkspace((state) => findPane(state, id));

export const useFocused = (id: string): boolean =>
  useWorkspace((state) => state.focus === id);

// The pane whose process followers show, or undefined when no pane is open.
export const useActive = (): PaneNode | undefined =>
  useWorkspace((state) =>
    state.active ? findPane(state, state.active) : undefined
  );

// The pane "open in the target" lands on.
export const useTarget = (): PaneNode | undefined =>
  useWorkspace((state) =>
    state.target ? findPane(state, state.target) : undefined
  );

// The process a pane shows: its own, or its leader's when it follows.
// `leader.context` is what the process is doing, `selection` what is
// selected in it. A pane written with this can follow any pane.
export const useFollowed = (id: string): Followed =>
  useWorkspace((state) => followed(state, id), shallowEqual);

// What is selected in a pane, or in its leader when it follows.
export const useSelection = (id: string): readonly string[] =>
  useWorkspace((state) => followed(state, id).selection);

type Rest<Shape extends ArgShape> =
  {} extends InputOf<Shape>
    ? [args?: InputOf<Shape>, options?: RunOptions]
    : [args: InputOf<Shape>, options?: RunOptions];

// A function that runs commands. Stable for the store's life.
//
//   const run = useCommand();          run('workspace.undo');
//   const greet = useCommand(greetCommand);   greet({ id });   // typed
export function useCommand(): WorkspaceStore['run'];
export function useCommand<
  Shape extends ArgShape,
  Result extends CommandResult,
>(command: CommandDefinition<Shape, Result>): (...rest: Rest<Shape>) => Result;
export function useCommand(command?: CommandDefinition) {
  const store = useWorkspaceStore();
  return useMemo(
    () =>
      command
        ? (args?: CommandInput, options?: RunOptions) =>
            store.run(command as CommandDefinition<{}>, args, options)
        : store.run,
    [store, command]
  );
}

export type CommandRun<Shape extends ArgShape> = {
  // Starts the command. A run still going is stopped first.
  run(
    ...rest: {} extends InputOf<Shape>
      ? [args?: InputOf<Shape>]
      : [args: InputOf<Shape>]
  ): void;
  // Stops the run that is going, by aborting its signal.
  stop(): void;
  pending: boolean;
  // What the last run said, and why it failed if it did.
  output: string | undefined;
  error: Error | undefined;
};

// Runs a command that may be async and keeps where it is: pending, what it
// said, how it failed. The run is stopped when the component goes away.
export function useCommandRun<Shape extends ArgShape>(
  command: CommandDefinition<Shape>
): CommandRun<Shape> {
  const store = useWorkspaceStore();
  const [status, setStatus] = useState<
    Pick<CommandRun<Shape>, 'pending' | 'output' | 'error'>
  >({ pending: false, output: undefined, error: undefined });
  const going = useRef<AbortController | null>(null);
  const abort = useCallback(() => {
    going.current?.abort();
    going.current = null;
  }, []);
  const stop = useCallback(() => {
    if (!going.current) return;
    abort();
    setStatus({ pending: false, output: undefined, error: undefined });
  }, [abort]);
  useEffect(() => abort, [abort]);
  const run = useCallback(
    (args?: CommandInput) => {
      abort();
      const controller = new AbortController();
      going.current = controller;
      const settle = (output: string | undefined, error?: Error) => {
        if (going.current !== controller) return;
        going.current = null;
        setStatus({ pending: false, output, error });
      };
      try {
        const result = store.run(command as CommandDefinition<{}>, args, {
          signal: controller.signal,
        });
        if (result instanceof Promise) {
          setStatus({ pending: true, output: undefined, error: undefined });
          result.then(
            (output) => settle(output ?? undefined),
            (error: unknown) =>
              settle(
                undefined,
                error instanceof Error ? error : new Error(String(error))
              )
          );
        } else settle(result ?? undefined);
      } catch (error) {
        settle(
          undefined,
          error instanceof Error ? error : new Error(String(error))
        );
      }
    },
    [store, command, abort]
  );
  return { ...status, run: run as CommandRun<Shape>['run'], stop };
}
