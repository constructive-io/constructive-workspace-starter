import {
  setTransient,
  type CommandArgs,
  type CommandDefinition,
  type Json,
  type WorkspaceStore,
} from '@constructive-workspace/core';

// Splits a line into words; "double quotes" keep spaces together.
export function words(line: string): string[] {
  return [...line.matchAll(/"([^"]*)"|(\S+)/g)].map(
    (match) => match[1] ?? match[2]!
  );
}

function value(type: string, text: string): Json {
  if (type === 'number') {
    const n = Number(text);
    if (text.trim() === '' || Number.isNaN(n))
      throw new Error(`"${text}" is not a number.`);
    return n;
  }
  if (type === 'boolean') {
    if (text !== 'true' && text !== 'false')
      throw new Error(`"${text}" is not true or false.`);
    return text === 'true';
  }
  return text;
}

// Reads the words after a command name as its arguments: `name=value`, or
// bare values taken in the order the command declares its params. This is
// the smallest reader that makes the command line usable; the typed command
// language replaces it.
export function readArgs(
  command: CommandDefinition,
  rest: readonly string[]
): CommandArgs {
  const params = Object.entries(command.params ?? {});
  const args: { [name: string]: Json } = {};
  let position = 0;
  for (const word of rest) {
    const named = /^([A-Za-z][\w-]*)=(.*)$/.exec(word);
    const entry = named
      ? params.find(([name]) => name === named[1])
      : params[position++];
    if (!entry)
      throw new Error(
        named
          ? `There is no "${named[1]}" here.`
          : `"${word}" is one word too many.`
      );
    const [name, spec] = entry;
    args[name] = value(spec.type, named ? named[2]! : word);
  }
  return args;
}

// A command by its full name, or by its last part when only one command
// ends that way: `open` for `workspace.open`.
export function findCommand(store: WorkspaceStore, name: string) {
  const { commands } = store.registry;
  if (commands.has(name)) return name;
  const matches = [...commands.keys()].filter((id) => id.endsWith(`.${name}`));
  if (matches.length === 1) return matches[0]!;
  if (matches.length > 1)
    throw new Error(`"${name}" could be ${matches.join(' or ')}.`);
  throw new Error(`There is no command "${name}".`);
}

export function runLine(store: WorkspaceStore, line: string): void {
  const [name, ...rest] = words(line);
  if (!name) return;
  const id = findCommand(store, name);
  store.run(id, readArgs(store.registry.commands.get(id)!, rest));
}

// Runs something for the chrome and keeps what went wrong where the command
// line shows it. Returns whether it worked.
export function attempt(store: WorkspaceStore, action: () => void): boolean {
  try {
    action();
    setTransient(store, 'chrome', {});
    return true;
  } catch (error) {
    setTransient(store, 'chrome', {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}
