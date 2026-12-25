import { resolve } from 'path';
import { mergeConfig } from 'vitest/config';

import { libraryTestConfig } from '@internals/vite/configs/test.js';

const config = mergeConfig(libraryTestConfig, {
  root: import.meta.dirname,
  resolve: {
    alias: { '@nvidia-elements/scene': resolve(import.meta.dirname, './src') }
  },
  test: {
    include: ['./build/**/*.test.ts', './src/**/*.test.ts', './performance/webgpu/**/*.test.ts'],
    setupFiles: [],
    coverage: {
      thresholds: {
        lines: 90,
        branches: 90,
        functions: 90,
        statements: 90
      }
    }
  }
});

config.test.setupFiles = [];

export default config;
