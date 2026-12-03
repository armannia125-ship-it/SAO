import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths so the static bundle works from any sub-path
  // (GitHub Pages serves project sites from /<repo>/).
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    // The Arena live-preview proxy serves the app from an *.e2b.app host —
    // without this allowlist vite preview rejects it with HTTP 403.
    allowedHosts: ['.e2b.app', 'localhost', '127.0.0.1'],
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: ['.e2b.app', 'localhost', '127.0.0.1'],
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
