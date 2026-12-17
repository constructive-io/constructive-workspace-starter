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
};
