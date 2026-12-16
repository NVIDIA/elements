// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FormatTruncate } from '@nvidia-elements/core/format-truncate';

import { createFixture, elementIsStable, removeFixture, waitForAnimationFrames } from '@internals/testing';
import '@nvidia-elements/core/format-truncate/define.js';

import { truncateText } from './utils.js';

describe(FormatTruncate.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: FormatTruncate;

  beforeEach(async () => {
    fixture = await createFixture(html`<nve-format-truncate>short text</nve-format-truncate>`);
    element = getTruncate(fixture);
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should define element', () => {
    expect(customElements.get(FormatTruncate.metadata.tag)).toBeDefined();
  });

  it('should expose reflected defaults', () => {
    expect(element.position).toBe('start');
    expect(element.getAttribute('position')).toBe('start');
    expect(element.bias).toBe('end');
    expect(element.getAttribute('bias')).toBe('end');
    expect(element.strategy).toBe('character');
    expect(element.getAttribute('strategy')).toBe('character');
    expect(element.preserve).toBe(6);
    expect(element.getAttribute('preserve')).toBe('6');
  });

  it('should render computed content in an aria-hidden internal host', () => {
    expect(element.hasAttribute('title')).toBe(false);
    const internalHost = element.shadowRoot?.querySelector<HTMLSpanElement>('[internal-host]');
    expect(internalHost).toBeInstanceOf(HTMLSpanElement);
    expect(internalHost?.getAttribute('aria-hidden')).toBe('true');
    expect(internalHost?.textContent).toBe('short text');
  });

  it('should inherit font size from its container', () => {
    fixture.style.font = '700 32px/1.2 serif';
    fixture.style.color = 'rgb(12, 34, 56)';

    const internalHost = element.shadowRoot?.querySelector<HTMLElement>('[internal-host]');
    expect(internalHost).toBeInstanceOf(HTMLSpanElement);

    const styles = getComputedStyle(internalHost!);
    expect(styles.fontSize).toBe('32px');
  });

  it('should normalize mixed slotted content', async () => {
    fixture.style.width = '400px';
    const textUpdated = waitForInternalHost(element, internalHost => internalHost.textContent === 'alpha beta gamma');
    element.innerHTML = 'alpha<strong>beta</strong>gamma';
    getDefaultSlot(element).dispatchEvent(new Event('slotchange'));
    await textUpdated;
    await elementIsStable(element);

    expect(element.shadowRoot?.querySelector('[internal-host]')?.textContent).toBe('alpha beta gamma');
    expect(element.hasAttribute('title')).toBe(false);
  });

  it('should remove text alternatives for empty content', async () => {
    element.textContent = '';
    getDefaultSlot(element).dispatchEvent(new Event('slotchange'));
    await elementIsStable(element);

    expect(element.shadowRoot?.textContent).toBe('');
    expect(element.hasAttribute('title')).toBe(false);
  });

  it('should visually hide the source slot with the component stylesheet', () => {
    const slot = getDefaultSlot(element);
    expect(slot.hidden).toBe(false);
    expect(getComputedStyle(slot).position).toBe('absolute');
    expect(getComputedStyle(slot).width).toBe('1px');
  });

  it('should recompute the plain text for a constrained container', async () => {
    fixture.style.width = '40px';
    element.position = 'end';
    element.textContent = 'abcdefghij';
    getDefaultSlot(element).dispatchEvent(new Event('slotchange'));
    await elementIsStable(element);
    await waitForInternalHost(element, internalHost => internalHost.textContent?.includes('…'));

    expect(element.shadowRoot?.querySelector('[internal-host]')?.textContent).toContain('…');
    expect(element.title).toBe('abcdefghij');
    expect(element.shadowRoot?.querySelector('[internal-host]')).toBeInstanceOf(HTMLSpanElement);
  });

  it('should recompute text after moving between containers', async () => {
    const narrowContainer = document.createElement('div');
    narrowContainer.style.width = '40px';
    const wideContainer = document.createElement('div');
    wideContainer.style.width = '400px';
    fixture.append(narrowContainer, wideContainer);

    element.textContent = 'abcdefghij';
    narrowContainer.append(element);
    await elementIsStable(element);
    await waitForInternalHost(element, internalHost => internalHost.textContent?.includes('…'));

    expect(element.shadowRoot?.querySelector('[internal-host]')?.textContent).toContain('…');
    expect(element.title).toBe('abcdefghij');

    wideContainer.append(element);
    await elementIsStable(element);
    await waitForInternalHost(element, internalHost => internalHost.textContent === 'abcdefghij');

    expect(element.shadowRoot?.querySelector('[internal-host]')?.textContent).toBe('abcdefghij');
    expect(element.hasAttribute('title')).toBe(false);
  });

  it('should recompute after a connected move', async () => {
    const source = document.createElement('div');
    source.style.width = '40px';
    const destination = document.createElement('div');
    destination.style.width = '400px';
    fixture.append(source, destination);

    element.textContent = 'abcdefghij';
    source.append(element);
    await elementIsStable(element);
    await waitForInternalHost(element, internalHost => internalHost.textContent?.includes('…'));

    expect(element.shadowRoot?.querySelector('[internal-host]')?.textContent).toContain('…');
    expect(element.title).toBe('abcdefghij');

    destination.moveBefore(element, null);
    element.connectedMoveCallback();
    await elementIsStable(element);
    await waitForInternalHost(element, internalHost => internalHost.textContent === 'abcdefghij');

    expect(element.shadowRoot?.querySelector('[internal-host]')?.textContent).toBe('abcdefghij');
    expect(element.hasAttribute('title')).toBe(false);
  });

  it('should treat an empty host as empty text', async () => {
    removeFixture(fixture);
    fixture = await createFixture(html`<nve-format-truncate></nve-format-truncate>`);
    element = getTruncate(fixture);
    await elementIsStable(element);

    expect(element.shadowRoot?.querySelector('[internal-host]')?.textContent).toBe('');
    expect(element.hasAttribute('title')).toBe(false);
  });

  it('should ignore named slot children when reading default text', async () => {
    const host = document.createElement(FormatTruncate.metadata.tag) as FormatTruncate;
    const named = document.createElement('span');
    named.setAttribute('slot', 'unused');
    named.textContent = 'ignored';
    host.append(named, 'visible');
    fixture.append(host);
    element = host;
    await elementIsStable(element);

    expect(element.shadowRoot?.querySelector('[internal-host]')?.textContent).toBe('visible');
    expect(element.hasAttribute('title')).toBe(false);
  });

  it('should fit the content width after accounting for borders and padding', async () => {
    element.style.cssText = 'box-sizing:border-box;width:160px;padding-inline:12px;border:2px solid transparent';
    element.position = 'end';
    element.textContent = 'training-pipeline-2026-08-05-production';
    await elementIsStable(element);
    await waitForInternalHost(element, host => host.textContent?.includes('…'));

    const visual = element.shadowRoot.querySelector('[internal-host]');
    const range = document.createRange();
    range.selectNodeContents(visual);
    expect(range.getBoundingClientRect().width).toBeLessThanOrEqual(element.clientWidth - 24 + 1);
    range.detach();
    expect(element.title).toBe(element.textContent);
  });

  it('should cancel a pending resize update when disconnected', async () => {
    // Native observer delivery precedes the frame scheduled by the component.
    const cancel = vi.spyOn(window, 'cancelAnimationFrame');
    const update = vi.spyOn(element, 'requestUpdate');
    let observer: ResizeObserver | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Resize observation timed out after 2000 ms')), 2000);
        observer = new ResizeObserver(() => {
          observer?.disconnect();
          resolve();
        });
        element.style.width = '160px';
        observer.observe(element);
      });
      update.mockClear();
      element.remove();
      expect(cancel).toHaveBeenCalledOnce();
      await waitForAnimationFrames(2);
      expect(update).not.toHaveBeenCalled();
    } finally {
      observer?.disconnect();
      clearTimeout(timer);
      cancel.mockRestore();
      update.mockRestore();
    }
  });

  it('should truncate using its flex item width', async () => {
    const container = document.createElement('div');
    container.style.display = 'flex';
    container.style.gap = '8px';
    container.style.width = '120px';
    fixture.append(container);

    element.textContent = 'training-pipeline-2026-08-05-production';
    const center = document.createElement(FormatTruncate.metadata.tag) as FormatTruncate;
    center.position = 'center';
    center.textContent = 'training-pipeline-2026-08-05-production';
    const end = document.createElement(FormatTruncate.metadata.tag) as FormatTruncate;
    end.position = 'end';
    end.textContent = 'training-pipeline-2026-08-05-production';
    container.append(element, center, end);
    await elementIsStable(element);
    await elementIsStable(center);
    await elementIsStable(end);

    const textUpdated = [element, center, end].map(truncate =>
      waitForInternalHost(truncate, internalHost => internalHost.scrollWidth <= truncate.clientWidth + 1)
    );
    container.style.width = '119px';
    await Promise.all(textUpdated);

    for (const truncate of [element, center, end]) {
      const internalHost = truncate.shadowRoot?.querySelector<HTMLElement>('[internal-host]');
      expect(internalHost).toBeInstanceOf(HTMLSpanElement);
      expect(internalHost?.scrollWidth).toBeLessThanOrEqual(truncate.clientWidth + 1);
    }

    expect(element.clientWidth).toBeLessThan(container.clientWidth);
  });
});

