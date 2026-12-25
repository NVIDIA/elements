import { libraryNodeTestConfig } from './test.node.js';

export const libraryPerformanceTestConfig = {
  ...libraryNodeTestConfig,
  cacheDir: 'node_modules/.vite-performance',
  test: {
    ...libraryNodeTestConfig.test,
    include: ['src/**/*.test.performance.ts'],
    environment: 'node',
    isolate: true,
    retry: 0,
    bail: 0,
    fileParallelism: false,
    maxWorkers: 1,
    maxConcurrency: 1,
    testTimeout: 600_000,
    hookTimeout: 120_000,
    coverage: { enabled: false },
    outputFile: { json: 'coverage/performance/summary.json', junit: 'coverage/performance/junit.xml' }
  }
};
