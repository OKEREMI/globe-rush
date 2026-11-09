import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Locally the settings come from .env; CI sets them in the workflow.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    globalSetup: ['src/test/global-setup.ts'],
    testTimeout: 30000,
  },
});