describe('truncateText', () => {
  it('should leave text unchanged when it fits', () => {
    expect(renderTruncatedText('short', { availableWidth: 5 })).toBe('short');
  });

  it('should truncate at the start or end by grapheme', () => {
    expect(renderTruncatedText('abcdefghij', { position: 'start', availableWidth: 6 })).toBe('…fghij');
    expect(renderTruncatedText('abcdefghij', { position: 'end', availableWidth: 6 })).toBe('abcde…');
  });

  it('should keep the configured center bias', () => {
    expect(
      renderTruncatedText('abcdefghij', { position: 'center', bias: 'start', preserve: 3, availableWidth: 8 })
    ).toBe('abc…ghij');
    expect(renderTruncatedText('abcdefghij', { position: 'center', bias: 'end', preserve: 3, availableWidth: 8 })).toBe(
      'abcd…hij'
    );
  });

  it('should preserve complete words', () => {
    expect(
      renderTruncatedText('alpha beta gamma delta', {
        position: 'center',
        strategy: 'word',
        bias: 'end',
        preserve: 2,
        availableWidth: 17
      })
    ).toBe('alpha…gamma delta');
    expect(
      renderTruncatedText('alpha beta gamma delta', {
        position: 'center',
        strategy: 'word',
        bias: 'start',
        preserve: 2,
        availableWidth: 16
      })
    ).toBe('alpha beta…delta');
  });

  it('should preserve complete path segments', () => {
    expect(
      renderTruncatedText('/models/checkpoints/run/model.bin', {
        position: 'center',
        strategy: 'path',
        bias: 'end',
        preserve: 2,
        availableWidth: 22
      })
    ).toBe('/models…/run/model.bin');
    expect(
      renderTruncatedText('/models/checkpoints/run/model.bin', {
        position: 'center',
        strategy: 'path',
        bias: 'start',
        preserve: 2,
        availableWidth: 30
      })
    ).toBe('/models/checkpoints/…model.bin');
  });

  it('should not split Unicode grapheme clusters', () => {
    expect(
      renderTruncatedText('A👩🏽‍💻BCD', {
        position: 'end',
        availableWidth: 4,
        measureText: measureGraphemes
      })
    ).toBe('A👩🏽‍💻B…');
  });

  it('should clamp preserve to one whole unit', () => {
    expect(
      renderTruncatedText('abcdefghij', {
        position: 'center',
        bias: 'end',
        preserve: 0.5,
        availableWidth: 6
      })
    ).toBe('abcd…j');
  });

  it('should keep the biased edge when preserved content does not fit', () => {
    expect(
      renderTruncatedText('abcdefghij', {
        position: 'center',
        bias: 'end',
        preserve: 6,
        availableWidth: 4
      })
    ).toBe('…hij');
    expect(
      renderTruncatedText('abcdefghij', {
        position: 'center',
        bias: 'start',
        preserve: 6,
        availableWidth: 4
      })
    ).toBe('abc…');
  });

  it('should return empty or original text when truncation cannot run', () => {
    expect(renderTruncatedText('', { availableWidth: 10 })).toBe('');
    expect(renderTruncatedText('abcdefghij', { availableWidth: Number.NaN })).toBe('abcdefghij');
  });

  it('should return only an ellipsis when the ellipsis itself is too wide', () => {
    expect(
      renderTruncatedText('abcdefghij', {
        availableWidth: 1,
        measureText: value => (value === '…' ? 2 : Array.from(value).length)
      })
    ).toBe('…');
  });

  it('should return only an ellipsis when no additional units fit', () => {
    expect(renderTruncatedText('abcdefghij', { position: 'start', availableWidth: 1 })).toBe('…');
  });

  it('should treat a path of separators as a single unit', () => {
    expect(
      renderTruncatedText('///', {
        position: 'center',
        strategy: 'path',
        availableWidth: 2
      })
    ).toBe('…');
  });

  it('should treat whitespace-only word text as a single unit', () => {
    expect(
      renderTruncatedText('   ', {
        position: 'center',
        strategy: 'word',
        availableWidth: 2
      })
    ).toBe('…');
  });

  it('should treat a non-finite preserve count as one unit', () => {
    expect(
      renderTruncatedText('abcdefghij', {
        position: 'center',
        bias: 'end',
        preserve: Number.NaN,
        availableWidth: 6
      })
    ).toBe('abcd…j');
  });
});

