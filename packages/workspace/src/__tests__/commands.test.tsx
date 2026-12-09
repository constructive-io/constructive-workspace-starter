// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';

import {
  API_VERSION,
  CommandLineError,
  arg,
  complete,
  createWorkspaceStore,
  defineCommand,
  defineExtension,
  definePane,
  pane,
  panesIn,
  parseScript,
  row,
  runLine,
  usage,
} from '../index.ts';
import {
  Workspace,
  WorkspaceProvider,
  shallowEqual,
  useCommand,
  useCommandRun,
  useWorkspace,
} from '../react/index.ts';

const greet = defineCommand({
  title: 'Greet',
  args: {
    name: arg.string(),
    tone: arg.enum(['warm', 'cool']).default('warm').alias('t'),
    times: arg.number().optional().alias('n'),
    loud: arg.boolean().optional().alias('l'),
  },
  run(_store, { name, tone, times, loud }) {
    const text = `${tone} hi ${name}`.repeat(times ?? 1);
    return loud ? text.toUpperCase() : text;
  },
});

const tag = defineCommand({
  title: 'Tag',
  args: { tags: arg.array(arg.string()), sorted: arg.boolean().optional() },
  run: (_store, { tags, sorted }) =>
    (sorted ? [...tags].sort() : tags).join(','),
});

