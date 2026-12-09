import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  API_VERSION,
  createRegistry,
  defineExtension,
  defineNode,
  runNode,
  type InputsOf,
  type OutputsOf,
  type PropsOf,
} from '../index.ts';

const tax = defineNode({
  definition: {
    category: 'pricing',
    name: 'tax',
    inputs: [
      { name: 'amount', type: 'number' },
      { name: 'label', type: 'string', optional: true },
    ],
    outputs: [{ name: 'value', type: 'number' }],
    props: [{ name: 'rate', type: 'number', default: 0.2 }],
  },
  run: ({ amount }, { rate }) => ({ value: amount * (1 + rate) }),
});

describe('node types', () => {
  it('types inputs, props and outputs from the definition', () => {
    type D = (typeof tax)['definition'];
    expectTypeOf<InputsOf<D>>().toEqualTypeOf<{
      amount: number;
      label?: string;
    }>();
    expectTypeOf<PropsOf<D>>().toEqualTypeOf<{ rate: number }>();
    expectTypeOf<OutputsOf<D>>().toEqualTypeOf<{ value: number }>();
    defineNode({
      definition: {
        category: 'a',
        name: 'b',
        outputs: [{ name: 'out', type: 'string' }],
      },
      // @ts-expect-error the output is declared a string
      run: () => ({ out: 1 }),
    });
  });

  it('runs with the default of a prop that is not given', () => {
    expect(runNode(tax, { amount: 100 }).value).toBeCloseTo(120);
    expect(runNode(tax, { amount: 100 }, { rate: 0.5 }).value).toBeCloseTo(150);
  });

  it('refuses an extension whose node type is already registered', () => {
    const a = defineExtension({
      id: 'a',
      apiVersion: API_VERSION,
      nodes: [tax],
    });
    const b = defineExtension({
      id: 'b',
      apiVersion: API_VERSION,
      nodes: [tax],
    });
    const registry = createRegistry([a, b]);
    expect([...registry.nodes.keys()]).toEqual(['pricing:tax']);
    expect(registry.refused).toEqual([
      { id: 'b', reason: 'There is already a node type "pricing:tax".' },
    ]);
  });
});
