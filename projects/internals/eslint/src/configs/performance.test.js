import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ESLint } from 'eslint';

import { browserTypescriptConfig, layoutPerformanceConfig, nodeTypescriptConfig, performanceConfig } from '../index.js';

const layoutRules = ['no-layout-read-after-dom-write', 'no-layout-read-in-render'];

test('should enable layout errors for production browser TypeScript', async () => {
  for (const overrideConfig of [browserTypescriptConfig, layoutPerformanceConfig, performanceConfig]) {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig });
    for (const filename of ['src/component.ts', 'src/component.tsx']) {
      const config = await eslint.calculateConfigForFile(filename);
      for (const name of layoutRules) assert.equal(config.rules[`local-performance/${name}`][0], 2, filename);
    }
    for (const filename of ['src/component.test.ts', 'src/component.examples.ts', 'src/test/fixture.ts']) {
      const config = await eslint.calculateConfigForFile(filename);
      for (const name of layoutRules) assert.equal(config?.rules?.[`local-performance/${name}`], undefined, filename);
    }
  }
});

test('should leave the layout rules disabled for Node.js TypeScript', async () => {
  const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: nodeTypescriptConfig });
  const config = await eslint.calculateConfigForFile('src/server.ts');
  for (const name of layoutRules) assert.equal(config.rules[`local-performance/${name}`], undefined);
});

test('should enable the existing performance errors only with the full config', async () => {
  const performance = new ESLint({ overrideConfigFile: true, overrideConfig: performanceConfig });
  const layout = new ESLint({ overrideConfigFile: true, overrideConfig: layoutPerformanceConfig });
  const production = await performance.calculateConfigForFile('src/component.ts');
  const layoutOnly = await layout.calculateConfigForFile('src/component.ts');
  for (const name of [
    'no-gpu-upload-in-loop',
    'no-hot-path-buffer-allocation',
    'no-hot-path-collection-allocation',
    'no-inline-gpu-upload-allocation',
    'prefer-direct-typed-array-iteration',
    'require-animation-frame-cleanup',
    'require-gpu-resource-cleanup',
    'require-observer-disconnect'
  ]) {
    const rule = `local-performance/${name}`;
    assert.equal(production.rules[rule][0], 2, name);
    assert.equal(layoutOnly.rules[rule], undefined, name);
  }
});
