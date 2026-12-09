import { defineNode } from '@constructive-workspace/core';

// A node type is a definition (plain data) and the function that computes
// it. The function's arguments and result are typed from the definition.
export const greet = defineNode({
  definition: {
    category: 'hello',
    name: 'greet',
    description: 'Makes a greeting for a name.',
    inputs: [{ name: 'name', type: 'string' }],
    outputs: [{ name: 'text', type: 'string' }],
    props: [{ name: 'greeting', type: 'string', default: 'Hello' }],
  },
  run: ({ name }, { greeting }) => ({ text: `${greeting}, ${name}.` }),
});
