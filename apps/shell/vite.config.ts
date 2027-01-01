import { workspaceExtensions } from '@constructive-workspace/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Every dependency that declares a workspace extension is registered.
    // Chrome goes first so that other extensions can replace parts of it.
    workspaceExtensions({ first: ['@constructive-workspace/chrome'] }),
  ],
  optimizeDeps: {
    include: [
      '@constructive-io/ui > @base-ui/react > use-sync-external-store/shim',
    ],
  },
  resolve: {
    dedupe: [
      'react',
      'react-dom',
      '@constructive-workspace/core',
      '@constructive-workspace/chrome',
      '@constructive-workspace/page-context',
      '@constructive-io/ui',
    ],
  },
});
