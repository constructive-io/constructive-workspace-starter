'use client';

import { useIsPresent } from 'motion/react';
import {
  ArrowUpRight,
  Keyboard,
  Layers3,
  LayoutTemplate,
  PanelLeft,
  Settings2,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { Button } from '@constructive-io/ui/button';
import { Kbd } from '@constructive-io/ui/kbd';
import {
  API_VERSION,
  arg,
  defineCommand,
  defineExtension,
  setTransient,
  type PaneProps,
  type SettingsSectionProps,
} from '@constructive-workspace/core';
import { useWorkspace } from '@constructive-workspace/core/react';
import { OnboardingWizard } from './onboarding.tsx';
import { SettingsWindow, SettingsGroup, SettingsRow } from './settings.tsx';

function OnboardingPane({ store }: PaneProps) {
  const present = useIsPresent();
  return (
    <OnboardingWizard
      store={store}
      open={present}
      onOpenChange={(open) => {
        if (!open) store.run('workspace.dismiss');
      }}
      onComplete={() => store.run('chrome.completeOnboarding')}
    />
  );
}

function SettingsPane({ store, pane }: PaneProps) {
  const present = useIsPresent();
  const backgrounded = useWorkspace(
    (state) => state.overlay.at(-1)?.id !== pane.id
  );
  const section = useWorkspace(
    (state) => state.transient.chrome?.settingsSection
  );
  return (
    <SettingsWindow
      key={typeof section === 'string' ? section : ''}
      store={store}
      className={backgrounded ? 'pointer-events-none blur-sm' : undefined}
      initialSection={typeof section === 'string' ? section : undefined}
      open={present}
      onOpenChange={(open) => {
        if (!open) store.run('workspace.dismiss');
      }}
    />
  );
}

function WelcomeStep() {
  return (
    <SettingsGroup>
      <SettingsRow
        icon={Layers3}
        title="Your tools, together"
        description="Bring your work into one calm, connected space."
      />
      <SettingsRow
        icon={LayoutTemplate}
        title="A layout that fits your work"
        description="Open panes side by side, switch layouts, and keep context close."
      />
      <SettingsRow
        icon={SlidersHorizontal}
        title="Make it your own"
        description="Add plugins and revisit their preferences in Settings at any time."
      />
    </SettingsGroup>
  );
}

function Shortcuts() {
  return (
    <SettingsGroup>
      <SettingsRow
        icon={Sparkles}
        title="Find any command"
        description="Search actions without leaving your work."
      >
        <Kbd>⌘ / Ctrl K</Kbd>
      </SettingsRow>
      <SettingsRow
        icon={PanelLeft}
        title="A little more room"
        description="Collapse or expand your sidebar."
      >
        <Kbd>⌘ / Ctrl \</Kbd>
      </SettingsRow>
      <SettingsRow
        icon={Settings2}
        title="Come back to Settings"
        description="Your preferences are always a shortcut away."
      >
        <Kbd>⌘ / Ctrl ,</Kbd>
      </SettingsRow>
    </SettingsGroup>
  );
}

function GeneralSettings({ store }: SettingsSectionProps) {
  return (
    <div className="space-y-7">
      <SettingsGroup title="Your workspace">
        <SettingsRow
          icon={Layers3}
          title="Built around the way you work"
          description="An open workspace. Extend it with the tools you need."
        />
        <SettingsRow
          icon={Sparkles}
          title="Workspace setup"
          description="Take another look around, or finish setting things up."
        >
          <Button
            variant="secondary"
            size="sm"
            className="rounded-lg"
            onClick={() => store.run('chrome.onboard')}
          >
            Open setup
            <ArrowUpRight className="size-3.5" />
          </Button>
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title="Installed extensions">
        {store.registry.extensions.map((extension) => (
          <SettingsRow
            key={extension.id}
            title={extension.id}
            description={`${Object.keys(extension.panes ?? {}).length} panes · ${Object.keys(extension.settingsSections ?? {}).length} settings sections`}
          />
        ))}
      </SettingsGroup>
    </div>
  );
}

/** Kept separate so hosts can register only their own setup and settings. */
export const preferenceContributions = defineExtension({
  id: 'chrome',
  apiVersion: API_VERSION,
  onboardingSteps: {
    welcome: {
      title: 'Make room for your next idea',
      description:
        'A thoughtful space for your tools, your projects, and whatever comes next.',
      icon: Layers3,
      order: -1000,
      Visual: WelcomeStep,
    },
    shortcuts: {
      title: 'A few keys to get around',
      description: 'Less reaching for menus. More time in your flow.',
      icon: Keyboard,
      order: 1000,
      Visual: Shortcuts,
    },
  },
  settingsSections: {
    general: {
      title: 'General',
      description: 'A few essentials to help you feel at home.',
      icon: Settings2,
      order: -1000,
      keywords: ['setup', 'onboarding', 'extensions', 'plugins'],
      Visual: GeneralSettings,
    },
    shortcuts: {
      title: 'Keyboard shortcuts',
      description: 'Small shortcuts for a smoother day.',
      icon: Keyboard,
      order: 1000,
      keywords: ['keys', 'commands', 'sidebar'],
      Visual: Shortcuts,
    },
  },
  panes: {
    onboarding: {
      title: 'Workspace setup',
      Visual: OnboardingPane,
      frame: 'none',
      internal: true,
      single: true,
    },
    settings: {
      title: 'Settings',
      Visual: SettingsPane,
      frame: 'none',
      internal: true,
      single: true,
    },
  },
  commands: {
    onboard: defineCommand({
      title: 'Set up workspace',
      history: false,
      run(store) {
        store.run('workspace.overlay', { kind: 'chrome.onboarding' });
      },
    }),
    settings: defineCommand({
      title: 'Open settings',
      history: false,
      args: {
        section: arg
          .string()
          .optional()
          .options((store) => [...store.registry.settingsSections.keys()]),
      },
      run(store, { section }) {
        if (section && !store.registry.settingsSections.has(section))
          throw new Error(`There is no settings section "${section}".`);
        setTransient(store, 'chrome', {
          ...store.getState().transient.chrome,
          settingsSection: section ?? null,
        });
        store.run('workspace.overlay', { kind: 'chrome.settings' });
      },
    }),
    completeOnboarding: defineCommand({
      title: 'Finish workspace setup',
      history: false,
      internal: true,
      run(store) {
        setTransient(store, 'chrome', {
          ...store.getState().transient.chrome,
          onboardingCompleted: true,
        });
        store.run('workspace.dismiss');
      },
    }),
  },
});
