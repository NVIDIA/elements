// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test, vi } from 'vitest';

import { LAYER_CHILD, LAYER_SOURCE_INVALID } from './errors.js';
import { diagnosticReporterService } from './reporter.service.js';

describe('DiagnosticReporterService', () => {
  test('reports one active episode, recovers silently, and reports its recurrence', () => {
    const element = document.createElement('div');
    const errors: CustomEvent[] = [];
    element.addEventListener('nve-scene-error', event => errors.push(event as CustomEvent));
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const update = (active: boolean) =>
      diagnosticReporterService.update(element, LAYER_SOURCE_INVALID, { active, message: 'test message' });

    update(true);
    update(true);
    expect(errors[0]?.detail).toMatchObject({ severity: 'error', code: LAYER_SOURCE_INVALID });
    expect(errors).toHaveLength(1);
    expect(error).toHaveBeenCalledTimes(1);

    update(false);
    update(false);
    expect(errors).toHaveLength(1);
    expect(error).toHaveBeenCalledTimes(1);

    update(true);
    expect(errors).toHaveLength(2);
    expect(error).toHaveBeenCalledTimes(2);
  });

  test('keeps elements independent', () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const options = { active: true, message: 'warning', severity: 'warning' } as const;

    diagnosticReporterService.update(first, LAYER_CHILD, options);
    diagnosticReporterService.update(second, LAYER_CHILD, options);
    diagnosticReporterService.update(first, LAYER_CHILD, { ...options, active: false });
    diagnosticReporterService.update(second, LAYER_CHILD, options);
    diagnosticReporterService.update(first, LAYER_CHILD, options);

    expect(warning).toHaveBeenCalledTimes(3);
  });

  test('keeps episode keys independent on one element', () => {
    const element = document.createElement('div');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const options = { active: true, message: 'warning', severity: 'warning' } as const;

    diagnosticReporterService.update(element, LAYER_CHILD, { ...options, episodeKey: 'first' });
    diagnosticReporterService.update(element, LAYER_CHILD, { ...options, episodeKey: 'second' });
    diagnosticReporterService.update(element, LAYER_CHILD, { ...options, episodeKey: 'first' });

    expect(warning).toHaveBeenCalledTimes(2);
  });
});
