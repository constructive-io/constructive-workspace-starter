import { lazy } from 'react';
import {
  FolderOpen,
  GitFork,
  LayoutGrid,
  List,
  PanelRight,
  Sparkles,
} from 'lucide-react';

import {
  API_VERSION,
  arg,
  defineCommand,
  defineExtension,
  definePane,
  findPane,
  pane,
  panesIn,
  row,
  updateNode,
  type PaneNode,
  type ContentRoot,
} from '@constructive-workspace/core';

import type { GreetingContext } from './greeting.tsx';
import type { ListContext } from './list.tsx';
import { greet } from './nodes.ts';

export default defineExtension({
  id: 'hello',
  apiVersion: API_VERSION,
  panes: {
    // Registered as `hello.greeting`.
    greeting: definePane<GreetingContext>({
      title: 'Greeting',
      icon: Sparkles,
      description: 'Open a greeting pane',
      initialContext: { name: 'world', count: 0 },
      // The pane's code is loaded the first time one is shown.
      Visual: lazy(() => import('./greeting.tsx')),
      // Works while a greeting pane is the one in use.
      keys: [{ key: 'mod+enter', command: 'hello.greet' }],
    }),
    // A pane with a selection, to follow.
    list: definePane<ListContext>({
      title: 'List',
      icon: List,
      description: 'Open a list to select in',
      initialContext: { title: 'Fruit', items: ['apple', 'banana', 'cherry'] },
      Visual: lazy(() => import('./list.tsx')),
      // At the selection level: Escape reaches this only while something
      // is selected, and before any binding further out.
      keys: [
        {
          key: 'escape',
          command: 'hello.deselect',
          when: { selection: true },
        },
      ],
    }),
    // A pane made to follow: it shows the pane it follows and what is
    // selected there. Not targetable, so tabs are not opened onto it.
    detail: definePane({
      title: 'Detail',
      icon: PanelRight,
      description: 'Shows the pane it follows',
      targetable: false,
      Visual: lazy(() => import('./detail.tsx')),
    }),
    cards: definePane({
      title: 'Cards',
      icon: LayoutGrid,
      description: 'See Blocks cards inside a workspace pane',
      Visual: lazy(() => import('./cards.tsx')),
    }),
    files: definePane({
      title: 'Files',
      icon: FolderOpen,
      description: 'Browse sample files in stacked drawers',
      Visual: lazy(() => import('./files.tsx')),
    }),
    flow: definePane({
      title: 'Flow inspector',
      icon: GitFork,
      description:
        'Follow a data flow through a progressive stack of inspectors',
      Visual: lazy(() => import('./flow.tsx')),
    }),
  },
  commands: {
    // Registered as `hello.greet`.
    greet: defineCommand({
      title: 'Greet',
      description: 'Counts one more greeting in a greeting pane.',
      args: {
        id: arg
          .string()
          .optional()
          .describe('The pane; the one in use when left out')
          .options((store) =>
            panesIn(store.getState().content)
              .filter((p) => p.kind === 'hello.greeting')
              .map((p) => p.id)
          ),
      },
      run(store, { id }) {
        const { focus, active } = store.getState();
        const target = id ?? focus ?? active;
        const found = target ? findPane(store.getState(), target) : undefined;
        if (found?.kind !== 'hello.greeting')
          throw new Error('Greet needs a greeting pane.');
        store.update((state) => ({
          ...state,
          content: updateNode(state.content, found.id, (node) => {
            const greeting = node as PaneNode<GreetingContext>;
            return {
              ...greeting,
              context: {
                ...greeting.context,
                count: greeting.context.count + 1,
              },
            };
          }) as ContentRoot | null,
        }));
      },
    }),
    deselect: defineCommand({
      title: 'Select nothing',
      description: 'Clears what is selected in the pane in use.',
      history: false,
      run(store, _args, { key }) {
        const { focus, active } = store.getState();
        const id = focus ?? active;
        // Run by a key with nothing to do, the key goes on to the next level.
        if (!id) return key?.pass();
        store.run('workspace.select', { id, items: [] });
      },
    }),
  },
  layouts: {
    flow: {
      title: 'Flow inspector',
      build: () => pane('hello.flow'),
    },
    // Registered as `hello.welcome`.
    welcome: {
      title: 'Welcome',
      build: () =>
        row(
          pane<GreetingContext>('hello.greeting', {
            context: { name: 'world', count: 0 },
          }),
          pane<GreetingContext>('hello.greeting', {
            context: { name: 'again', count: 0 },
          })
        ),
    },
    // Two lists and a detail pane that follows whichever was used last.
    followers: {
      title: 'Followers',
      build: () =>
        row(
          pane<ListContext>('hello.list', {
            context: { title: 'Fruit', items: ['apple', 'banana', 'cherry'] },
          }),
          pane<ListContext>('hello.list', {
            context: { title: 'Colors', items: ['red', 'green', 'blue'] },
          }),
          pane('hello.detail', { follow: 'active' })
        ),
    },
    single: {
      title: 'Single',
      build: () =>
        pane('hello.greeting', { context: { name: 'world', count: 0 } }),
    },
  },
  nodes: [greet],
});
