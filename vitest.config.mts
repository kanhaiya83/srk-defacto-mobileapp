import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Unit tests for pure helpers; screens are covered by the browser tests in e2e/.
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
