// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test } from 'vitest';

import { performanceFixture, runPerformance } from '@internals/vite/performance';
import type * as Fixture from '../../test/fixtures/playback/labels.js';
import { measureLabels, summarizeLabels } from '../../test/playback/label-measure.js';

const fixture = performanceFixture<typeof Fixture>('test/fixtures/playback/labels.ts');

test('submits the final glyphs for single and batched edits across 10,000 labels', async () => {
  await runPerformance({
    name: 'labels-10000',
    fixture,
    webgpu: 'observe',
    production: { '@nvidia-elements/scene/bundle.js': '/dist/bundles/index.js' },
    units: 'ms',
    timing: 'Start of text edits to the first color submission callback with matching pixels',
    measure: async (session, observed) => {
      const { samples } = await measureLabels(session, observed);
      return samples.map(sample => ({ ...sample, summary: summarizeLabels(sample) }));
    },
    validate(samples, observed) {
      expect(samples.map(sample => sample.scheduled)).toEqual(observed ? [1, 20, 60] : [40, 60, 180]);
      for (const sample of samples) {
        expect(sample.edits.at(-1)?.index).toBe(sample.scheduled - 1);
        expect(sample.edits.at(-1)?.submittedMs).toBeTypeOf('number');
        expect(sample.summary.submitted).toBeGreaterThan(0);
        if (observed) expect(sample.traffic?.writes.length).toBeGreaterThan(0);
        else expect(sample.traffic).toBeUndefined();
      }
    }
  });
});
