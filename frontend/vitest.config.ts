/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/__tests__/setup.ts'],
    css: false,
    pool: 'threads',
    exclude: ['e2e/**', 'e2e-tests/**', 'node_modules/**', 'dist/**'],
  },
});
