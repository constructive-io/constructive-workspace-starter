import type { Json } from './json.ts';

// The types a port or a property of a node can carry.
export type PortTypes = {
  number: number;
  string: string;
  boolean: boolean;
  json: Json;
};
export type PortType = keyof PortTypes;

export type PortSpec = {
  readonly name: string;
  readonly type: PortType;
  readonly optional?: boolean;
  readonly description?: string;
};

export type PropSpec = {
  readonly name: string;
  readonly type: PortType;
  readonly default?: Json;
  readonly description?: string;
};

// What a node type is, as plain data: it can be listed, saved, documented
// and checked without running any code.
export type NodeDefinition = {
  readonly category: string;
  readonly name: string;
  readonly description?: string;
  readonly inputs?: readonly PortSpec[];
  readonly outputs: readonly PortSpec[];
  readonly props?: readonly PropSpec[];
};

type Flatten<T> = { [K in keyof T]: T[K] } & {};
type Named<Specs, Name> = Extract<Specs, { readonly name: Name }>;
type ValueOf<Spec> = Spec extends { readonly type: infer T extends PortType }
  ? PortTypes[T]
  : never;
type Required<Specs extends readonly PortSpec[]> = Exclude<
  Specs[number],
  { readonly optional: true }
>['name'];
type Optional<Specs extends readonly PortSpec[]> = Extract<
  Specs[number],
  { readonly optional: true }
>['name'];

type PortValues<Specs extends readonly PortSpec[]> = Flatten<
  { [N in Required<Specs>]: ValueOf<Named<Specs[number], N>> } & {
    [N in Optional<Specs>]?: ValueOf<Named<Specs[number], N>>;
  }
>;

// The values an implementation is called with and must give, read off the
// definition. A port the definition does not declare is a type error.
export type InputsOf<D extends NodeDefinition> = D extends {
  readonly inputs: infer I extends readonly PortSpec[];
}
  ? PortValues<I>
  : {};
export type OutputsOf<D extends NodeDefinition> = PortValues<D['outputs']>;
export type PropsOf<D extends NodeDefinition> = D extends {
  readonly props: infer P extends readonly PropSpec[];
}
  ? { [N in P[number]['name']]: ValueOf<Named<P[number], N>> }
  : {};

export type NodeType<D extends NodeDefinition = NodeDefinition> = {
  readonly definition: D;
  // `any` here only erases the per-node types once a node is stored in a
  // list; `defineNode` checks each implementation against its definition.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly run: (inputs: any, props: any) => any;
};

// A node type: its definition and the function that computes it.
export function defineNode<const D extends NodeDefinition>(node: {
  definition: D;
  run: (inputs: InputsOf<D>, props: PropsOf<D>) => OutputsOf<D>;
}): NodeType<D> {
  return node;
}

// category:name, the way a saved graph names the type of a node.
export const nodeTypeId = (
  definition: Pick<NodeDefinition, 'category' | 'name'>
) => `${definition.category}:${definition.name}`;

// Runs one node: props fall back to their defaults.
export function runNode<D extends NodeDefinition>(
  node: NodeType<D>,
  inputs: InputsOf<D>,
  props: Partial<PropsOf<D>> = {}
): OutputsOf<D> {
  const defaults = Object.fromEntries(
    (node.definition.props ?? []).map((prop) => [prop.name, prop.default])
  );
  return node.run(inputs, { ...defaults, ...props });
}
