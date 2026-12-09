import type { ArgShape, ArgSpec, CommandInput } from './args.ts';
import type { AnyCommand } from './extension.ts';
import type { Json } from './json.ts';
import type { Registry } from './registry.ts';
import type { RunOptions, WorkspaceStore } from './store.ts';
import {
  parseScript,
  quote,
  type Span,
  type Statement,
  type Word,
} from './syntax.ts';

// Commands as text. syntax.ts reads the text into statements and words;
// this file reads the words as a command's declared arguments, runs them,
// and says what could be typed next.
//
//   open hello.greeting --direction column; focus greeting
//
// A bare word is the next argument in the order they are declared. Every
// argument also has a flag: `--name value`, `--name=value`, `-n value` when
// it has an alias, and `--name` / `--no-name` for a boolean. `--` ends the
// flags. A list takes every bare word that is left.

// What went wrong on a command line, where, and what the commands before
// it had already said.
export class CommandLineError extends Error {
  readonly span: Span | undefined;
  readonly output: string;

  constructor(message: string, span?: Span, output = '') {
    super(message);
    this.name = 'CommandLineError';
    this.span = span;
    this.output = output;
  }
}

const shapeOf = (command: AnyCommand): ArgShape => command.args ?? {};

const visible = (registry: Registry) =>
  [...registry.commands].filter(([, command]) => !command.internal);

// A command by its full name, or by its last part when only one command
// ends that way: `open` for `workspace.open`.
export function findCommand(registry: Registry, name: string): string {
  if (registry.commands.has(name)) return name;
  const matches = [...registry.commands.keys()].filter((id) =>
    id.endsWith(`.${name}`)
  );
  if (matches.length === 1) return matches[0]!;
  if (matches.length > 1)
    throw new Error(`"${name}" could be ${matches.join(' or ')}.`);
  throw new Error(`There is no command "${name}".`);
}

const kebab = (name: string) =>
  name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

function value(name: string, spec: ArgSpec, text: string): Json {
  const type = spec.type === 'array' ? spec.item : spec.type;
  if (type === 'number') {
    const number = Number(text);
    if (text.trim() === '' || !Number.isFinite(number))
      throw new Error(`${name} is a number, not "${text}".`);
    return number;
  }
  if (type === 'boolean') {
    if (text !== 'true' && text !== 'false')
      throw new Error(`${name} is true or false, not "${text}".`);
    return text === 'true';
  }
  if (type === 'json') {
    try {
      return JSON.parse(text) as Json;
    } catch {
      return text;
    }
  }
  return text;
}

type Read = {
  args: { [name: string]: Json };
  // The flag that is still waiting for its value, when the words end there.
  waiting: string | null;
  // The argument the next bare word would be.
  next: string | null;
};

// Reads the words after the command name. `strict` throws at the first
// word that does not fit; completion reads leniently and skips it.
function read(shape: ArgShape, words: readonly Word[], strict: boolean): Read {
  const specs = Object.entries(shape).map(
    ([name, { spec }]) => [name, spec] as const
  );
  const args: { [name: string]: Json } = {};
  const byFlag = (flag: string) =>
    specs.find(([name]) => name === flag || kebab(name) === flag);
  const refuse = (message: string, word: Word) => {
    if (strict) throw new CommandLineError(message, spanOf(word));
  };
  const set = (name: string, spec: ArgSpec, text: string, word: Word) => {
    try {
      const read = value(name, spec, text);
      if (spec.type === 'array')
        args[name] = [...((args[name] as Json[] | undefined) ?? []), read];
      else args[name] = read;
    } catch (error) {
      refuse((error as Error).message, word);
    }
  };
  const nextBare = () =>
    specs.find(
      ([name, spec]) =>
        spec.type !== 'boolean' &&
        (spec.type === 'array' || args[name] === undefined)
    );

  let waiting: readonly [string, ArgSpec] | null = null;
  let flags = true;
  for (const word of words) {
    if (waiting) {
      set(waiting[0], waiting[1], word.text, word);
      waiting = null;
      continue;
    }
    // A quoted word is text, except when only the value is quoted:
    // --title="Two words".
    const flaggy = !word.quoted || /^--[^=]+=/.test(word.lead ?? '');
    if (flags && flaggy && word.text === '--') {
      flags = false;
    } else if (flags && flaggy && word.text.startsWith('--')) {
      const [, key = '', inline] = /^--([^=]*)(?:=([\s\S]*))?$/.exec(
        word.text
      )!;
      let found = byFlag(key);
      let negated = false;
      if (!found && key.startsWith('no-')) {
        found = byFlag(key.slice(3));
        negated = found?.[1].type === 'boolean';
        if (!negated) found = undefined;
      }
      if (!found) refuse(`There is no --${key} here.`, word);
      else if (found[1].type === 'boolean') {
        if (inline === undefined) args[found[0]] = !negated;
        else set(found[0], found[1], inline, word);
      } else if (inline !== undefined) set(found[0], found[1], inline, word);
      else waiting = found;
    } else if (flags && flaggy && /^-[a-zA-Z]+$/.test(word.text)) {
      for (const letter of word.text.slice(1)) {
        const found = specs.find(([, spec]) => spec.alias === letter);
        if (!found) refuse(`There is no -${letter} here.`, word);
        else if (found[1].type === 'boolean') args[found[0]] = true;
        else if (waiting) refuse(`-${waiting[1].alias} needs a value.`, word);
        else waiting = found;
      }
    } else {
      const found = nextBare();
      if (!found) refuse(`"${word.text}" is one word too many.`, word);
      else set(found[0], found[1], word.text, word);
    }
  }
  if (waiting && strict)
    throw new CommandLineError(
      `--${kebab(waiting[0])} needs a value.`,
      spanOf(words.at(-1)!)
    );
  return {
    args,
    waiting: waiting?.[0] ?? null,
    next: nextBare()?.[0] ?? null,
  };
}

