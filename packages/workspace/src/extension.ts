import type { ComponentType, ReactNode } from 'react';

import type { Json, JsonObject } from './json.ts';
import type { LayoutDraft, PaneNode, SplitDraft, PaneDraft } from './model.ts';
import type { NodeType } from './nodes.ts';
import type { WorkspaceStore } from './store.ts';

// The version of this contract. An extension built for another one is
// refused when the store is made, and listed in `store.refused`.
export const API_VERSION = 1;

// --- panes -----------------------------------------------------------------

export type PaneProps<Context extends JsonObject = JsonObject> = {
  pane: PaneNode<Context>;
  // True while this is the pane in use.
  focused: boolean;
  store: WorkspaceStore;
};

export type PaneDefinition<Context extends JsonObject = JsonObject> = {
  title: string;
  description?: string;
  icon?: ComponentType<{ className?: string }>;
  // What the pane shows. May be React.lazy.
  Visual: ComponentType<PaneProps<Context>>;
  // The context a new pane of this kind starts with.
  initialContext?: Context;
  // The registered frame drawn around it: 'default' unless set, 'none' for
  // a pane that draws everything itself (bars, overlays).
  frame?: string;
  // Only one of this kind is open at a time: opening it again focuses it.
  single?: boolean;
  // Hidden from "open a pane" lists. Chrome uses this.
  internal?: boolean;
};

export function definePane<Context extends JsonObject = JsonObject>(
  pane: PaneDefinition<Context>
): PaneDefinition<Context> {
  return pane;
}

// What a registered frame is given: the pane and its rendered body.
export type PaneFrameProps = PaneProps & {
  definition: PaneDefinition;
  children: ReactNode;
};

// --- commands ----------------------------------------------------------------
// A minimal contract so that chrome never reaches into the store. The typed
// command language (arguments, parsing, help) builds on this.

export type ParamSpec = {
  type: 'string' | 'number' | 'boolean';
  description?: string;
  required?: boolean;
  // The values to offer, for a palette or completion.
  options?: (store: WorkspaceStore) => readonly string[];
};

export type CommandArgs = { readonly [name: string]: Json | undefined };

export type CommandDefinition<Args extends CommandArgs = CommandArgs> = {
  title: string;
  description?: string;
  // One entry per argument, in the order they are typed on a command line.
  params?: { [Name in keyof Args]-?: ParamSpec };
  // False for a command that changes nothing worth undoing.
  history?: boolean;
  // Hidden from the palette.
  internal?: boolean;
  run(store: WorkspaceStore, args: Args): void;
};

export function defineCommand<Args extends CommandArgs = {}>(
  command: CommandDefinition<Args>
): CommandDefinition<Args> {
  return command;
}

// --- layouts and frames ------------------------------------------------------

// A layout is the content of the workspace: panes and splits.
export type LayoutDefinition = {
  title: string;
  description?: string;
  build(): PaneDraft | SplitDraft;
};

// A frame is the chrome around the content: any tree with one `content()`.
export type FrameDefinition = {
  title: string;
  description?: string;
  build(): LayoutDraft;
};

export type KeyBinding = {
  // 'mod+k', 'mod+shift+z', 'escape'. `mod` is Cmd on macOS, Ctrl elsewhere.
  key: string;
  command: string;
  args?: CommandArgs;
};

// --- the extension -----------------------------------------------------------

export type WorkspaceExtension = {
  // Namespaces everything the extension registers.
  id: string;
  apiVersion: number;
  // Registered as `<id>.<name>`.
  panes?: { [name: string]: PaneDefinition<any> };
  commands?: { [name: string]: CommandDefinition<any> };
  layouts?: { [name: string]: LayoutDefinition };
  frames?: { [name: string]: FrameDefinition };
  // Registered as `<category>:<name>`, from each node's definition.
  nodes?: readonly NodeType<any>[];
  // Registered under the bare name, so one extension can replace 'default'.
  paneFrames?: { [name: string]: ComponentType<PaneFrameProps> };
  keys?: readonly KeyBinding[];
  // The pane kind shown where the content is when no pane is open.
  empty?: string;
};

// An extension is the default export of a package. It registers nothing by
// being imported: the host passes it to `createWorkspaceStore`.
export function defineExtension<const Extension extends WorkspaceExtension>(
  extension: Extension
): Extension {
  return extension;
}
