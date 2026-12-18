import type { ComponentPropsWithRef, ComponentType, ReactNode } from 'react';

import type { ArgShape, ArgsOf, CommandInput } from './args.ts';
import type { JsonObject } from './json.ts';
import type {
  LayoutDraft,
  LayoutNode,
  PaneDraft,
  PaneNode,
  SplitDraft,
  TabsDraft,
  TabsNode,
} from './model.ts';
import type { KeyPress, KeyRegion } from './keys.ts';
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
  // False for a pane that "open in the target" should not land on: a
  // sidebar, an inspector. A pane can say otherwise for itself.
  targetable?: boolean;
  // Hidden from "open a pane" lists. Chrome uses this.
  internal?: boolean;
  // Keys that work while a pane of this kind is the one in use. Each is
  // registered with `when.pane` set to this kind.
  keys?: readonly KeyBinding[];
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

// What the registered tab bar is given: the group, the tab that is shown
// and its rendered body.
export type TabsProps = {
  tabs: TabsNode;
  shown: PaneNode;
  store: WorkspaceStore;
  children: ReactNode;
};

export type LayoutNodeFrameProps = Pick<
  ComponentPropsWithRef<'div'>,
  'children' | 'ref' | 'style'
> & {
  node: LayoutNode;
  direction?: 'row' | 'column';
  [attribute: `data-workspace-${string}`]: string | undefined;
};

export type WorkspaceMotion = {
  Presence: ComponentType<{
    children: ReactNode;
    layer: 'layout' | 'overlay';
  }>;
  NodeFrame: ComponentType<LayoutNodeFrameProps>;
};

// --- commands ----------------------------------------------------------------
// A command is a named, typed action. Its arguments are declared once with
// `arg.*` (see args.ts): that gives `run` its types, `store.run` its checks,
// and the command line its syntax, help and completion.

// What the host gives commands to work with outside the workspace: files,
// processes, a backend. Empty here; an app or an extension adds to it by
// declaration merging, and the host passes the services to the store.
//
//   declare module '@constructive-workspace/core' {
//     interface WorkspaceServices { files: { read(path: string): Promise<string> } }
//   }
export interface WorkspaceServices {}

export type CommandContext = {
  // The full name the command was registered under.
  name: string;
  services: WorkspaceServices;
  // Aborted when whoever ran the command no longer wants the result.
  signal: AbortSignal;
  // Adds a line to what the command says. A returned string does the same.
  print(text: string): void;
  // Set when a key ran the command: `key.pass()` says the key was not for
  // it, and the key goes on to the next binding. See keys.ts.
  key?: KeyPress;
};

// What a command gives back: nothing, or text to show. A command that does
// work outside the workspace is async and gives a promise of the same.
export type CommandOutput = string | void;
export type CommandResult = CommandOutput | Promise<CommandOutput>;

export type CommandDefinition<
  Shape extends ArgShape = ArgShape,
  Result extends CommandResult = CommandResult,
> = {
  title: string;
  description?: string;
  // In the order bare words are read on a command line.
  args?: Shape;
  // False for a command that changes nothing worth undoing.
  history?: boolean;
  // Hidden from the palette, help and completion.
  internal?: boolean;
  run(
    store: WorkspaceStore,
    args: ArgsOf<Shape>,
    context: CommandContext
  ): Result;
};

// `any`: a registry holds commands of every shape.
export type AnyCommand = CommandDefinition<any, any>;

export function defineCommand<
  const Shape extends ArgShape = {},
  Result extends CommandResult = CommandResult,
>(command: CommandDefinition<Shape, Result>): CommandDefinition<Shape, Result> {
  const entries = Object.entries(command.args ?? {});
  const letters = new Set<string>();
  entries.forEach(([name, { spec }], index) => {
    if (spec.alias) {
      if (letters.has(spec.alias))
        throw new Error(`Alias -${spec.alias} is used twice (${name}).`);
      letters.add(spec.alias);
    }
    const later = entries.slice(index + 1);
    if (
      spec.type === 'array' &&
      later.some(([, other]) => other.spec.type !== 'boolean')
    )
      throw new Error(
        `${name} is a list, so it is declared after every argument but flags.`
      );
  });
  return command;
}

