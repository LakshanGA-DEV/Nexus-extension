import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  build: {
    target: 'chrome121',
    modulePreload: false,
    rollupOptions: { input: { popup: resolve(import.meta.dirname, 'popup.html'), dashboard: resolve(import.meta.dirname, 'dashboard.html') } },
  },
});
