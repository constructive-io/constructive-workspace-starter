import type { ComponentType } from 'react';

import {
  API_VERSION,
  type AnyCommand,
  type FrameDefinition,
  type KeyBinding,
  type LayoutDefinition,
  type PaneDefinition,
  type PaneFrameProps,
  type OnboardingStepDefinition,
  type SettingsSectionDefinition,
  type TabsProps,
  type WorkspaceExtension,
  type WorkspaceMotion,
} from './extension.ts';
import { nodeTypeId, type NodeType } from './nodes.ts';

export type Refused = { id: string; reason: string };

// Everything the extensions registered, by its full name.
export type Registry = {
  readonly extensions: readonly WorkspaceExtension[];
  readonly panes: ReadonlyMap<string, PaneDefinition>;
  readonly commands: ReadonlyMap<string, AnyCommand>;
  // The name each command was registered under, to run one by its definition.
  readonly commandNames: ReadonlyMap<AnyCommand, string>;
  readonly layouts: ReadonlyMap<string, LayoutDefinition>;
  readonly frames: ReadonlyMap<string, FrameDefinition>;
  readonly onboardingSteps: ReadonlyMap<string, OnboardingStepDefinition>;
  readonly settingsSections: ReadonlyMap<string, SettingsSectionDefinition>;
  readonly nodes: ReadonlyMap<string, NodeType>;
  readonly paneFrames: ReadonlyMap<string, ComponentType<PaneFrameProps>>;
  readonly tabBar: ComponentType<TabsProps> | null;
  readonly motion: WorkspaceMotion | null;
  readonly keys: readonly KeyBinding[];
  readonly empty: string | null;
  // The extensions that were left out, and why.
  readonly refused: readonly Refused[];
};

const ID = /^[a-z][a-z0-9-]*$/;
const NAME = /^[a-z][a-zA-Z0-9-]*(\.[a-z][a-zA-Z0-9-]*)*$/;

// Why an extension cannot be registered, or null when it can. An extension
// is taken whole or not at all, so a refused one leaves nothing behind.
function problem(
  extension: WorkspaceExtension,
  taken: { ids: Set<string>; nodes: ReadonlyMap<string, NodeType> }
): string | null {
  if (!ID.test(extension.id))
    return 'An extension id is lowercase letters, digits and dashes.';
  if (extension.apiVersion !== API_VERSION)
    return `It is built for workspace API ${extension.apiVersion}; this is API ${API_VERSION}.`;
  if (taken.ids.has(extension.id))
    return `There is already an extension "${extension.id}".`;
  for (const group of [
    'panes',
    'commands',
    'layouts',
    'frames',
    'onboardingSteps',
    'settingsSections',
  ] as const)
    for (const name of Object.keys(extension[group] ?? {}))
      if (!NAME.test(name))
        return `"${name}" in ${group} is not a name: use letters, digits and dashes, with dots between parts.`;
  const seen = new Set<string>();
  for (const node of extension.nodes ?? []) {
    const id = nodeTypeId(node.definition);
    if (!/^[\w-]+:[\w-]+$/.test(id))
      return `"${id}" is not a node type: a category and a name are letters, digits, - or _.`;
    if (taken.nodes.has(id) || seen.has(id))
      return `There is already a node type "${id}".`;
    seen.add(id);
  }
  return null;
}

// Extensions are registered in order. A later one can replace a pane frame,
// the tab bar, motion hooks or the empty pane of an earlier one; everything else is namespaced by the
// extension id, so it cannot collide.
export function createRegistry(
  extensions: readonly WorkspaceExtension[]
): Registry {
  const ids = new Set<string>();
  const accepted: WorkspaceExtension[] = [];
  const refused: Refused[] = [];
  const panes = new Map<string, PaneDefinition>();
  const commands = new Map<string, AnyCommand>();
  const commandNames = new Map<AnyCommand, string>();
  const layouts = new Map<string, LayoutDefinition>();
  const frames = new Map<string, FrameDefinition>();
  const onboardingSteps = new Map<string, OnboardingStepDefinition>();
  const settingsSections = new Map<string, SettingsSectionDefinition>();
  const nodes = new Map<string, NodeType>();
  const paneFrames = new Map<string, ComponentType<PaneFrameProps>>();
  const keys: KeyBinding[] = [];
  let empty: string | null = null;
  let tabBar: ComponentType<TabsProps> | null = null;
  let motion: WorkspaceMotion | null = null;

  for (const extension of extensions) {
    const reason = problem(extension, { ids, nodes });
    if (reason) {
      refused.push({ id: String(extension.id), reason });
      continue;
    }
    ids.add(extension.id);
    accepted.push(extension);
    const named = (name: string) => `${extension.id}.${name}`;
    for (const [name, pane] of Object.entries(extension.panes ?? {})) {
      panes.set(named(name), pane);
      for (const key of pane.keys ?? [])
        keys.push({ ...key, when: { ...key.when, pane: named(name) } });
    }
    for (const [name, command] of Object.entries(extension.commands ?? {})) {
      commands.set(named(name), command);
      if (!commandNames.has(command)) commandNames.set(command, named(name));
    }
    for (const [name, layout] of Object.entries(extension.layouts ?? {}))
      layouts.set(named(name), layout);
    for (const [name, frame] of Object.entries(extension.frames ?? {}))
      frames.set(named(name), frame);
    for (const [name, step] of Object.entries(extension.onboardingSteps ?? {}))
      onboardingSteps.set(named(name), step);
    for (const [name, section] of Object.entries(
      extension.settingsSections ?? {}
    ))
      settingsSections.set(named(name), section);
    for (const node of extension.nodes ?? [])
      nodes.set(nodeTypeId(node.definition), node);
    for (const [name, frame] of Object.entries(extension.paneFrames ?? {}))
      paneFrames.set(name, frame);
    keys.push(...(extension.keys ?? []));
    if (extension.empty) empty = extension.empty;
    if (extension.tabBar) tabBar = extension.tabBar;
    if (extension.motion) motion = extension.motion;
  }

  return {
    extensions: accepted,
    panes,
    commands,
    commandNames,
    layouts,
    frames,
    onboardingSteps,
    settingsSections,
    nodes,
    paneFrames,
    tabBar,
    motion,
    keys,
    empty,
    refused,
  };
}
