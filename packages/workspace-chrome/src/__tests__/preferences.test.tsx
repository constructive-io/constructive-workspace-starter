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
import chrome from '../index.tsx';
import { attempt, submit } from '../panes.tsx';
import { OnboardingWizard } from '../onboarding.tsx';
import { SettingsWindow } from '../settings.tsx';

const store = () =>
  createWorkspaceStore({ extensions: [chrome], frame: 'chrome.bare' });
const roots: ReturnType<typeof createRoot>[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await act(() => root.unmount());
  document.body.innerHTML = '';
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

describe('preferences commands', () => {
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
      document.querySelector('[data-slot="dialog-title"]')?.textContent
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
