import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { findExtensions, generateModule } from '../index.ts';

function app(packages: Record<string, object>, order = Object.keys(packages)) {
  const root = mkdtempSync(join(tmpdir(), 'workspace-'));
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      name: 'app',
      dependencies: Object.fromEntries(order.map((name) => [name, '*'])),
    })
  );
  for (const [name, json] of Object.entries(packages)) {
    const dir = join(root, 'node_modules', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, ...json }));
  }
  return root;
}
const extension = (path: string) => ({
  constructive: { workspace: { extension: path } },
});

describe('findExtensions', () => {
  it('finds the dependencies that declare an extension, in order', () => {
    const root = app({
      '@scope/b': extension('./src/index.ts'),
      plain: {},
      a: extension('./ext.ts'),
    });
    expect(findExtensions(root).map((e) => e.name)).toEqual(['@scope/b', 'a']);
    expect(findExtensions(root, { first: ['a'] }).map((e) => e.name)).toEqual([
      'a',
      '@scope/b',
    ]);
    expect(findExtensions(root, { exclude: ['a'] })).toHaveLength(1);
  });

  it('adds the local modules of the app last', () => {
    const root = app({ a: extension('./ext.ts') });
    const found = findExtensions(root, { local: ['src/mine.ts'] });
    expect(found.at(-1)).toEqual({
      name: 'src/mine.ts',
      specifier: join(root, 'src/mine.ts'),
    });
  });

  it('says what is wrong with a declaration or an option', () => {
    expect(() => findExtensions(app({ a: extension('index.ts') }))).toThrow(
      /a: "constructive.workspace.extension" is a path/
    );
    expect(() => findExtensions(app({}), { first: ['missing'] })).toThrow(
      /"missing" is in `first` but app does not depend on it/
    );
  });

  it('discovers built dist entry points and skips companion library packages', () => {
    const root = app({
      '@constructive-workspace/chrome': extension('./src/index.tsx'),
      '@constructive-workspace/plugin-sheets': extension('./dist/index.js'),
      '@constructive-workspace/forms': extension('./dist/index.js'),
      '@constructive-workspace/page-context': {},
    });
    const found = findExtensions(root, {
      first: ['@constructive-workspace/chrome'],
    });
    expect(found.map((e) => e.name)).toEqual([
      '@constructive-workspace/chrome',
      '@constructive-workspace/plugin-sheets',
      '@constructive-workspace/forms',
    ]);
    expect(found[1]?.specifier).toBe(
      join(
        root,
        'node_modules/@constructive-workspace/plugin-sheets/dist/index.js'
      )
    );
  });

  it('generates one static import per extension', () => {
    expect(
      generateModule([
        { name: 'a', specifier: '/x/a.ts' },
        { name: 'b', specifier: '/x/b.ts' },
      ])
    ).toBe(
      'import extension0 from "/x/a.ts";\nimport extension1 from "/x/b.ts";\nexport default [extension0, extension1];\n'
    );
  });
});
