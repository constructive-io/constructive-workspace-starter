'use client';

import { useIsPresent } from 'motion/react';
import {
  ArrowUpRight,
  Blocks,
  Info,
  Keyboard,
  Layers3,
  LayoutTemplate,
  Monitor,
  Moon,
  PanelLeft,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Sun,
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
  type WorkspaceStore,
} from '@constructive-workspace/core';
import { useWorkspace } from '@constructive-workspace/core/react';
import { OnboardingWizard } from './onboarding.tsx';
import {
  SectionHeading,
  Segmented,
  SettingsWindow,
  SettingsGroup,
  SettingsRow,
  useThemeMode,
  type ThemeMode,
} from './settings.tsx';
import type { PreferencesOptions } from './settings-host.ts';
import { attempt } from './panes.tsx';

/** Keys intentionally discard async results, so host commands publish failures themselves. */
function requestHost(
  store: WorkspaceStore,
  action: () => void | Promise<void>
) {
  setTransient(store, 'chrome', {
    ...store.getState().transient.chrome,
    error: null,
  });
  const failure = (error: unknown): never => {
    setTransient(store, 'chrome', {
      ...store.getState().transient.chrome,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  };
  try {
    const result = action();
    return result instanceof Promise ? result.catch(failure) : result;
  } catch (error) {
    return failure(error);
  }
}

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
      className={backgrounded ? 'invisible pointer-events-none' : undefined}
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
    <div className="space-y-6">
      {[
        {
          icon: Layers3,
          title: 'Your tools, together',
          description: 'Keep everything you need in one place.',
        },
        {
          icon: LayoutTemplate,
          title: 'Room to work',
          description: 'Arrange your tools side by side.',
        },
        {
          icon: SlidersHorizontal,
          title: 'Make it yours',
          description: 'Add extensions. Adjust things in Settings.',
        },
      ].map(({ icon: Icon, title, description }) => (
        <div key={title} className="flex items-center gap-5">
          <Icon
            aria-hidden="true"
            className="size-6 shrink-0 text-foreground"
            strokeWidth={1.5}
          />
          <div>
            <p className="text-[14px] font-medium">{title}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
              {description}
            </p>
          </div>
        </div>
      ))}
    </div>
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
  const { themeMode, setThemeMode } = useThemeMode();
  return (
    <div className="space-y-6">
      <SectionHeading
        title="General"
        description="Appearance and workspace setup."
      />
      <SettingsGroup title="Appearance" divided>
        <SettingsRow
          icon={Sun}
          title="Theme"
          description="Follow your system appearance or choose light or dark."
        >
          <Segmented<ThemeMode>
            ariaLabel="Theme"
            value={themeMode}
            onChange={setThemeMode}
            options={[
              {
                value: 'system',
                label: 'System',
                icon: <Monitor className="size-3" />,
              },
              {
                value: 'light',
                label: 'Light',
                icon: <Sun className="size-3" />,
              },
              {
                value: 'dark',
                label: 'Dark',
                icon: <Moon className="size-3" />,
              },
            ]}
          />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title="Your workspace" divided>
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
            onClick={() => {
              void attempt(store, () => store.run('chrome.onboard'));
            }}
          >
            Open setup
            <ArrowUpRight className="size-3.5" />
          </Button>
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
}

function ShortcutSettings() {
  return (
    <div>
      <SectionHeading
        title="Keyboard shortcuts"
        description="Small shortcuts for a smoother day."
      />
      <Shortcuts />
    </div>
  );
}

function AboutSettings({
  store,
  about,
}: SettingsSectionProps & { about: PreferencesOptions['about'] }) {
  return (
    <div>
      <SectionHeading title="About" description="Version and extensions." />
      <SettingsGroup divided>
        <SettingsRow title={about?.name ?? 'Constructive Workspace'}>
          {about?.version && (
            <span className="text-sm tabular-nums text-muted-foreground">
              {about.version}
            </span>
          )}
        </SettingsRow>
        <SettingsRow title="Installed extensions">
          <span className="text-sm tabular-nums text-muted-foreground">
            {store.registry.extensions.length}
          </span>
        </SettingsRow>
      </SettingsGroup>
    </div>
  );
}

/** Kept separate so hosts can register only their own setup and settings. */
export function createPreferenceContributions(
  options: PreferencesOptions = {}
) {
  return defineExtension({
    id: 'chrome',
    apiVersion: API_VERSION,
    onboardingSteps: {
      welcome: {
        title: 'Welcome to Workspace',
        description: 'A place for your tools, projects, and ideas.',
        icon: Blocks,
        order: -1000,
        Visual: WelcomeStep,
      },
      shortcuts: {
        title: 'Keyboard shortcuts',
        description: 'Your everyday actions, a little closer.',
        icon: Keyboard,
        order: 1000,
        Visual: Shortcuts,
      },
    },
    settingsSections: {
      general: {
        title: 'General',
        description: 'Manage your workspace appearance and setup.',
        icon: Settings2,
        order: -1000,
        keywords: [
          'setup',
          'onboarding',
          'theme',
          'appearance',
          'dark',
          'light',
        ],
        Visual: GeneralSettings,
      },
      shortcuts: {
        title: 'Keyboard shortcuts',
        description: 'Small shortcuts for a smoother day.',
        icon: Keyboard,
        order: 1000,
        keywords: ['keys', 'commands', 'sidebar'],
        Visual: ShortcutSettings,
      },
      about: {
        title: 'About',
        description: 'Version and extensions.',
        group: 'System',
        icon: Info,
        order: 2000,
        keywords: ['version', 'extensions', 'plugins'],
        Visual: ({ store }) => (
          <AboutSettings store={store} about={options.about} />
        ),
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
        run(store, _args, { services }) {
          if (options.onboardingHost === 'main-window') {
            return requestHost(store, () => {
              if (!services.settingsHost?.openOnboarding)
                throw new Error(
                  'The host cannot open setup in the main window.'
                );
              return services.settingsHost.openOnboarding();
            });
          }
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
        run(store, { section }, { services }) {
          if (section && !store.registry.settingsSections.has(section))
            throw new Error(`There is no settings section "${section}".`);
          if (options.settingsHost === 'native') {
            return requestHost(store, () => {
              if (!services.settingsHost)
                throw new Error('No native Settings host is configured.');
              return services.settingsHost.openSettings({ section });
            });
          }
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
}

export const preferenceContributions = createPreferenceContributions();
