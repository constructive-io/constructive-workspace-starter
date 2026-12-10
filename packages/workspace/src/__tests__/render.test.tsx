import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import {
  API_VERSION,
  column,
  content,
  createWorkspaceStore,
  defineExtension,
  definePane,
  fixed,
  pane,
  row,
  tabs,
  type PaneFrameProps,
  type PaneProps,
} from '../index.ts';
import { matchesKey, Workspace } from '../react/index.ts';

const Text = ({ pane: p }: PaneProps<{ text: string }>) => (
  <b>{p.context.text}</b>
);
const Frame = ({ children, definition }: PaneFrameProps) => (
  <section title={definition.title}>{children}</section>
);

const demo = defineExtension({
  id: 'demo',
  apiVersion: API_VERSION,
  panes: {
    text: definePane<{ text: string }>({ title: 'Text', Visual: Text }),
    bar: definePane<{ text: string }>({
      title: 'Bar',
      Visual: Text,
      frame: 'none',
    }),
    broken: definePane({
      title: 'Broken',
      Visual: () => {
        throw new Error('boom');
      },
    }),
  },
  paneFrames: { default: Frame },
  empty: 'demo.bar',
  frames: {
    bars: {
      title: 'Bars',
      build: () =>
        column(
          pane('demo.bar', { size: fixed(40), context: { text: 'top' } }),
          content()
        ),
    },
  },
  layouts: {
    emptyTabs: { title: 'Empty tabs', build: () => tabs() },
    nestedEmptyTabs: {
      title: 'Nested empty tabs',
      build: () =>
        row(tabs(), pane('demo.text', { context: { text: 'body' } })),
    },
    one: {
      title: 'One',
      build: () => pane('demo.text', { context: { text: 'body' } }),
    },
  },
});

const html = (layout?: string) =>
  renderToStaticMarkup(
    <Workspace
      store={createWorkspaceStore({
        extensions: [demo],
        frame: 'demo.bars',
        layout,
      })}
    />
  );

describe('<Workspace>', () => {
  it('draws the frame around the content, with the registered pane frame', () => {
    const out = html('demo.one');
    expect(out).toContain('flex:0 0 40px');
    expect(out).toContain('<b>top</b>');
    expect(out).toContain('<section title="Text"><b>body</b></section>');
    expect(out.indexOf('top')).toBeLessThan(out.indexOf('body'));
  });

  it('draws the registered empty pane when no pane is open', () => {
    expect(html()).toContain('data-workspace-node="content"');
    expect(html().match(/<b>/g)).toHaveLength(2);
  });

  it('treats an empty tabs layout as empty content', () => {
    expect(html('demo.emptyTabs')).toBe(html());
  });

  it('prunes empty tab groups beside other panes', () => {
    const out = html('demo.nestedEmptyTabs');
    expect(out).toContain('<b>body</b>');
    expect(out).not.toContain('data-workspace-tabs');
  });

  it('says so in place of a pane whose extension is not installed', () => {
    const store = createWorkspaceStore({
      extensions: [demo],
      layout: 'demo.one',
    });
    const other = createWorkspaceStore({
      extensions: [],
      state: store.getState(),
    });
    expect(renderToStaticMarkup(<Workspace store={other} />)).toContain(
      'There is no pane &quot;demo.text&quot;'
    );
  });
});

describe('matchesKey', () => {
  const event = (init: KeyboardEventInit) => init as KeyboardEvent;
  const base = {
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
  };

  it('reads mod as Cmd on macOS and Ctrl elsewhere', () => {
    const cmdK = event({ ...base, key: 'k', metaKey: true });
    expect(matchesKey('mod+k', cmdK, true)).toBe(true);
    expect(matchesKey('mod+k', cmdK, false)).toBe(false);
  });

  it('does not match when an extra modifier is held', () => {
    const k = event({ ...base, key: 'Z', ctrlKey: true, shiftKey: true });
    expect(matchesKey('mod+z', k, false)).toBe(false);
    expect(matchesKey('mod+shift+z', k, false)).toBe(true);
  });
});
