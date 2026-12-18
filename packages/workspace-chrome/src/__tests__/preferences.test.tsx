// @vitest-environment jsdom
import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API_VERSION,
  createWorkspaceStore,
  defineExtension,
  dispatchKey,
  type OnboardingStepProps,
} from '@constructive-workspace/core';
import chrome, { createChrome } from '../index.tsx';
import { attempt, submit } from '../panes.tsx';
import { OnboardingWizard } from '../onboarding.tsx';
import { SettingsPanel, SettingsWindow } from '../settings.tsx';
import { ContrastSurface } from '../theme.tsx';

const store = () =>
  createWorkspaceStore({ extensions: [chrome], frame: 'chrome.bare' });
const roots: ReturnType<typeof createRoot>[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await act(() => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function render(ui: React.ReactNode) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  roots.push(root);
  await act(() => root.render(ui));
  return root;
}
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (item) =>
      item.textContent === name || item.getAttribute('aria-label') === name
  )!;
const click = async (name: string) =>
  act(async () => {
    button(name).click();
  });

it('keeps currentColor backgrounds independent of their contrasting icon color', async () => {
  vi.stubGlobal('CanvasRenderingContext2D', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(),
    getImageData: () => ({ data: [113, 52, 199, 255] }),
  } as unknown as CanvasRenderingContext2D);
  vi.stubGlobal('matchMedia', () => ({
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  await render(
    <div style={{ color: 'rgb(113, 52, 199)' }}>
      <ContrastSurface background="currentColor" data-testid="tile">
        <svg data-testid="glyph" />
      </ContrastSurface>
    </div>
  );
  const tile = document.querySelector<HTMLElement>('[data-testid="tile"]')!;
  const glyph = document.querySelector('[data-testid="glyph"]')!;
  expect(getComputedStyle(tile).color).toBe('rgb(113, 52, 199)');
  expect(getComputedStyle(glyph).color).toBe('rgb(255, 255, 255)');
});

describe('preferences commands', () => {
  it('publishes native shortcut failures even when key dispatch discards the rejection, and clears them on retry', async () => {
    const openSettings = vi
      .fn()
      .mockRejectedValueOnce(new Error('Window creation failed'))
      .mockResolvedValue(undefined);
    const workspace = createWorkspaceStore({
      extensions: [createChrome({ settingsHost: 'native' })],
      services: { settingsHost: { openSettings } },
    });
    dispatchKey(workspace, 'mod+,');
    await vi.waitFor(() =>
      expect(workspace.getState().transient.chrome?.error).toBe(
        'Window creation failed'
      )
    );
    dispatchKey(workspace, 'mod+,');
    expect(workspace.getState().transient.chrome?.error).toBeNull();
    expect(workspace.getState().overlay).toEqual([]);
  });

  it('routes Settings to the configured native host without opening an overlay or sharing host config', async () => {
    const openSettings = vi.fn().mockResolvedValue(undefined);
    const workspace = createWorkspaceStore({
      extensions: [createChrome({ settingsHost: 'native' })],
      services: { settingsHost: { openSettings } },
    });
    await workspace.run('chrome.settings', { section: 'chrome.shortcuts' });
    dispatchKey(workspace, 'mod+,');
    expect(openSettings.mock.calls).toEqual([
      [{ section: 'chrome.shortcuts' }],
      [{ section: undefined }],
    ]);
    expect(workspace.getState().overlay).toEqual([]);
    expect(
      workspace.getState().transient.chrome?.settingsSection
    ).toBeUndefined();
    expect(() =>
      workspace.run('chrome.settings', { section: 'missing' })
    ).toThrow('There is no settings section');
    expect(openSettings).toHaveBeenCalledTimes(2);
    workspace.run('chrome.onboard');
    expect(workspace.getState().overlay.at(-1)?.kind).toBe('chrome.onboarding');
    const browser = store();
    browser.run('chrome.settings');
    expect(browser.getState().overlay.at(-1)?.kind).toBe('chrome.settings');
    expect(openSettings).toHaveBeenCalledTimes(2);
  });

  it('reports rejected native window requests without silently falling back to an in-app dialog', async () => {
    const workspace = createWorkspaceStore({
      extensions: [
        createChrome({
          settingsHost: 'native',
        }),
      ],
      services: {
        settingsHost: {
          openSettings: () => Promise.reject(new Error('Cannot open Settings')),
        },
      },
    });
    expect(
      await attempt(workspace, () => workspace.run('chrome.settings'))
    ).toBe(false);
    expect(workspace.getState().transient.chrome?.error).toBe(
      'Cannot open Settings'
    );
    expect(await submit(workspace, 'chrome.settings')).toBe(false);
    expect(workspace.getState().transient.chrome?.error).toBe(
      'Cannot open Settings'
    );
    expect(workspace.getState().overlay).toEqual([]);
  });

  it('refuses a native or main-window mode without its host service', () => {
    const workspace = createWorkspaceStore({
      extensions: [
        createChrome({
          settingsHost: 'native',
          onboardingHost: 'main-window',
        }),
      ],
    });
    expect(() => workspace.run('chrome.settings')).toThrow(
      'No native Settings host is configured.'
    );
    expect(() => workspace.run('chrome.onboard')).toThrow(
      'The host cannot open setup in the main window.'
    );
    expect(workspace.getState().overlay).toEqual([]);
  });

  it('preserves settings deep links and setup completion through command feedback', async () => {
    const workspace = store();
    await submit(workspace, 'chrome.settings chrome.shortcuts');
    expect(workspace.getState().transient.chrome?.settingsSection).toBe(
      'chrome.shortcuts'
    );
    workspace.run('workspace.dismiss');
    workspace.run('chrome.onboard');
    workspace.run('chrome.completeOnboarding');
    await submit(workspace, 'not-a-command');
    expect(workspace.getState().transient.chrome?.onboardingCompleted).toBe(
      true
    );
    expect(workspace.getState().transient.chrome?.error).toBeDefined();
    attempt(workspace, () => 'Ready');
    expect(workspace.getState().transient.chrome?.onboardingCompleted).toBe(
      true
    );
    expect(workspace.getState().transient.chrome?.settingsSection).toBe(
      'chrome.shortcuts'
    );
    expect(workspace.getState().transient.chrome?.error).toBeUndefined();
    expect(workspace.getState().transient.chrome?.output).toBe('Ready');
    attempt(workspace, () => undefined);
    expect(workspace.getState().transient.chrome?.output).toBeUndefined();
  });
  it('opens settings by shortcut, validates deep links, and completes setup without undoing content', () => {
    const workspace = store();
    const content = workspace.getState().content;
    dispatchKey(workspace, 'mod+,');
    expect(workspace.getState().overlay.at(-1)?.kind).toBe('chrome.settings');
    expect(() =>
      workspace.run('chrome.settings', { section: 'missing' })
    ).toThrow('There is no settings section');
    workspace.run('chrome.onboard');
    workspace.run('chrome.completeOnboarding');
    expect(workspace.getState().transient.chrome?.onboardingCompleted).toBe(
      true
    );
    expect(workspace.getState().overlay.at(-1)?.kind).toBe('chrome.settings');
    expect(workspace.getState().content).toBe(content);
  });
});

describe('onboarding', () => {
  it('guards async Next, surfaces errors, and keeps a step’s local state on Back', async () => {
    let resolve: (value: boolean) => void = () => {};
    const next = vi
      .fn()
      .mockRejectedValueOnce(new Error('Check your connection'))
      .mockImplementationOnce(
        () =>
          new Promise<boolean>((done) => {
            resolve = done;
          })
      );
    function Connect({ setNavigation }: OnboardingStepProps) {
      const [count, setCount] = useState(0);
      useEffect(() => setNavigation({ onNext: next }), [setNavigation]);
      return <button onClick={() => setCount(count + 1)}>Draft {count}</button>;
    }
    const steps = new Map([
      ['plugin.connect', { title: 'Connect', Visual: Connect }],
      ['plugin.ready', { title: 'Ready', Visual: () => null }],
    ]);
    const complete = vi.fn();
    await render(
      <OnboardingWizard
        store={store()}
        steps={steps}
        open
        onOpenChange={() => {}}
        onComplete={complete}
      />
    );
    // Opening setup must not autofocus an action and show a default-button ring.
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        document.querySelector('[role="dialog"]')
      )
    );
    await click('Draft 0');
    await click('Continue');
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      'Check your connection'
    );
    await click('Continue');
    expect(button('Continue').disabled).toBe(true);
    expect(button('Set up later').disabled).toBe(true);
    await act(async () => {
      resolve(true);
    });
    expect(
      document.querySelector('[data-slot="dialog-title"]')?.textContent
    ).toBe('Ready');
    await click('Back');
    expect(button('Draft 1')).toBeDefined();
    expect(complete).not.toHaveBeenCalled();
  });

  it('supports disabled validation and optional Skip without calling onNext', async () => {
    const next = vi.fn();
    function Step({ setNavigation }: OnboardingStepProps) {
      useEffect(
        () => setNavigation({ disabled: true, onNext: next }),
        [setNavigation]
      );
      return null;
    }
    const complete = vi.fn();
    await render(
      <OnboardingWizard
        store={store()}
        steps={
          new Map([
            ['plugin.key', { title: 'Key', optional: true, Visual: Step }],
          ])
        }
        open
        onOpenChange={() => {}}
        onComplete={complete}
      />
    );
    expect(button('Open workspace').disabled).toBe(true);
    await click('Skip');
    expect(next).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledOnce();
  });

  it('does not finish after the host closes a pending step', async () => {
    let resolve: () => void = () => {};
    const next = () =>
      new Promise<void>((done) => {
        resolve = done;
      });
    function Step({ setNavigation }: OnboardingStepProps) {
      useEffect(() => setNavigation({ onNext: next }), [setNavigation]);
      return null;
    }
    const complete = vi.fn();
    const props = {
      store: store(),
      steps: new Map([['plugin.key', { title: 'Key', Visual: Step }]]),
      onOpenChange: () => {},
      onComplete: complete,
    };
    const root = await render(<OnboardingWizard {...props} open />);
    await click('Open workspace');
    await act(() => root.render(<OnboardingWizard {...props} open={false} />));
    await act(() => resolve());
    expect(complete).not.toHaveBeenCalled();
  });
});

