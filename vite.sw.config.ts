import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// The service worker is bundled on its own into a single file.
export default defineConfig({
  publicDir: false,
  build: {
    target: 'chrome121',
    emptyOutDir: false,
    lib: { entry: resolve(import.meta.dirname, 'src/background/service-worker.ts'), formats: ['es'], fileName: () => 'service-worker.js' },
  },
});
