import { mergeConfig } from 'vitest/config';

import { libraryPerformanceTestConfig } from '@internals/vite';

export default mergeConfig(libraryPerformanceTestConfig, { root: import.meta.dirname });
