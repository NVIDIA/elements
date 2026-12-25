import { mergeConfig } from 'vitest/config';

import { libraryNodeTestConfig } from '@internals/vite';

export default mergeConfig(libraryNodeTestConfig, {
  root: import.meta.dirname,
  test: {
    include: ['test/playback/**/*.test.ts'],
    retry: 0,
    testTimeout: 60_000,
    outputFile: { json: 'coverage/node/summary.json', junit: 'coverage/node/junit.xml' }
  }
});
