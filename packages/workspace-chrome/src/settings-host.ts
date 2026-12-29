/** Only a section identifier crosses the host boundary, never form values. */
export type SettingsOpenRequest = { section?: string };

export type SettingsHost = {
  /** Open or focus the host's real OS window. Rejections surface as command errors. */
  openSettings: (request: SettingsOpenRequest) => void | Promise<void>;
  /** From a detached Settings renderer: focus the main app and start setup there. */
  openOnboarding?: () => void | Promise<void>;
};

declare module '@constructive-workspace/core' {
  interface WorkspaceServices {
    settingsHost?: SettingsHost;
  }
}

export type PreferencesOptions = {
  /** Defaults to the browser's in-app dialog. No platform sniffing. */
  settingsHost?: 'in-app' | 'native';
  /** Only the detached Settings renderer forwards setup to the main app. */
  onboardingHost?: 'in-app' | 'main-window';
  /** Shown in Settings → About. */
  about?: { name: string; version?: string };
};

export const SETTINGS_WINDOW_SIZE = {
  width: 860,
  height: 620,
  minWidth: 720,
  minHeight: 500,
} as const;

export type WindowRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Centers the native Settings window over the main window bounds when available. */
export function computeSettingsBounds(parentBounds: WindowRect | null): {
  width: number;
  height: number;
  x?: number;
  y?: number;
} {
  const { width, height } = SETTINGS_WINDOW_SIZE;
  if (!parentBounds) return { width, height };
  return {
    x: Math.round(parentBounds.x + (parentBounds.width - width) / 2),
    y: Math.round(parentBounds.y + (parentBounds.height - height) / 2),
    width,
    height,
  };
}

export function buildSettingsWindowQuery(
  section?: string,
  dark?: boolean
): Record<string, string> {
  const trimmed = section?.trim();
  return {
    window: 'settings',
    ...(trimmed ? { section: trimmed } : {}),
    ...(typeof dark === 'boolean' ? { theme: dark ? 'dark' : 'light' } : {}),
  };
}

export function buildSettingsWindowUrl(
  baseUrl: string,
  section?: string,
  dark?: boolean
): string {
  const url = new URL(baseUrl);
  const query = buildSettingsWindowQuery(section, dark);
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}