// --- layouts and frames ------------------------------------------------------

// A layout is the content of the workspace: panes and splits.
export type LayoutDefinition = {
  title: string;
  description?: string;
  build(): PaneDraft | SplitDraft | TabsDraft;
};

// A frame is the chrome around the content: any tree with one `content()`.
export type FrameDefinition = {
  title: string;
  description?: string;
  build(): LayoutDraft;
};

// Where a key binding works. Everything named must be so. The innermost
// thing named is the binding's level on the path a key takes:
// selection, pane, tabs, region, and with no `when` the workspace.
export type KeyWhen = {
  // The pane in use is of this kind ('files.editor').
  pane?: string;
  // The pane in use has this id.
  id?: string;
  // Something is selected in the pane in use.
  selection?: true;
  // The pane in use is in a group of tabs.
  tabs?: true;
  // The pane in use is in the content, the frame or the overlay.
  region?: KeyRegion;
};

export type KeyBinding = {
  // 'mod+k', 'mod+shift+z', 'escape', 'ctrl+`'. `mod` is Cmd on macOS and
  // Ctrl elsewhere; `ctrl` is the Control key everywhere.
  key: string;
  command: string;
  args?: CommandInput;
  // Left out, the binding is at the workspace level: it works everywhere,
  // after every more specific binding has had the key.
  when?: KeyWhen;
  // True lets the key go on to the next level after the command ran.
  // Left out, a key that ran a command stops there.
  propagate?: boolean;
  // False leaves the host's own action for the key alone (a browser's
  // shortcut, typing the character) even though the command ran.
  preventDefault?: boolean;
};

// --- the extension -----------------------------------------------------------

export type SettingsSectionProps = { store: WorkspaceStore };

export type SettingsSectionDefinition = {
  title: string;
  description?: string;
  icon?: ComponentType<{ className?: string }>;
  /** Solid CSS color for the icon tile. Chrome chooses a contrasting foreground. */
  iconBackground?: string;
  group?: string;
  keywords?: readonly string[];
  order?: number;
  Visual: ComponentType<SettingsSectionProps>;
};

export type OnboardingNavigation = {
  disabled?: boolean;
  nextLabel?: string;
  // Return false to stay on this step. Rejections are shown by the wizard.
  onNext?: () => void | boolean | Promise<void | boolean>;
};

export type OnboardingStepProps = SettingsSectionProps & {
  // Set from an effect, not during render. The step stays mounted on Back.
  setNavigation: (navigation: OnboardingNavigation) => void;
};

export type OnboardingStepDefinition = {
  title: string;
  description?: string;
  icon?: ComponentType<{ className?: string }>;
  /** Optional solid hero-tile color. Chrome chooses a contrasting foreground. */
  iconBackground?: string;
  order?: number;
  optional?: boolean;
  nextLabel?: string;
  Visual: ComponentType<OnboardingStepProps>;
};

export type WorkspaceExtension = {
  // Namespaces everything the extension registers.
  id: string;
  apiVersion: number;
  // Registered as `<id>.<name>`.
  panes?: { [name: string]: PaneDefinition<any> };
  commands?: { [name: string]: AnyCommand };
  layouts?: { [name: string]: LayoutDefinition };
  frames?: { [name: string]: FrameDefinition };
  // Contributions are namespaced just like panes. Chrome supplies the UI;
  // extensions own their forms, validation and persistence, including secrets.
  onboardingSteps?: { [name: string]: OnboardingStepDefinition };
  settingsSections?: { [name: string]: SettingsSectionDefinition };
  // Registered as `<category>:<name>`, from each node's definition.
  nodes?: readonly NodeType<any>[];
  // Registered under the bare name, so one extension can replace 'default'.
  paneFrames?: { [name: string]: ComponentType<PaneFrameProps> };
  // What is drawn around a group of tabs. The last extension to give one
  // wins; with none, a group shows its tab and no bar.
  tabBar?: ComponentType<TabsProps>;
  // Optional rendering hooks for layout and overlay presence; core owns the tree.
  motion?: WorkspaceMotion;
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