// Async: waits for the host, then opens a pane. Stops when told to.
const fetchNote = defineCommand({
  title: 'Fetch a note',
  args: { path: arg.string() },
  async run(store, { path }, { signal, print }) {
    print(`reading ${path}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    if (signal.aborted) throw new Error('Stopped.');
    store.run('workspace.open', { kind: 'demo.note' });
    return 'done';
  },
});

const demo = defineExtension({
  id: 'demo',
  apiVersion: API_VERSION,
  panes: { note: definePane({ title: 'Note', Visual: () => null }) },
  layouts: {
    two: {
      title: 'Two',
      build: () => row(pane('demo.note'), pane('demo.note')),
    },
  },
  commands: { greet, tag, fetchNote },
  keys: [{ key: 'escape', command: 'workspace.dismiss' }],
});

const make = () =>
  createWorkspaceStore({ extensions: [demo], layout: 'demo.two' });
const ids = (store: ReturnType<typeof make>) =>
  panesIn(store.getState().content).map((p) => p.id);
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('It did not fail.');
    },
    (error: unknown) => error as CommandLineError
  );

describe('typed commands', () => {
  it('runs by definition with checked arguments and defaults', () => {
    const store = make();
    const text: string = store.run(greet, { name: 'ann' });
    expect(text).toBe('warm hi ann');
    expect(store.run('demo.greet', { name: 'ann', tone: 'cool' })).toBe(
      'cool hi ann'
    );
    // @ts-expect-error name is required
    expect(() => store.run(greet, {})).toThrow('"demo.greet" needs name.');
    // @ts-expect-error tone is warm or cool
    expect(() => store.run(greet, { name: 'a', tone: 'hot' })).toThrow(
      'tone is warm or cool, not "hot".'
    );
    expect(() => store.run('demo.greet', { name: 'a', times: '2' })).toThrow(
      'times is a number, not "2".'
    );
    expect(() => store.run('demo.greet', { name: 'a', nope: 1 })).toThrow(
      '"demo.greet" has no nope.'
    );
    expect(() =>
      store.run(defineCommand({ title: 'Loose', run() {} }))
    ).toThrow(/not registered/);
  });

  it('refuses a declaration the command line could not read', () => {
    expect(() =>
      defineCommand({
        title: 'Bad',
        args: { a: arg.string().alias('x'), b: arg.string().alias('x') },
        run() {},
      })
    ).toThrow(/used twice/);
    expect(() =>
      defineCommand({
        title: 'Bad',
        args: { all: arg.array(arg.string()), after: arg.string() },
        run() {},
      })
    ).toThrow(/declared after/);
  });

  it('gives async commands a signal, print and the store', async () => {
    const store = make();
    const lines: string[] = [];
    const result = store.run(
      fetchNote,
      { path: '/a' },
      { print: (t) => lines.push(t) }
    );
    expect(ids(store)).toEqual(['note', 'note-2']);
    expect(await result).toBe('done');
    expect(lines).toEqual(['reading /a']);
    expect(ids(store)).toEqual(['note', 'note-2', 'note-3']);

    const controller = new AbortController();
    const stopped = store.run(
      fetchNote,
      { path: '/b' },
      { signal: controller.signal }
    );
    controller.abort();
    await expect(stopped).rejects.toThrow('Stopped.');
    expect(ids(store)).toHaveLength(3);
  });
});

describe('the command line', () => {
  it('reads statements and words with where they are', () => {
    const { statements, errors } = parseScript('open "a b" # note\nclose; x');
    expect(errors).toEqual([]);
    expect(statements.map((s) => [s.from, s.to])).toEqual([
      [0, 10],
      [18, 23],
      [25, 26],
    ]);
    expect(statements[0]).toMatchObject({
      words: [
        { text: 'open', from: 0, to: 4, quoted: false },
        { text: 'a b', from: 5, to: 10, quoted: true },
      ],
    });
    expect(parseScript('a | b').errors[0]).toMatchObject({ from: 2, to: 3 });
    expect(parseScript('{"name": "a"} close').errors[0]).toMatchObject({
      from: 14,
      to: 19,
    });
    expect(
      parseScript('{"name": "a"} # fine\n{"name": "b"}; c').errors
    ).toEqual([]);
    expect(parseScript('say "oops').errors[0]?.message).toBe(
      'A quote is not closed.'
    );
  });

  it('reads bare words, flags, aliases and lists', async () => {
    const store = make();
    const run = (line: string) => runLine(store, line);
    expect(await run('greet ann')).toBe('warm hi ann');
    expect(await run('greet ann cool 2')).toBe('cool hi anncool hi ann');
    expect(await run('greet --tone=cool --name "Ann Lee"')).toBe(
      'cool hi Ann Lee'
    );
    expect(await run('greet --name="Ann Lee" -ln 2 -t cool')).toBe(
      'COOL HI ANN LEECOOL HI ANN LEE'
    );
    expect(await run('greet ann --loud --no-loud')).toBe('warm hi ann');
    expect(await run('greet -- --ann')).toBe('warm hi --ann');
    expect(await run('greet "--ann"')).toBe('warm hi --ann');
    expect(await run('tag b a --sorted c')).toBe('a,b,c');
    expect(await run('{"name": "demo.greet", "args": {"name": "json"}}')).toBe(
      'warm hi json'
    );
  });

  it('says what is wrong and where', async () => {
    const store = make();
    const at = async (line: string) => {
      const error = await failure(runLine(store, line));
      return [
        error.message,
        error.span && line.slice(error.span.from, error.span.to),
      ];
    };
    expect(await at('greet ann --times two')).toEqual([
      'times is a number, not "two".',
      'two',
    ]);
    expect(await at('greet ann --speed 2')).toEqual([
      'There is no --speed here.',
      '--speed',
    ]);
    expect(await at('greet ann hot')).toEqual([
      'tone is warm or cool, not "hot".',
      'greet ann hot',
    ]);
    expect(await at('greet; nope')).toEqual([
      '"demo.greet" needs name.',
      'greet',
    ]);
    expect(await at('greet ann --tone')).toEqual([
      '--tone needs a value.',
      '--tone',
    ]);
    expect(await at('greet ann | close')).toEqual([
      'Pipes are not supported. Quote it to pass it as text.',
      '|',
    ]);
  });

  it('runs a line in order, waits for async commands, and stops at a failure', async () => {
    const store = make();
    // Commands that are not async have run when runLine returns.
    const sync = runLine(store, 'close note; close note-2');
    expect(ids(store)).toEqual([]);
    await sync;

    expect(await runLine(store, 'fetchNote /a; focus note; greet ann')).toBe(
      'reading /a\ndone\nwarm hi ann'
    );
    expect(store.getState().focus).toBe('note');

    const error = await failure(
      runLine(store, 'greet ann; focus nowhere; open demo.note')
    );
    expect(error.message).toBe('There is no pane "nowhere".');
    expect(error.output).toBe('warm hi ann');
    expect(ids(store)).toEqual(['note']);
  });

  it('completes commands, arguments, flags and their values', () => {
    const store = make();
    const values = (line: string) =>
      complete(store, line).items.map((item) => item.value);
    expect(values('gr')).toEqual(['greet']);
    expect(values('demo.')).toEqual([
      'demo.greet',
      'demo.tag',
      'demo.fetchNote',
    ]);
    expect(values('focus ')).toEqual(['note', 'note-2']);
    expect(values('close note; focus note-')).toEqual(['note-2']);
    expect(complete(store, 'close note;fo')).toMatchObject({ from: 11 });
    expect(values('greet ann ')).toEqual(['warm', 'cool']);
    expect(values('greet ann --tone c')).toEqual(['cool']);
    expect(values('greet ann -t ')).toEqual(['warm', 'cool']);
    expect(values('greet ann --tone=w')).toEqual(['--tone=warm']);
    expect(values('greet ann -n 2 --')).toEqual(['--tone', '--loud']);
    expect(values('open --direction=row ')).toEqual(['demo.note']);
    expect(values('nope ')).toEqual([]);
    expect(values('overlay --')).toEqual([]);
  });

  it('explains a command', async () => {
    const store = make();
    expect(usage('demo.greet', greet)).toBe(
      'demo.greet <name> [tone] [times] [--loud]'
    );
    expect(await runLine(store, 'help greet')).toContain(
      '--tone, -t  one of warm, cool; default "warm"'
    );
    expect(await runLine(store, 'help')).toContain('workspace.open <kind>');
    await expect(runLine(store, 'help dismiss')).rejects.toThrow(
      'There is no command "dismiss".'
    );
  });
});

it('leaves Escape consumed by an overlay out of workspace key dispatch', async () => {
  const store = make();
  store.run('workspace.overlay', { kind: 'demo.note' });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const actEnv = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = actEnv.IS_REACT_ACT_ENVIRONMENT;
  actEnv.IS_REACT_ACT_ENVIRONMENT = true;
  const pressEscape = () => {
    host.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      })
    );
  };
  try {
    await act(() => root.render(<Workspace store={store} />));
    host.addEventListener('keydown', (event) => event.preventDefault(), {
      once: true,
    });
    await act(pressEscape);
    expect(store.getState().overlay).toHaveLength(1);
    await act(pressEscape);
    expect(store.getState().overlay).toHaveLength(0);
  } finally {
    await act(() => root.unmount());
    host.remove();
    actEnv.IS_REACT_ACT_ENVIRONMENT = previous;
  }
});

describe('the command hooks', () => {
  const mount = async (
    store: ReturnType<typeof make>,
    node: React.ReactNode
  ) => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(() =>
      root.render(<WorkspaceProvider store={store}>{node}</WorkspaceProvider>)
    );
    return { host, root };
  };

  it('re-renders a selector only when what it selects changes', async () => {
    const store = make();
    let renders = 0;
    function Ids() {
      renders += 1;
      const list = useWorkspace(
        (state) => panesIn(state.content).map((p) => p.id),
        shallowEqual
      );
      return <i>{list.join(',')}</i>;
    }
    const { host } = await mount(store, <Ids />);
    expect([host.textContent, renders]).toEqual(['note,note-2', 1]);
    await act(() => store.run('workspace.focus', { id: 'note' }));
    expect(renders).toBe(1);
    await act(() => store.run('workspace.close', { id: 'note' }));
    expect([host.textContent, renders]).toEqual(['note-2', 2]);
  });

  it('runs a typed command and follows an async one', async () => {
    const store = make();
    let greetNow: (() => string) | undefined;
    let fetching:
      | ReturnType<
          typeof useCommandRun<{ path: ReturnType<typeof arg.string> }>
        >
      | undefined;
    function Buttons() {
      const run = useCommand(greet);
      greetNow = () => run({ name: 'ann' });
      fetching = useCommandRun(fetchNote);
      return (
        <i>{fetching.pending ? 'pending' : (fetching.output ?? 'idle')}</i>
      );
    }
    const { host, root } = await mount(store, <Buttons />);
    expect(greetNow!()).toBe('warm hi ann');
    await act(() => fetching!.run({ path: '/a' }));
    expect(host.textContent).toBe('pending');
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(host.textContent).toBe('reading /a\ndone');
    expect(ids(store)).toHaveLength(3);

    // Stopping ends the run: no longer pending, and it opens no pane.
    await act(() => fetching!.run({ path: '/c' }));
    expect(host.textContent).toBe('pending');
    await act(() => fetching!.stop());
    expect(host.textContent).toBe('idle');
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect([host.textContent, ids(store).length]).toEqual(['idle', 3]);

    // Going away stops the run: it opens no pane.
    await act(() => fetching!.run({ path: '/b' }));
    await act(() => root.unmount());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(ids(store)).toHaveLength(3);
  });
});