const spanOf = ({ from, to }: Span): Span => ({ from, to });

export type BoundCommand = { name: string; args: CommandInput };

// One statement as a command to run. Throws a CommandLineError that says
// where in the text the problem is.
export function bind(registry: Registry, statement: Statement): BoundCommand {
  if (statement.kind === 'json') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(statement.text);
    } catch {
      throw new CommandLineError('This is not JSON.', spanOf(statement));
    }
    const { name, args = {} } = parsed as { name?: unknown; args?: unknown };
    if (typeof name !== 'string' || typeof args !== 'object' || !args)
      throw new CommandLineError(
        'A JSON command is {"name": "...", "args": {...}}.',
        spanOf(statement)
      );
    return { name, args: args as CommandInput };
  }
  const [first, ...rest] = statement.words;
  let name: string;
  try {
    name = findCommand(registry, first!.text);
  } catch (error) {
    throw new CommandLineError((error as Error).message, spanOf(first!));
  }
  const shape = shapeOf(registry.commands.get(name)!);
  return { name, args: read(shape, rest, true).args };
}

// Runs a line of commands, one after the other: each sees what the one
// before it did, and waits for it when it is async. Resolves with what they
// said. Rejects with a CommandLineError at the first that fails; the ones
// before it stay done.
//
// Commands that are not async have run by the time this returns.
export function runLine(
  store: WorkspaceStore,
  text: string,
  options: RunOptions = {}
): Promise<string> {
  const { statements, errors } = parseScript(text);
  const said: string[] = [];
  const failed = (error: unknown, span: Span) =>
    error instanceof CommandLineError
      ? new CommandLineError(error.message, error.span ?? span, said.join('\n'))
      : new CommandLineError(
          error instanceof Error ? error.message : String(error),
          span,
          said.join('\n')
        );
  if (errors[0])
    return Promise.reject(
      new CommandLineError(errors[0].message, spanOf(errors[0]))
    );

  const from = (index: number): string | Promise<string> => {
    for (let i = index; i < statements.length; i += 1) {
      const statement = statements[i]!;
      if (options.signal?.aborted)
        throw failed(new Error('Stopped.'), spanOf(statement));
      let result;
      try {
        const { name, args } = bind(store.registry, statement);
        result = store.run(name, args, options);
      } catch (error) {
        throw failed(error, spanOf(statement));
      }
      if (result instanceof Promise)
        return result.then(
          (output) => {
            if (output) said.push(output);
            return from(i + 1);
          },
          (error: unknown) => {
            throw failed(error, spanOf(statement));
          }
        );
      if (result) said.push(result);
    }
    return said.join('\n');
  };
  try {
    return Promise.resolve(from(0));
  } catch (error) {
    return Promise.reject(error);
  }
}

