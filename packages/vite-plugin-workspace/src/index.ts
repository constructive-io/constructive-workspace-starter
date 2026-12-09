import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

import type { Plugin } from 'vite';

export type WorkspaceExtensionsOptions = {
  // Packages whose extensions come first, in this order. The rest follow in
  // the order the app's package.json lists them.
  first?: readonly string[];
  // Packages to leave out even though the app depends on them.
  exclude?: readonly string[];
  // Extension modules of the app itself, relative to the app root.
  local?: readonly string[];
};

export type FoundExtension = {
  // The package name, or the path of a local module.
  name: string;
  // What the app imports to get the extension.
  specifier: string;
};

type PackageJson = {
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  constructive?: { workspace?: { extension?: unknown } };
};

const readJson = (path: string) =>
  JSON.parse(readFileSync(path, 'utf8')) as PackageJson;

// The package.json of a dependency, found the way Node finds the package:
// walking up from the app through node_modules.
function findPackageJson(name: string, root: string): string | null {
  const require = createRequire(join(root, 'package.json'));
  for (const base of require.resolve.paths(name) ?? []) {
    const candidate = join(base, name, 'package.json');
    try {
      readFileSync(candidate);
      return candidate;
    } catch {
      // Not in this node_modules; try the next one up.
    }
  }
  return null;
}

// A package is a workspace extension when its package.json says so:
//   "constructive": { "workspace": { "extension": "./src/index.ts" } }
// The module it names default-exports `defineExtension(...)`.
export function findExtensions(
  root: string,
  options: WorkspaceExtensionsOptions = {}
): FoundExtension[] {
  const app = readJson(join(root, 'package.json'));
  const listed = Object.keys({ ...app.dependencies, ...app.devDependencies });
  const first = options.first ?? [];
  for (const name of first)
    if (!listed.includes(name))
      throw new Error(
        `"${name}" is in \`first\` but ${app.name ?? 'the app'} does not depend on it.`
      );
  const skip = new Set(options.exclude);
  const ordered = [...first, ...listed.filter((name) => !first.includes(name))];

  const found: FoundExtension[] = [];
  for (const name of ordered) {
    if (skip.has(name)) continue;
    const path = findPackageJson(name, root);
    if (!path) continue;
    const entry = readJson(path).constructive?.workspace?.extension;
    if (entry === undefined) continue;
    if (typeof entry !== 'string' || !entry.startsWith('./'))
      throw new Error(
        `${name}: "constructive.workspace.extension" is a path inside the package that starts with "./".`
      );
    found.push({ name, specifier: join(dirname(path), entry) });
  }
  for (const local of options.local ?? [])
    found.push({ name: local, specifier: resolve(root, local) });
  return found;
}

export function generateModule(found: readonly FoundExtension[]): string {
  const imports = found.map(
    (extension, index) =>
      `import extension${index} from ${JSON.stringify(extension.specifier)};`
  );
  const names = found.map((_, index) => `extension${index}`);
  return `${imports.join('\n')}\nexport default [${names.join(', ')}];\n`;
}

const VIRTUAL = 'virtual:workspace-extensions';
const RESOLVED = `\0${VIRTUAL}`;

// Gives the app `virtual:workspace-extensions`: every extension it depends
// on, statically imported. Installing a package is all it takes to add its
// panes, nodes and commands; nothing is compiled or loaded at run time.
export function workspaceExtensions(
  options: WorkspaceExtensionsOptions = {}
): Plugin {
  let root = process.cwd();
  return {
    name: 'constructive-workspace-extensions',
    configResolved(config) {
      root = config.root;
    },
    resolveId(id) {
      return id === VIRTUAL ? RESOLVED : undefined;
    },
    load(id) {
      if (id !== RESOLVED) return undefined;
      this.addWatchFile(join(root, 'package.json'));
      return generateModule(findExtensions(root, options));
    },
  };
}