describe('settings', () => {
  it('uses a plugin-provided icon background without a foreground choice', async () => {
    const workspace = createWorkspaceStore({
      extensions: [
        chrome,
        defineExtension({
          id: 'colored',
          apiVersion: API_VERSION,
          settingsSections: {
            tools: {
              title: 'Colored tools',
              iconBackground: '#7134c7',
              Visual: () => <p>Tools</p>,
            },
          },
        }),
      ],
    });
    await render(
      <SettingsPanel store={workspace} initialSection="colored.tools" />
    );
    const tile = button('Colored tools').querySelector('span');
    expect(tile?.style.backgroundColor).toBe('rgb(113, 52, 199)');
  });

  it.each(['missing', 'rejected'])(
    'shows %s setup host errors inside a detached Settings panel',
    async (failure) => {
      const workspace = createWorkspaceStore({
        extensions: [
          createChrome({
            settingsHost: 'native',
            onboardingHost: 'main-window',
          }),
        ],
        services: {
          settingsHost: {
            openSettings: vi.fn(),
            ...(failure === 'rejected'
              ? {
                  openOnboarding: () =>
                    Promise.reject(new Error('Cannot open setup')),
                }
              : {}),
          },
        },
      });
      await render(<SettingsPanel store={workspace} />);
      await click('Open setup');
      expect(document.querySelector('[role="alert"]')?.textContent).toBe(
        failure === 'missing'
          ? 'The host cannot open setup in the main window.'
          : 'Cannot open setup'
      );
      expect(workspace.getState().overlay).toEqual([]);
    }
  );

  it('renders standalone content without dialog context or emulated window controls and forwards setup to the main app', async () => {
    const openOnboarding = vi.fn().mockResolvedValue(undefined);
    const workspace = createWorkspaceStore({
      extensions: [
        createChrome({ settingsHost: 'native', onboardingHost: 'main-window' }),
      ],
      services: { settingsHost: { openSettings: vi.fn(), openOnboarding } },
    });
    await render(<SettingsPanel store={workspace} />);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(button('Close settings')).toBeUndefined();
    expect(document.querySelector('h2')?.textContent).toBe('General');
    await click('Open setup');
    expect(openOnboarding).toHaveBeenCalledOnce();
    expect(workspace.getState().overlay).toEqual([]);
    await click('Keyboard shortcuts');
    expect(document.querySelector('h2')?.textContent).toBe(
      'Keyboard shortcuts'
    );
  });

  it('shows plugin sections, preserves their drafts, and navigates history and search', async () => {
    function Models() {
      const [count, setCount] = useState(0);
      return (
        <button onClick={() => setCount(count + 1)}>Model draft {count}</button>
      );
    }
    const workspace = createWorkspaceStore({
      extensions: [
        chrome,
        defineExtension({
          id: 'inference',
          apiVersion: API_VERSION,
          settingsSections: {
            models: {
              title: 'Models',
              group: 'Agent',
              keywords: ['providers'],
              Visual: Models,
            },
          },
        }),
      ],
    });
    await render(
      <SettingsWindow
        store={workspace}
        initialSection="inference.models"
        open
        onOpenChange={() => {}}
      />
    );
    await click('Model draft 0');
    await click('General');
    await click('Previous settings section');
    expect(button('Model draft 1').closest('[hidden]')).toBeNull();
    await click('Next settings section');
    expect(
      document.querySelector('h2:not([data-slot="dialog-title"])')?.textContent
    ).toBe('General');
    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="Search settings"]'
    )!;
    await act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      )!.set!.call(input, 'providers');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(button('Models').getAttribute('aria-current')).toBe('page');
    expect(button('Model draft 1').closest('[hidden]')).toBeNull();
  });
});
