import { lazy } from 'react';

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
      description: 'Open a greeting pane',
      initialContext: { name: 'world', count: 0 },
      // The pane's code is loaded the first time one is shown.
      Visual: lazy(() => import('./greeting.tsx')),
    }),
    // A pane with a selection, to follow.
    list: definePane<ListContext>({
      title: 'List',
      description: 'Open a list to select in',
      initialContext: { title: 'Fruit', items: ['apple', 'banana', 'cherry'] },
      Visual: lazy(() => import('./list.tsx')),
    }),
    // A pane made to follow: it shows the pane it follows and what is
    // selected there. Not targetable, so tabs are not opened onto it.
    detail: definePane({
      title: 'Detail',
      description: 'Shows the pane it follows',
      targetable: false,
      Visual: lazy(() => import('./detail.tsx')),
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
          .describe('The pane; the focused one when left out')
          .options((store) =>
            panesIn(store.getState().content)
              .filter((p) => p.kind === 'hello.greeting')
              .map((p) => p.id)
          ),
      },
      run(store, { id }) {
        const target = id ?? store.getState().focus;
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
  },
  layouts: {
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
