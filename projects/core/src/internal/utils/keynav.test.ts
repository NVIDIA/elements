// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createLightDismiss } from '@nvidia-elements/core/internal';

import { createFixture, removeFixture } from '@internals/testing';
describe('createLightDismiss', () => {
  let fixture: HTMLElement;

  beforeEach(async () => {
    fixture = await createFixture();
  });

  function createMockElement(bounds: { left: number; right: number; top: number; bottom: number }) {
    const element = document.createElement('div');
    element.getBoundingClientRect = () => ({ ...bounds, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) });
    fixture.appendChild(element);
    return element;
  }

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should call fn on pointerup outside element bounds', () => {
    const element = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const focusElement = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const fn = vi.fn();

    createLightDismiss({ element, focusElement }, fn);
    document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));

    expect(fn).toBeCalledTimes(1);
  });

  it('should not call fn on pointerup inside element bounds', () => {
    const element = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const focusElement = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const fn = vi.fn();

    createLightDismiss({ element, focusElement }, fn);
    document.dispatchEvent(new PointerEvent('pointerup', { clientX: 50, clientY: 50 }));

    expect(fn).toBeCalledTimes(0);
  });

  it('should call fn on escape keydown', () => {
    const element = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const focusElement = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const fn = vi.fn();

    createLightDismiss({ element, focusElement }, fn);
    element.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));

    expect(fn).toBeCalledTimes(1);
  });

  it('should not call fn when element is hidden (pointerup)', () => {
    const element = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const focusElement = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const fn = vi.fn();

    element.hidden = true;
    createLightDismiss({ element, focusElement }, fn);
    document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));

    expect(fn).toBeCalledTimes(0);
  });

  it('should not call fn when element is hidden (keydown)', () => {
    const element = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const focusElement = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const fn = vi.fn();

    element.hidden = true;
    createLightDismiss({ element, focusElement }, fn);
    element.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));

    expect(fn).toBeCalledTimes(0);
  });

  it('should not call fn after signal is aborted', () => {
    const element = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const focusElement = createMockElement({ left: 10, right: 100, top: 10, bottom: 100 });
    const fn = vi.fn();
    const controller = new AbortController();

    createLightDismiss({ element, focusElement, signal: controller.signal }, fn);
    controller.abort();

    document.dispatchEvent(new PointerEvent('pointerup', { clientX: 200, clientY: 200 }));
    element.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));

    expect(fn).toBeCalledTimes(0);
  });
});
