// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { expect, test, describe } from 'vitest';
import { lighthouseRunner } from '@internals/vite';

describe('lighthouse report', () => {
  test('JS Bundles should remain within compressed bundle limits', async () => {
    const report = await lighthouseRunner.getReport(
      `bundles/index.js`,
      /* html */ `
      <script type="module">
      import '@nvidia-elements/core/bundles/index.js';
      </script>
    `
    );

    expect(report.scores.performance).toBeGreaterThanOrEqual(99);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(report.payload.javascript.requests['index.js'].kb).toBeLessThanOrEqual(196.3);

    // if sudden drop in size, check vite bundle config and bundle demo to ensure side effects are properly preserved
    expect(report.payload.javascript.requests['index.js'].kb).toBeGreaterThan(100);
  });

  test('JS imports should remain within compressed bundle limits', async () => {
    const report = await lighthouseRunner.getReport(
      'js-modules',
      /* html */ `
      <script type="module">
        import '@nvidia-elements/core/accordion/define.js';
        import '@nvidia-elements/core/alert/define.js';
        import '@nvidia-elements/core/avatar/define.js';
        import '@nvidia-elements/core/badge/define.js';
        import '@nvidia-elements/core/breadcrumb/define.js';
        import '@nvidia-elements/core/button/define.js';
        import '@nvidia-elements/core/button-group/define.js';
        import '@nvidia-elements/core/card/define.js';
        import '@nvidia-elements/core/chat-message/define.js';
        import '@nvidia-elements/core/checkbox/define.js';
        import '@nvidia-elements/core/color/define.js';
        import '@nvidia-elements/core/combobox/define.js';
        import '@nvidia-elements/core/copy-button/define.js';
        import '@nvidia-elements/core/dashboard/define.js';
        import '@nvidia-elements/core/date/define.js';
        import '@nvidia-elements/core/datetime/define.js';
        import '@nvidia-elements/core/dialog/define.js';
        import '@nvidia-elements/core/divider/define.js';
        import '@nvidia-elements/core/dot/define.js';
        import '@nvidia-elements/core/drag-handle/define.js';
        import '@nvidia-elements/core/drawer/define.js';
        import '@nvidia-elements/core/dropdown/define.js';
        import '@nvidia-elements/core/dropdown-group/define.js';
        import '@nvidia-elements/core/dropzone/define.js';
        import '@nvidia-elements/core/file/define.js';
        import '@nvidia-elements/core/format-bytes/define.js';
        import '@nvidia-elements/core/format-datetime/define.js';
        import '@nvidia-elements/core/format-number/define.js';
        import '@nvidia-elements/core/format-relative-time/define.js';
        import '@nvidia-elements/core/format-truncate/define.js';
        import '@nvidia-elements/core/forms/define.js';
        import '@nvidia-elements/core/gauge/define.js';
        import '@nvidia-elements/core/ghost/define.js';
        import '@nvidia-elements/core/grid/define.js';
        import '@nvidia-elements/core/icon/define.js';
        import '@nvidia-elements/core/icon-button/define.js';
        import '@nvidia-elements/core/iframe/define.js';
        import '@nvidia-elements/core/input/define.js';
        import '@nvidia-elements/core/joystick/define.js';
        import '@nvidia-elements/core/listbox/define.js';
        import '@nvidia-elements/core/logo/define.js';
        import '@nvidia-elements/core/menu/define.js';
        import '@nvidia-elements/core/meter/define.js';
        import '@nvidia-elements/core/month/define.js';
        import '@nvidia-elements/core/notification/define.js';
        import '@nvidia-elements/core/page/define.js';
        import '@nvidia-elements/core/page-header/define.js';
        import '@nvidia-elements/core/page-loader/define.js';
        import '@nvidia-elements/core/pagination/define.js';
        import '@nvidia-elements/core/panel/define.js';
        import '@nvidia-elements/core/password/define.js';
        import '@nvidia-elements/core/preferences-input/define.js';
        import '@nvidia-elements/core/progress-bar/define.js';
        import '@nvidia-elements/core/progress-dot/define.js';
        import '@nvidia-elements/core/progress-ring/define.js';
        import '@nvidia-elements/core/progressive-filter-chip/define.js';
        import '@nvidia-elements/core/pulse/define.js';
        import '@nvidia-elements/core/radio/define.js';
        import '@nvidia-elements/core/range/define.js';
        import '@nvidia-elements/core/resize-handle/define.js';
        import '@nvidia-elements/core/search/define.js';
        import '@nvidia-elements/core/select/define.js';
        import '@nvidia-elements/core/skeleton/define.js';
        import '@nvidia-elements/core/sort-button/define.js';
        import '@nvidia-elements/core/sparkline/define.js';
        import '@nvidia-elements/core/star-rating/define.js';
        import '@nvidia-elements/core/steps/define.js';
        import '@nvidia-elements/core/switch/define.js';
        import '@nvidia-elements/core/tabs/define.js';
        import '@nvidia-elements/core/tag/define.js';
        import '@nvidia-elements/core/textarea/define.js';
        import '@nvidia-elements/core/time/define.js';
        import '@nvidia-elements/core/toast/define.js';
        import '@nvidia-elements/core/toggletip/define.js';
        import '@nvidia-elements/core/toolbar/define.js';
        import '@nvidia-elements/core/tooltip/define.js';
        import '@nvidia-elements/core/tree/define.js';
        import '@nvidia-elements/core/week/define.js';
        import '@nvidia-elements/core/workspace/define.js';
      </script>
    `
    );

    expect(report.scores.performance).toBe(100);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores.bestPractices).toBe(100);
    expect(
      report.payload.javascript.requests[Object.keys(report.payload.javascript.requests)[0]].kb
    ).toBeLessThanOrEqual(171.7);
  });
});
