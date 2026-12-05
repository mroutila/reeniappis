/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { serviceWorker } from './build/sw-plugin.ts';

export default defineConfig({
  plugins: [preact(), serviceWorker()],
  // Relative base so the build works from a GitHub Pages sub-path.
  base: './',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