// --- help --------------------------------------------------------------------

// How a command is written: `workspace.open <kind> [direction] [--pin]`.
export function usage(name: string, command: AnyCommand): string {
  const parts = Object.entries(shapeOf(command)).map(([arg, { spec }]) => {
    const flag = `--${kebab(arg)}`;
    if (spec.type === 'boolean') return `[${flag}]`;
    const word = spec.type === 'array' ? `${arg}...` : arg;
    return spec.presence === 'required' ? `<${word}>` : `[${word}]`;
  });
  return [name, ...parts].join(' ');
}

// The usage and every argument of one command.
export function describeCommand(name: string, command: AnyCommand): string {
  const lines = [
    usage(name, command),
    `  ${command.description ?? command.title}`,
  ];
  for (const [arg, { spec }] of Object.entries(shapeOf(command))) {
    const flag = `--${kebab(arg)}${spec.alias ? `, -${spec.alias}` : ''}`;
    const notes = [
      spec.description,
      spec.values && `one of ${spec.values.join(', ')}`,
      spec.default !== undefined && `default ${JSON.stringify(spec.default)}`,
    ].filter(Boolean);
    lines.push(`  ${flag}${notes.length ? `  ${notes.join('; ')}` : ''}`);
  }
  return lines.join('\n');
}

// --- completion ----------------------------------------------------------------

export type Completion = {
  // The text to put in place of the word being typed.
  value: string;
  description?: string;
};

export type Completions = {
  // Where the word being typed starts: replace from here to the end.
  from: number;
  items: Completion[];
};

// What could be typed at the end of `text`.
export function complete(store: WorkspaceStore, text: string): Completions {
  const { registry } = store;
  const { statements } = parseScript(text);
  const last = statements.at(-1);
  // The word being typed is the last one, unless the text ends after it.
  const open =
    last?.kind === 'command' && last.to === text.length && !/[;\n]$/.test(text)
      ? last.words.at(-1)!
      : null;
  const from = open ? open.from : text.length;
  const typed = open ? open.text : '';
  const done =
    last?.kind === 'command' && !/[;\n]\s*$/.test(text.slice(last.to))
      ? last.words.slice(0, open ? -1 : undefined)
      : [];
  const starting = (items: Completion[]) => ({
    from,
    items: items.filter(
      (item, index) =>
        item.value.startsWith(typed) &&
        items.findIndex((other) => other.value === item.value) === index
    ),
  });

  if (!done.length) {
    const names = visible(registry);
    const short = (id: string) => id.slice(id.lastIndexOf('.') + 1);
    return starting(
      names.flatMap(([id, command]) => {
        const unique =
          [...registry.commands.keys()].filter((o) => short(o) === short(id))
            .length === 1;
        const item = { value: id, description: command.title };
        // The short name first: it is what people type.
        return unique && !typed.includes('.')
          ? [{ ...item, value: short(id) }]
          : [item];
      })
    );
  }

  let command: AnyCommand;
  try {
    command = registry.commands.get(findCommand(registry, done[0]!.text))!;
  } catch {
    return { from, items: [] };
  }
  if (command.internal) return { from, items: [] };
  const shape = shapeOf(command);
  const state = read(shape, done.slice(1), false);
  const offer = (name: string, prefix = ''): Completion[] => {
    const spec = shape[name]!.spec;
    const words =
      spec.options?.(store) ??
      spec.values ??
      (spec.type === 'boolean' ? ['true', 'false'] : []);
    return words.map((word) => ({
      value: prefix + quote(word),
      ...(spec.description ? { description: spec.description } : {}),
    }));
  };

  if (state.waiting) return starting(offer(state.waiting));
  const inline = /^--([^=]+)=/.exec(open?.lead ?? typed);
  if (inline) {
    const name = Object.keys(shape).find(
      (key) => key === inline[1] || kebab(key) === inline[1]
    );
    return starting(name ? offer(name, inline[0]) : []);
  }
  if (typed.startsWith('-') && !open?.quoted)
    return starting(
      Object.entries(shape)
        .filter(
          ([name, { spec }]) =>
            spec.type === 'array' || state.args[name] === undefined
        )
        .map(([name, { spec }]) => ({
          value: `--${kebab(name)}`,
          ...(spec.description ? { description: spec.description } : {}),
        }))
    );
  return starting(state.next ? offer(state.next) : []);
}
