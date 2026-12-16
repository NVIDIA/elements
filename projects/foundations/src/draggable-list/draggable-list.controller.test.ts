// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { describe, expect, it, vi } from 'vitest';

import { draggableList } from '@nvidia-elements/foundations/draggable-list';

import { createFixture, elementIsStable, removeFixture } from '@internals/testing';

function drag(element: HTMLElement, type: string) {
  const event = new DragEvent(type, {
    dataTransfer: new DataTransfer(),
    bubbles: true,
    composed: true,
    cancelable: true
  });
  element.dispatchEvent(event);
  return event;
}

@draggableList<CustomList>(host => ({ items: host.querySelectorAll('button'), accepts: host.acceptsDrop }))
class CustomList extends LitElement {
  readonly acceptsDrop = vi.fn(() => false);

  render() {
    return html`<slot></slot>`;
  }
}
customElements.define('test-draggable-list', CustomList);

describe('draggableList decorator', () => {
  it('allows custom hosts to reject destination drops', async () => {
    const fixture = await createFixture(
      html`<test-draggable-list><button>A</button><button>B</button></test-draggable-list>`
    );
    try {
      const host = fixture.querySelector<CustomList>('test-draggable-list')!;
      await elementIsStable(host);
      const [a, b] = Array.from(host.querySelectorAll('button'));
      const start = vi.fn();
      const drop = vi.fn();
      host.addEventListener('draggable-start', start);
      host.addEventListener('draggable-drop', drop);
      drag(a, 'dragstart');
      expect(start).toHaveBeenCalledOnce();
      expect(start.mock.calls[0][0].detail.source).toBe(a);
      const dragover = drag(b, 'dragover');
      expect(host.acceptsDrop).toHaveBeenCalledWith(a, host);
      expect(dragover.defaultPrevented).toBe(false);
      drag(b, 'drop');
      expect(drop).not.toHaveBeenCalled();
    } finally {
      removeFixture(fixture);
    }
  });
});