type TruncateOptions = Parameters<typeof truncateText>[1];

function renderTruncatedText(text: string, options: Partial<TruncateOptions>): string {
  return truncateText(text, {
    position: 'end',
    strategy: 'character',
    bias: 'end',
    preserve: 6,
    availableWidth: Number.POSITIVE_INFINITY,
    measureText: value => Array.from(value).length,
    ...options
  });
}

function measureGraphemes(text: string): number {
  return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)).length;
}

function getTruncate(container: ParentNode): FormatTruncate {
  const element = container.querySelector<FormatTruncate>(FormatTruncate.metadata.tag);
  if (!element) throw new Error('Expected format truncate element');
  return element;
}

function getDefaultSlot(element: FormatTruncate): HTMLSlotElement {
  const slot = element.shadowRoot?.querySelector<HTMLSlotElement>('slot:not([name])');
  if (!slot) throw new Error('Expected default slot');
  return slot;
}

function waitForInternalHost(
  element: FormatTruncate,
  condition: (internalHost: HTMLElement) => boolean
): Promise<void> {
  const internalHost = element.shadowRoot?.querySelector<HTMLElement>('[internal-host]');
  if (!internalHost) throw new Error('Expected internal host');
  if (condition(internalHost)) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      observer.disconnect();
      reject(new Error('Truncated text did not reach the expected state after resize within 2000 ms'));
    }, 2000);
    const observer = new MutationObserver(() => {
      if (condition(internalHost)) {
        observer.disconnect();
        clearTimeout(timer);
        resolve();
      }
    });
    observer.observe(internalHost, { childList: true, characterData: true, subtree: true });
  });
}
