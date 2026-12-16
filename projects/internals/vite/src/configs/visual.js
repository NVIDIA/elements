import process from 'process';

import { hideExpectedTestConsoleMessage } from './console.js';

/** @type {import('vite').UserConfig} */
export const libraryVisualTestConfig = {
  logLevel: 'info',
  cacheDir: 'node_modules/.vite-visual',
  optimizeDeps: {
    include: ['vitest > expect-type']
  },
  server: {
    fs: {
      strict: false,
      allow: [process.cwd(), '/']
    }
  },
  test: {
    runner: '@internals/vite/runners/visual-test.js',
    retry: 2,
    isolate: false,
    fileParallelism: false,
    maxWorkers: process.env.CI ? 1 : undefined,
    maxConcurrency: process.env.CI ? 1 : undefined,
    reporters: [
      'default',
      'junit',
      'json',
      [
        'github-actions',
        {
          jobSummary: {
            enabled: false
          }
        }
      ]
    ],
    setupFiles: ['@internals/vite/setup/visual.js'],
    outputFile: {
      json: './coverage/visual/summary.json',
      junit: './coverage/visual/junit.xml'
    },
    testTimeout: 60000,
    hookTimeout: 60000,
    server: {
      deps: {
        external: ['**/node_modules/**']
      }
    },
    onConsoleLog: hideExpectedTestConsoleMessage
  }
};
