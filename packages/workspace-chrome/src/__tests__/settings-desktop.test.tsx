// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API_VERSION,
  createWorkspaceStore,
  defineExtension,
} from '@constructive-workspace/core';
import { createChrome } from '../index.tsx';
import {
  SETTINGS_WINDOW_SIZE,
  SectionHeading,
  Segmented,
  SettingsPanel,
  SettingsWindow,
  SubHeading,
  buildSettingsWindowQuery,
  buildSettingsWindowUrl,
  canGoBack,
  canGoForward,
  computeSettingsBounds,
  createSettingsHistory,
  currentSection,
  setThemeMode,
  settingsHistoryReducer,
} from '../settings.tsx';

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(async () => {
  for (const root of roots.splice(0)) await act(() => root.unmount());
  document.body.innerHTML = '';
  setThemeMode('system');
  document.documentElement.classList.remove('dark');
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

async function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value'
  )!.set!;
  await act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('settings-history', () => {
  it('pushes unique sections, navigates back/forward, and truncates forward stack on branch', () => {
    let state = createSettingsHistory('general');
    expect(currentSection(state)).toBe('general');
    expect(canGoBack(state)).toBe(false);
    expect(canGoForward(state)).toBe(false);

    expect(
      settingsHistoryReducer(state, { type: 'PUSH', section: 'general' })
    ).toBe(state);

    state = settingsHistoryReducer(state, { type: 'PUSH', section: 'account' });
    state = settingsHistoryReducer(state, {
      type: 'PUSH',
      section: 'shortcuts',
    });
    expect(currentSection(state)).toBe('shortcuts');
    expect(canGoBack(state)).toBe(true);
    expect(canGoForward(state)).toBe(false);

    state = settingsHistoryReducer(state, { type: 'BACK' });
    expect(currentSection(state)).toBe('account');
    expect(canGoForward(state)).toBe(true);

    state = settingsHistoryReducer(state, { type: 'PUSH', section: 'models' });
    expect(state.entries).toEqual(['general', 'account', 'models']);
    expect(canGoForward(state)).toBe(false);
  });

  it('drops subview entries on LEAVE_SUBVIEW and falls back cleanly', () => {
    let state = createSettingsHistory('providers');
    state = settingsHistoryReducer(state, {
      type: 'PUSH',
      section: 'provider-detail',
    });
    state = settingsHistoryReducer(state, {
      type: 'LEAVE_SUBVIEW',
      subview: 'provider-detail',
      fallback: 'providers',
    });
    expect(state.entries).toEqual(['providers']);
    expect(currentSection(state)).toBe('providers');
  });
});

describe('settings-host helpers', () => {
  it('centers native Settings window bounds over the main window', () => {
    expect(computeSettingsBounds(null)).toEqual({
      width: SETTINGS_WINDOW_SIZE.width,
      height: SETTINGS_WINDOW_SIZE.height,
    });
    expect(
      computeSettingsBounds({ x: 100, y: 50, width: 1200, height: 800 })
    ).toEqual({
      x: 270,
      y: 140,
      width: 860,
      height: 620,
    });
  });

  it('builds settings query params and URLs', () => {
    expect(buildSettingsWindowQuery('account', true)).toEqual({
      window: 'settings',
      section: 'account',
      theme: 'dark',
    });
    expect(
      buildSettingsWindowUrl('http://localhost:5173/', 'general', false)
    ).toBe(
      'http://localhost:5173/?window=settings&section=general&theme=light'
    );
  });
});

describe('SettingsPanel Desktop patterns', () => {
  function makeStore() {
    const extra = defineExtension({
      id: 'acme',
      apiVersion: API_VERSION,
      settingsSections: {
        account: {
          title: 'Account',
          description: 'Manage your account.',
          group: 'Workspace',
          Visual: () => (
            <div>
              <SectionHeading
                title="Account"
                description="Sign in and manage credentials."
              />
              <SubHeading title="Profile" />
              <p>Account body</p>
            </div>
          ),
        },
      },
    });
    return createWorkspaceStore({ extensions: [createChrome(), extra] });
  }

  it('supports Cmd/Ctrl+F, Enter to jump, Cmd/Ctrl+[ and ], and Escape to clear search before closing', async () => {
    const store = makeStore();
    const onClose = vi.fn();
    await render(<SettingsPanel store={store} onClose={onClose} />);

    await act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'f', metaKey: true, bubbles: true })
      );
    });
    const search = document.querySelector<HTMLInputElement>(
      'input[aria-label="Search settings"]'
    )!;
    expect(document.activeElement).toBe(search);

    await setInputValue(search, 'account');
    expect(
      document.querySelector('button[aria-label="Clear search"]')
    ).toBeTruthy();

    await act(() => {
      search.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
    });
    expect(document.querySelector('h2')?.textContent).toBe('Account');
    expect(search.value).toBe('account');

    await act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: '[', metaKey: true, bubbles: true })
      );
    });
    expect(document.querySelector('h2')?.textContent).toBe('General');
    // The query no longer matches the section navigated back to.
    expect(search.value).toBe('');

    await act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: ']', metaKey: true, bubbles: true })
      );
    });
    expect(document.querySelector('h2')?.textContent).toBe('Account');

    await setInputValue(search, 'short');
    await act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    expect(search.value).toBe('');
    expect(onClose).not.toHaveBeenCalled();

    await act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(['panel', 'dialog'])(
    'leaves Escape to a text field inside a section (%s)',
    async (host) => {
      const store = createWorkspaceStore({
        extensions: [
          createChrome(),
          defineExtension({
            id: 'acme',
            apiVersion: API_VERSION,
            settingsSections: {
              keys: {
                title: 'Keys',
                Visual: () => <input aria-label="API key" />,
              },
            },
          }),
        ],
      });
      const close = vi.fn();
      await render(
        host === 'panel' ? (
          <SettingsPanel
            store={store}
            initialSection="acme.keys"
            onClose={close}
          />
        ) : (
          <SettingsWindow
            store={store}
            initialSection="acme.keys"
            open
            onOpenChange={close}
          />
        )
      );
      const escape = (target: Element) =>
        act(() => {
          target.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
          );
        });

      const field = document.querySelector<HTMLInputElement>(
        'input[aria-label="API key"]'
      )!;
      field.focus();
      await escape(field);
      expect(close).not.toHaveBeenCalled();

      const search = document.querySelector<HTMLInputElement>(
        'input[aria-label="Search settings"]'
      )!;
      search.focus();
      await escape(search);
      expect(close).toHaveBeenCalled();
    }
  );

  it('shows one heading per section and lists no extension ids', async () => {
    const store = createWorkspaceStore({
      extensions: [createChrome({ about: { name: 'Acme', version: '1.2.3' } })],
    });
    await render(<SettingsPanel store={store} />);
    const content = () =>
      [...document.querySelectorAll<HTMLElement>('main h3')].filter(
        (heading) => !heading.closest('[hidden]')
      );
    expect(content()[0]?.textContent).toBe('General');
    expect(document.body.textContent).not.toContain(
      'Manage your workspace and extensions.'
    );
    expect(document.body.textContent).not.toContain('Installed extensions');

    const about = [...document.querySelectorAll('nav button')].find(
      (item) => item.textContent === 'About'
    ) as HTMLButtonElement;
    await act(() => about.click());
    expect(content()[0]?.textContent).toBe('About');
    expect(document.querySelector('main')?.textContent).toContain('Acme1.2.3');
  });

  it('switches Appearance theme mode via Segmented control in General settings', async () => {
    const store = makeStore();
    await render(<SettingsPanel store={store} />);

    const radios = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ];
    const darkRadio = radios.find((el) => el.textContent?.includes('Dark'))!;
    const lightRadio = radios.find((el) => el.textContent?.includes('Light'))!;

    await act(() => darkRadio.click());
    expect(darkRadio.getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    await act(() => lightRadio.click());
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('supports keyboard arrow navigation in Segmented radiogroup', async () => {
    const onChange = vi.fn();
    await render(
      <Segmented
        ariaLabel="Mode"
        value="a"
        onChange={onChange}
        options={[
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
          { value: 'c', label: 'C' },
        ]}
      />
    );
    const group = document.querySelector('[role="radiogroup"]')!;
    await act(() => {
      group.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      );
    });
    expect(onChange).toHaveBeenCalledWith('b');
    await act(() => {
      group.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
      );
    });
    expect(onChange).toHaveBeenCalledWith('c');
  });
});
