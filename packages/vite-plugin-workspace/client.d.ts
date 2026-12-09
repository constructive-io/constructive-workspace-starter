declare module 'virtual:workspace-extensions' {
  import type { WorkspaceExtension } from '@constructive-workspace/core';

  // The extensions of the packages this app depends on, in the order the
  // plugin was given, then the order of the app's package.json.
  const extensions: readonly WorkspaceExtension[];
  export default extensions;
}
