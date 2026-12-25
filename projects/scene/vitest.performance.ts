import { defineConfig, mergeConfig } from 'vitest/config';

import { libraryPerformanceTestConfig } from '@internals/vite';

export default defineConfig(({ mode }) => {
  const config = mergeConfig(libraryPerformanceTestConfig, { root: import.meta.dirname });
  if (mode === 'webgpu-measure') {
    config.test.include = ['src/index.test.performance.ts', 'src/internal/layers/mesh/processing.test.performance.ts'];
  }
  return config;
});
