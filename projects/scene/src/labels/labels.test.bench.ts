// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, test, type BenchRunOptions } from 'vitest';

import { LabelBuffer, SceneLabels } from '@nvidia-elements/scene/labels';

import { takeLabelLayerRenderData } from '../internal/layers/labels/layer-state.js';
import './define.js';

const labelCount = 10_000;
const options = { iterations: 10, throws: true, time: 500, warmupTime: 200 } satisfies BenchRunOptions;

describe(SceneLabels.metadata.tag, () => {
  const cases = [
    { count: 1, initialText: 'car 123', alternateText: 'car 124' },
    { count: 100, initialText: 'car 123 45 km/h 87%', alternateText: 'car 124 46 km/h 88%' }
  ];

  for (const { count, initialText, alternateText } of cases) {
    test(`changes ${count} of 10,000 label texts`, async ({ bench }) => {
      const source = new LabelBuffer({
        records: Array.from({ length: labelCount }, (_, index) => {
          const row = Math.floor(index / 100);
          const vertical = row < 50 ? 6 + row * 0.56 : -6 - (row - 50) * 0.56;
          return {
            text: initialText,
            position: index === 0 ? [0, 0, 20] : [((index % 100) - 50) * 1.18, vertical, 20],
            color: '#fff',
            scale: index === 0 ? 24 : 12
          };
        })
      });
      const layer = new SceneLabels();
      layer.source = source;
      const range = { start: 0, count };
      const records = Array.from({ length: count }, (_, index) => source.at(index));
      let { textVersion } = takeLabelLayerRenderData(layer);
      let text = initialText;

      await bench(
        'edits and publishes text',
        {
          async: false,
          afterEach() {
            // Consume pending uploads as the renderer would between native samples.
            const published = takeLabelLayerRenderData(layer);
            if (
              published.count !== labelCount ||
              published.textVersion !== textVersion + 1 ||
              published.texts[0] !== text ||
              published.texts[count - 1] !== text ||
              published.texts[count] !== initialText
            ) {
              throw new Error('Expected the published labels to reflect the text edit range.');
            }
            textVersion = published.textVersion;
          }
        },
        () => {
          text = text === initialText ? alternateText : initialText;
          for (const record of records) record.text = text;
          layer.publish(range);
        }
      ).run(options);
    });
  }
});
