import type { Json } from './json.ts';
import type { WorkspaceStore } from './store.ts';

// The arguments of a command, declared once. The declaration gives the
// TypeScript type the command's `run` gets, the check `store.run` makes, and
// what the command line needs to read, complete and explain them.
//
//   args: {
//     kind: arg.string().describe('The pane kind'),
//     direction: arg.enum(['row', 'column']).default('row'),
//     pin: arg.boolean().optional().alias('p'),
//   }
//   run(store, { kind, direction, pin }) // string, 'row' | 'column', boolean?

export type ArgType = 'string' | 'number' | 'boolean' | 'json' | 'array';

// `required`: the caller gives it. `optional`: `run` may get undefined.
// `defaulted`: the caller may leave it out and `run` always has it.
export type Presence = 'required' | 'optional' | 'defaulted';

export type ArgSpec = {
  type: ArgType;
  presence: Presence;
  // For an array: what each item is.
  item?: 'string' | 'number';
  // For an enum: the words it may be.
  values?: readonly string[];
  default?: Json;
  description?: string;
  // One letter: alias 'f' is written `-f` on a command line.
  alias?: string;
  // What to offer for it in a palette or on Tab.
  options?: (store: WorkspaceStore) => readonly string[];
};

export class Arg<Value, P extends Presence = 'required'> {
  // Only for the compiler: keeps Value and P part of the type.
  declare readonly __value: Value;
  declare readonly __presence: P;

  readonly spec: ArgSpec;

  constructor(spec: ArgSpec) {
    this.spec = spec;
  }

  // May be left out; `run` then gets undefined.
  optional(): Arg<Value, 'optional'> {
    return new Arg({ ...this.spec, presence: 'optional' });
  }

  // May be left out; `run` then gets this value.
  default(value: Value & Json): Arg<Value, 'defaulted'> {
    return new Arg({ ...this.spec, presence: 'defaulted', default: value });
  }

  describe(description: string): Arg<Value, P> {
    return new Arg({ ...this.spec, description });
  }

  alias(letter: string): Arg<Value, P> {
    if (!/^[a-zA-Z]$/.test(letter))
      throw new Error(`An alias is one letter, not "${letter}".`);
    return new Arg({ ...this.spec, alias: letter });
  }

  options(
    options: (store: WorkspaceStore) => readonly string[]
  ): Arg<Value, P> {
    return new Arg({ ...this.spec, options });
  }
}

const make = <Value>(spec: Omit<ArgSpec, 'presence'>) =>
  new Arg<Value>({ ...spec, presence: 'required' });

export const arg = {
  string: () => make<string>({ type: 'string' }),
  number: () => make<number>({ type: 'number' }),
  // On a command line: `--flag`, `--no-flag` or `--flag=false`.
  boolean: () => make<boolean>({ type: 'boolean' }),
  // One of a list of words. The type is the union of them.
  enum: <const Values extends readonly string[]>(values: Values) =>
    make<Values[number]>({ type: 'string', values }),
  // On a command line it takes every bare word that is left, so it is
  // declared last.
  array: <Item extends string | number>(item: Arg<Item>) =>
    make<readonly Item[]>({
      type: 'array',
      item: item.spec.type === 'number' ? 'number' : 'string',
      ...(item.spec.values ? { values: item.spec.values } : {}),
    }),
  // Any JSON. A command line reads it as JSON, or as text when it is not.
  json: <Value extends Json = Json>() => make<Value>({ type: 'json' }),
};

// `any`: an Arg of any value. `unknown` would refuse `default(value)`.
export type ArgShape = { readonly [name: string]: Arg<any, Presence> };

type Simplify<T> = { [K in keyof T]: T[K] } & {};
type KeysWith<Shape extends ArgShape, P extends Presence> = {
  [K in keyof Shape]: Shape[K] extends Arg<unknown, infer Q>
    ? Q extends P
      ? K
      : never
    : never;
}[keyof Shape];
type ValueOf<A> = A extends Arg<infer Value, Presence> ? Value : never;

// What `run` gets: defaults are filled in.
export type ArgsOf<Shape extends ArgShape> = Simplify<
  {
    readonly [K in KeysWith<Shape, 'required' | 'defaulted'>]: ValueOf<
      Shape[K]
    >;
  } & { readonly [K in KeysWith<Shape, 'optional'>]?: ValueOf<Shape[K]> }
>;

// What a caller passes: defaults may be left out.
export type InputOf<Shape extends ArgShape> = Simplify<
  { readonly [K in KeysWith<Shape, 'required'>]: ValueOf<Shape[K]> } & {
    readonly [K in KeysWith<Shape, 'optional' | 'defaulted'>]?: ValueOf<
      Shape[K]
    >;
  }
>;

export type CommandInput = { readonly [name: string]: Json | undefined };

const article = (type: string) => (type === 'array' ? 'a list' : `a ${type}`);

function matches(spec: ArgSpec, value: Json): boolean {
  const one = (type: string | undefined, item: Json) =>
    type === 'number'
      ? typeof item === 'number' && Number.isFinite(item)
      : typeof item === type &&
        (!spec.values || spec.values.includes(item as string));
  if (spec.type === 'json') return true;
  if (spec.type === 'array')
    return Array.isArray(value) && value.every((item) => one(spec.item, item));
  return one(spec.type, value);
}

// Checks what a caller passed against the declaration and fills in the
// defaults. Throws, in the user's terms, when it does not fit.
export function checkArgs(
  command: string,
  shape: ArgShape,
  input: CommandInput
): { [name: string]: Json } {
  const args: { [name: string]: Json } = {};
  for (const name of Object.keys(input))
    if (input[name] !== undefined && !Object.hasOwn(shape, name))
      throw new Error(`"${command}" has no ${name}.`);
  for (const [name, { spec }] of Object.entries(shape)) {
    const value = input[name];
    if (value === undefined) {
      if (spec.presence === 'required')
        throw new Error(`"${command}" needs ${name}.`);
      if (spec.presence === 'defaulted') args[name] = spec.default!;
      continue;
    }
    if (!matches(spec, value))
      throw new Error(
        spec.values
          ? `${name} is ${spec.values.join(', ').replace(/, ([^,]*)$/, ' or $1')}, not ${JSON.stringify(value)}.`
          : `${name} is ${article(spec.type)}, not ${JSON.stringify(value)}.`
      );
    args[name] = value;
  }
  return args;
}
