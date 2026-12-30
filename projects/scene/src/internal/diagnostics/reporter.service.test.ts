// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, test, vi } from 'vitest';

import { reportError, reportWarning } from './reporter.service.js';

describe(reportError.name, () => {
  test('reports one active episode, recovers silently, and reports its recurrence', () => {
    const element = document.createElement('div');
    const errors: CustomEvent[] = [];
    element.addEventListener('nve-scene-error', event => errors.push(event as CustomEvent));
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const update = (active: boolean) => reportError(element, 'layer-source-invalid', active && 'test message');

    update(true);
    update(true);
    expect(errors[0]?.detail).toMatchObject({ severity: 'error', code: 'layer-source-invalid' });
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

  test('treats empty messages as active until the episode clears', () => {
    const element = document.createElement('div');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    reportError(element, 'mesh-geometry', '');
    reportError(element, 'mesh-geometry', 'ignored');
    expect(error).toHaveBeenCalledTimes(1);
    reportError(element, 'mesh-geometry');
    reportError(element, 'mesh-geometry', '');
    expect(error).toHaveBeenCalledTimes(2);
  });

  test('keeps elements independent', () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    reportWarning(first, 'layer-child', 'warning');
    reportWarning(second, 'layer-child', 'warning');
    reportWarning(first, 'layer-child', false);
    reportWarning(second, 'layer-child', 'warning');
    reportWarning(first, 'layer-child', 'warning');

    expect(warning).toHaveBeenCalledTimes(3);
  });

  test('keeps episode keys independent on one element', () => {
    const element = document.createElement('div');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    reportWarning(element, { code: 'layer-child', episodeKey: 'first' }, 'warning');
    reportWarning(element, { code: 'layer-child', episodeKey: 'second' }, 'warning');
    reportWarning(element, { code: 'layer-child', episodeKey: 'first' }, 'warning');

    expect(warning).toHaveBeenCalledTimes(2);
  });
});
