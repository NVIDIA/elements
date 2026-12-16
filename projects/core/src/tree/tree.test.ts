// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { KeyNavigationListController } from '@nvidia-elements/core/internal';
import { Tree } from '@nvidia-elements/core/tree';
import { TreeNode } from '@nvidia-elements/core/tree';

import { createFixture, elementIsStable, removeFixture, required, untilEvent } from '@internals/testing';
import '@nvidia-elements/core/tree/define.js';
import '@nvidia-elements/core/icon/define.js';

import '@nvidia-elements/styles/typography.css';

/* eslint-disable @nvidia-elements/lint/no-missing-slotted-elements */

describe.each(['width: 500px;', 'max-width: 500px;', '--max-width: 500px;'])(
  `${Tree.metadata.tag} constrained by %s`,
  constraint => {
    let fixture: HTMLElement;
    let element: Tree;
    const label = 'LongTreeNodeLabelThatExceedsTheAvailableWidth'.repeat(5);

    beforeEach(async () => {
      fixture = await createFixture(html`
        <div style="width: 800px;">
          <nve-tree style=${constraint}>
            <nve-tree-node><p nve-text="label truncate">${label}</p></nve-tree-node>
            <nve-tree-node expanded>
              <nve-icon slot="prefix" name="folder"></nve-icon>
              <p nve-text="label truncate">${label}</p>
              <nve-icon slot="suffix" name="check"></nve-icon>
              <nve-tree-node expanded>
                <p nve-text="label truncate">${label}</p>
                <nve-tree-node><p nve-text="label truncate">${label}</p></nve-tree-node>
              </nve-tree-node>
            </nve-tree-node>
          </nve-tree>
        </div>
      `);
      element = required(fixture.querySelector(Tree.metadata.tag), 'Tree must exist');
      await elementIsStable(element);
      await Promise.all(element.nodes.map(node => elementIsStable(node)));
    });

    afterEach(() => {
      removeFixture(fixture);
    });

    it.each([undefined, 'single', 'multi'] as const)(
      'should constrain nodes and truncate labels with selectable=%s',
      async selectable => {
        element.selectable = selectable;
        await elementIsStable(element);
        await Promise.all(element.nodes.map(node => elementIsStable(node)));

        const container = required(element.shadowRoot?.querySelector('[internal-host]'), 'Tree container must exist');
        const bounds = container.getBoundingClientRect();
        expect(bounds.width).toBe(500);

        for (const node of element.nodes) {
          const nodeBounds = node.getBoundingClientRect();
          const text = required(node.querySelector('p'), 'Node label must exist');
          const textBounds = text.getBoundingClientRect();
          expect(nodeBounds.left).toBeGreaterThanOrEqual(bounds.left);
          expect(nodeBounds.right).toBeLessThanOrEqual(bounds.right);
          expect(node.scrollWidth).toBeLessThanOrEqual(node.clientWidth);
          expect(textBounds.right).toBeLessThanOrEqual(nodeBounds.right);
          expect(text.clientWidth).toBeGreaterThan(0);
          expect(text.scrollWidth).toBeGreaterThan(text.clientWidth);
          expect(getComputedStyle(text).textOverflow).toBe('ellipsis');
        }

        const suffix = required(element.querySelector('[slot="suffix"]'), 'Suffix icon must exist');
        expect(suffix.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right);
      }
    );
  }
);

describe(Tree.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: Tree;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-tree>
        <nve-tree-node>node 1</nve-tree-node>
        <nve-tree-node>node 2</nve-tree-node>
        <nve-tree-node>node 3</nve-tree-node>
        <nve-tree-node>
          node 4
          <nve-tree-node>node 4-1</nve-tree-node>
        </nve-tree-node>
        <nve-tree-node>
          node 5
          <nve-tree-node>node 5-1</nve-tree-node>
          <nve-tree-node>node 5-2</nve-tree-node>
        </nve-tree-node>
      </nve-tree>
    `);
    element = fixture.querySelector(Tree.metadata.tag);
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
    vi.restoreAllMocks();
  });

  it('should define element', () => {
    expect(customElements.get(Tree.metadata.tag)).toBeDefined();
  });

  it('should have a role of tree', () => {
    expect(element._internals.role).toBe('tree');
  });

  it('should reflect border property to attribute', async () => {
    expect(element.hasAttribute('border')).toBe(false);
    element.border = true;
    await elementIsStable(element);
    expect(element.hasAttribute('border')).toBe(true);
  });

  it('should sync selectable single state from tree to all child nodes', async () => {
    expect(element.nodes[0].selectable).toBe(undefined);
    expect(element.nodes[1].selectable).toBe(undefined);
    expect(element.nodes[2].selectable).toBe(undefined);

    element.selectable = 'single';
    await elementIsStable(element);

    expect(element.nodes[0].selectable).toBe('single');
    expect(element.nodes[1].selectable).toBe('single');
    expect(element.nodes[2].selectable).toBe('single');
  });

  it('should sync selectable multi state from tree to all child nodes', async () => {
    expect(element.nodes[0].selectable).toBe(undefined);
    expect(element.nodes[1].selectable).toBe(undefined);
    expect(element.nodes[2].selectable).toBe(undefined);

    element.selectable = 'multi';
    await elementIsStable(element);

    expect(element.nodes[0].selectable).toBe('multi');
    expect(element.nodes[1].selectable).toBe('multi');
    expect(element.nodes[2].selectable).toBe('multi');
  });

  it('should update node selections if behavior-select is active', async () => {
    expect(element.nodes[0].selected).toBe(false);
    expect(element.nodes[1].selected).toBe(false);
    expect(element.nodes[2].selected).toBe(false);
    expect(element.nodes[3].selected).toBe(false);
    expect(element.nodes[4].selected).toBe(false);

    element.nodes[4].selected = true;
    element.selectable = 'multi';
    element.behaviorSelect = true;
    await elementIsStable(element);

    expect(element.nodes[0].selected).toBe(false);
    expect(element.nodes[1].selected).toBe(false);
    expect(element.nodes[2].selected).toBe(false);
    expect(element.nodes[3].selected).toBe(true);
    expect(element.nodes[4].selected).toBe(true);
  });

  it('should synchronize parent selection when child selection changes', async () => {
    element.selectable = 'multi';
    element.behaviorSelect = true;
    await elementIsStable(element);
    await Promise.all(element.nodes.map(node => elementIsStable(node)));
    const parent = required(
      element.nodes.find(node => node.nodes.length === 1),
      'Parent must exist'
    );
    const child = required(parent.nodes[0], 'Child must exist');

    child.selected = true;
    await elementIsStable(element);
    await Promise.all(element.nodes.map(node => elementIsStable(node)));
    expect(parent.selected).toBe(true);

    // Selection and expansion can change in the same batch.
    child.selected = false;
    parent.expanded = true;
    await elementIsStable(element);
    await Promise.all(element.nodes.map(node => elementIsStable(node)));
    expect(parent.selected).toBe(false);
  });

  it('should synchronize nested ancestors without emitting selection requests', async () => {
    element.selectable = 'multi';
    element.behaviorSelect = true;
    const parent = required(
      element.nodes.find(node => node.nodes.length === 1),
      'Parent must exist'
    );
    const child = required(parent.nodes[0], 'Child must exist');
    const leaf = document.createElement('nve-tree-node');
    leaf.textContent = 'Leaf';
    child.append(leaf);
    await elementIsStable(element);
    await Promise.all(element.nodes.map(node => elementIsStable(node)));
    const select = vi.fn();
    element.addEventListener('select', select);

    for (const selected of [true, false]) {
      leaf.selected = selected;
      await elementIsStable(leaf);
      await elementIsStable(element);
      await Promise.all(element.nodes.map(node => elementIsStable(node)));
      expect(child.selected).toBe(selected);
      expect(parent.selected).toBe(selected);
    }
    expect(select).not.toHaveBeenCalled();
  });

  it('should leave parent selection to the app when automatic selection is off', async () => {
    element.selectable = 'multi';
    await elementIsStable(element);
    await Promise.all(element.nodes.map(node => elementIsStable(node)));
    const parent = required(
      element.nodes.find(node => node.nodes.length === 1),
      'Parent must exist'
    );
    const child = required(parent.nodes[0], 'Child must exist');

    child.selected = true;
    await elementIsStable(child);
    await elementIsStable(element);
    expect(child.selected).toBe(true);
    expect(parent.selected).toBe(false);
  });

  it('should batch programmatic selection changes without refreshing keyboard items', async () => {
    element.selectable = 'multi';
    element.behaviorSelect = true;
    const nodes = Array.from({ length: 50 }, () => document.createElement('nve-tree-node'));
    element.replaceChildren(...nodes);
    await elementIsStable(element);
    await Promise.all(nodes.map(node => elementIsStable(node)));
    const update = vi.spyOn(element, 'updated');
    const refresh = vi.spyOn(KeyNavigationListController.prototype, 'refreshItems');

    nodes.forEach(node => {
      node.selected = true;
    });
    await Promise.all(nodes.map(node => elementIsStable(node)));
    await elementIsStable(element);
    expect(update).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe(`${Tree.metadata.tag} slots`, () => {
  let fixture: HTMLElement;
  let element: Tree;
  let node0: TreeNode;
  let node1: TreeNode;
  let node2: TreeNode;

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-tree>
        <nve-tree-node id="node-0">
          node 0
          <nve-tree-node id="node-1">node 1</nve-tree-node>
          <nve-tree-node id="node-2">node 2</nve-tree-node>
        </nve-tree-node>
      </nve-tree>
    `);
    element = fixture.querySelector(Tree.metadata.tag);
    node0 = fixture.querySelector('#node-0');
    node1 = fixture.querySelector('#node-1');
    node2 = fixture.querySelector('#node-2');
    await elementIsStable(element);
    await elementIsStable(node0);
    await elementIsStable(node1);
    await elementIsStable(node2);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should define element', () => {
    expect(customElements.get(Tree.metadata.tag)).toBeDefined();
  });

  it('should update node selections if slotted content changes', async () => {
    expect(element.nodes[0].indeterminate).toBe(false);
    expect(element.nodes[0].selected).toBe(false);
    expect(element.nodes[1].selected).toBe(false);
    expect(element.nodes[2].selected).toBe(false);

    element.nodes[2].selected = true;
    element.selectable = 'multi';
    element.behaviorSelect = true;
    await elementIsStable(element);

    expect(node0.indeterminate).toBe(true);
    expect(node0.selected).toBe(false);
    expect(node1.selected).toBe(false);
    expect(node2.selected).toBe(true);

    const event = untilEvent(node0.shadowRoot, 'slotchange');
    node2.remove();
    await event;
    await elementIsStable(element);
    await elementIsStable(node0);

    expect(node0.indeterminate).toBe(false);
    expect(node0.selected).toBe(false);
    expect(node1.selected).toBe(false);
  });

  it('should clear children indeterminate state when parent is toggled in multi-select', async () => {
    element.selectable = 'multi';
    element.behaviorSelect = true;
    await elementIsStable(element);

    // manually set child indeterminate
    node1.indeterminate = true;
    node2.indeterminate = true;
    await elementIsStable(node1);
    await elementIsStable(node2);
    expect(node1.indeterminate).toBe(true);
    expect(node2.indeterminate).toBe(true);

    // toggle parent selection via checkbox click
    const checkbox = node0.shadowRoot.querySelector('input[type="checkbox"]') as HTMLInputElement;
    checkbox.click();
    await elementIsStable(element);
    await elementIsStable(node0);
    await elementIsStable(node1);
    await elementIsStable(node2);

    expect(node0.selected).toBe(true);
    expect(node1.selected).toBe(true);
    expect(node2.selected).toBe(true);
    expect(node1.indeterminate).toBe(false);
    expect(node2.indeterminate).toBe(false);
  });

  it('should update node expandable state if slotted content changes', async () => {
    expect(node0.shadowRoot.querySelector('nve-icon-button')).toBeTruthy();
    await elementIsStable(element);

    const event = untilEvent(node0.shadowRoot, 'slotchange');
    node1.remove();
    node2.remove();
    await event;
    await elementIsStable(element);
    await elementIsStable(node0);

    expect(node0.shadowRoot.querySelector('nve-icon-button')).toBeFalsy();
  });
});

describe(`${Tree.metadata.tag} - collapsed nodes`, () => {
  let fixture: HTMLElement;
  let element: Tree;
  let nodes: HTMLElement[];

  beforeEach(async () => {
    fixture = await createFixture(html`
      <nve-tree>
        <nve-tree-node>node 0</nve-tree-node>
        <nve-tree-node>node 1</nve-tree-node>
        <nve-tree-node expanded>
          node 2
          <nve-tree-node>node 3</nve-tree-node>
        </nve-tree-node>
        <nve-tree-node>
          node 4
          <nve-tree-node>node 5</nve-tree-node>
          <nve-tree-node></nve-tree-node>
        </nve-tree-node>
        <nve-tree-node expanded>
          node 7
          <nve-tree-node expanded>
            node 8
            <nve-tree-node>node 9</nve-tree-node>
          </nve-tree-node>
          <nve-tree-node>
            node 10
            <nve-tree-node>node 11</nve-tree-node>
          </nve-tree-node>
        </nve-tree-node>
      </nve-tree>
    `);
    element = fixture.querySelector(Tree.metadata.tag);
    nodes = Array.from(fixture.querySelectorAll(TreeNode.metadata.tag)).map(node =>
      node.shadowRoot.querySelector('[part="_node-header"]')
    );
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
  });

  it('should keynav to single level node to another single level node', async () => {
    await elementIsStable(element);
    nodes[0].focus();
    expect(nodes[0].matches(':focus')).toBe(true);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);

    nodes[0].dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, composed: true }));
    await elementIsStable(element);
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(true);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);
  });

  it('should move focus with ArrowDown after a node label is clicked', async () => {
    const currentNode = element.nodes[1]!;
    const currentHeader = currentNode.shadowRoot!.querySelector<HTMLElement>('[part="_node-header"]')!;
    const currentLabel = currentNode.shadowRoot!.querySelector<HTMLElement>('.node-title > slot:not([name])')!;
    const nextHeader = element.nodes[2]!.shadowRoot!.querySelector<HTMLElement>('[part="_node-header"]')!;
    let eventDetail: Record<string, unknown> | undefined;

    element.addEventListener('nve-key-change', ((e: CustomEvent) => {
      eventDetail = e.detail;
    }) as EventListener);

    currentLabel.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
    expect(currentHeader.matches(':focus')).toBe(true);
    expect(element.nodes[0]!.shadowRoot!.querySelector<HTMLElement>('[part="_node-header"]')!.tabIndex).toBe(-1);
    expect(currentHeader.tabIndex).toBe(0);

    currentHeader.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, composed: true }));
    await elementIsStable(element);

    expect(nextHeader.matches(':focus')).toBe(true);
    expect(eventDetail).toMatchObject({ activeItem: nextHeader, code: 'ArrowDown' });
  });

  it('should keynav from a single level node to a expanded multi level node', async () => {
    await elementIsStable(element);
    nodes[1].focus();
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(true);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);

    nodes[1].dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, composed: true }));
    await elementIsStable(element);
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(true);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);
  });

  it('should keynav from a expanded parent node to a child node', async () => {
    await elementIsStable(element);
    nodes[2].focus();
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(true);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);

    nodes[2].dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, composed: true }));
    await elementIsStable(element);
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(true);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);
  });

  it('should keynav from the last nested child of an expanded parent node to the sibling node of the parent', async () => {
    await elementIsStable(element);
    nodes[3].focus();
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(true);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);

    nodes[3].dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, composed: true }));
    await elementIsStable(element);
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(true);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);
  });

  it('should keynav to collapsed level node to another collapsed node', async () => {
    await elementIsStable(element);
    nodes[4].focus();
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(true);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);

    nodes[4].dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, composed: true }));
    await elementIsStable(element);
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(true);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);
  });

  it('should keynav to nested and expanded child', async () => {
    await elementIsStable(element);
    nodes[7].focus();
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(true);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);

    nodes[7].dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, composed: true }));
    await elementIsStable(element);
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(true);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);
  });

  it('should keynav from the last multi layer nested child node to next sibling node of the parent', async () => {
    await elementIsStable(element);
    nodes[9].focus();
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(true);
    expect(nodes[10].matches(':focus')).toBe(false);
    expect(nodes[11].matches(':focus')).toBe(false);

    nodes[9].dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, composed: true }));
    await elementIsStable(element);
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(true);
    expect(nodes[11].matches(':focus')).toBe(false);
  });

  it('should NOT keynav to nested child node if node is not expanded', async () => {
    await elementIsStable(element);
    nodes[10].focus();
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(true);
    expect(nodes[11].matches(':focus')).toBe(false);

    nodes[10].dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, composed: true }));
    await elementIsStable(element);
    expect(nodes[0].matches(':focus')).toBe(false);
    expect(nodes[1].matches(':focus')).toBe(false);
    expect(nodes[2].matches(':focus')).toBe(false);
    expect(nodes[3].matches(':focus')).toBe(false);
    expect(nodes[4].matches(':focus')).toBe(false);
    expect(nodes[5].matches(':focus')).toBe(false);
    expect(nodes[6].matches(':focus')).toBe(false);
    expect(nodes[7].matches(':focus')).toBe(false);
    expect(nodes[8].matches(':focus')).toBe(false);
    expect(nodes[9].matches(':focus')).toBe(false);
    expect(nodes[10].matches(':focus')).toBe(true);
    expect(nodes[11].matches(':focus')).toBe(false);
  });
});

describe(`${Tree.metadata.tag} keyboard navigation and dynamic nodes`, () => {
  let fixture: HTMLElement;
  let tree: Tree;
  let parent: TreeNode;
  let child: TreeNode;
  let grandchild: TreeNode;
  let sibling: TreeNode;
  let before: HTMLButtonElement;
  let after: HTMLButtonElement;

  async function stable() {
    await elementIsStable(tree);
    await Promise.all(tree.nodes.map(node => elementIsStable(node)));
  }

  beforeEach(async () => {
    fixture = await createFixture(html`
      <button id="before">Before tree</button>
      <nve-tree behavior-expand>
        <nve-tree-node expanded
          ><span>Parent</span>
          <nve-tree-node expanded
            ><span>Child</span>
            <nve-tree-node><span>Grandchild</span></nve-tree-node>
          </nve-tree-node>
        </nve-tree-node>
        <nve-tree-node><span>Sibling</span></nve-tree-node>
      </nve-tree>
      <button id="after">After tree</button>
    `);
    tree = fixture.querySelector('nve-tree');
    [parent, child, grandchild, sibling] = tree.nodes;
    before = fixture.querySelector('#before');
    after = fixture.querySelector('#after');
    await stable();
  });

  afterEach(() => {
    removeFixture(fixture);
    vi.restoreAllMocks();
  });

  it('should keep a reachable tab stop after the previous row is removed', async () => {
    await userEvent.click(sibling.querySelector('span'));
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(after);
    sibling.remove();
    await stable();
    expect(document.activeElement).toBe(after);
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.activeElement).toBe(parent);
  });

  it('should keep a reachable tab stop after the previous row moves into a collapsed branch', async () => {
    parent.expanded = false;
    await stable();
    await userEvent.click(sibling.querySelector('span'));
    await userEvent.keyboard('{Tab}');
    parent.append(sibling);
    await stable();
    expect(document.activeElement).toBe(after);
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.activeElement).toBe(parent);
  });

  it('should apply selection and expansion behavior to newly inserted rows', async () => {
    tree.selectable = 'single';
    tree.behaviorSelect = true;
    await stable();
    const inserted = document.createElement('nve-tree-node');
    inserted.innerHTML = '<span>Inserted branch</span><nve-tree-node>Inserted child</nve-tree-node>';
    tree.append(inserted);
    await stable();
    await userEvent.click(inserted.querySelector('span'));
    await stable();
    expect(inserted.selected).toBe(true);
    await userEvent.keyboard('{ArrowRight}');
    await stable();
    expect(inserted.expanded).toBe(true);
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(inserted.querySelector('nve-tree-node'));
  });

  it('should apply selection and expansion behavior to rows inserted while detached', async () => {
    tree.selectable = 'single';
    tree.behaviorSelect = true;
    await stable();
    const inserted = document.createElement('nve-tree-node');
    inserted.innerHTML = '<span>Inserted branch</span><nve-tree-node>Inserted child</nve-tree-node>';
    tree.remove();
    tree.append(inserted);
    fixture.insertBefore(tree, after);
    await stable();
    await userEvent.click(inserted.querySelector('span'));
    await stable();
    expect(inserted.selected).toBe(true);
    await userEvent.keyboard('{ArrowRight}');
    await stable();
    expect(inserted.expanded).toBe(true);
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(inserted.querySelector('nve-tree-node'));
  });

  it('should skip expanded descendants below a collapsed ancestor with arrows', async () => {
    parent.expanded = false;
    await stable();
    before.focus();
    await userEvent.keyboard('{Tab}{ArrowDown}');
    expect(document.activeElement).toBe(sibling);
    await userEvent.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(parent);
    expect(child.expanded).toBe(true);
  });

  it('should return focus to the collapsing branch when expanded is set to false', async () => {
    await userEvent.click(grandchild.querySelector('span'));
    parent.expanded = false;
    await stable();
    expect(document.activeElement).toBe(parent);
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(sibling);
    await userEvent.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(parent);
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(after);
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.activeElement).toBe(parent);
  });

  it('should return focus to the collapsing branch when close changes expanded', async () => {
    await userEvent.click(grandchild.querySelector('span'));
    parent.close();
    await stable();
    expect(document.activeElement).toBe(parent);
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(sibling);
    await userEvent.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(parent);
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(after);
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.activeElement).toBe(parent);
  });

  it('should keep Tab re-entry after collapsing the previous entry row without moving outside focus', async () => {
    await userEvent.click(grandchild.querySelector('span'));
    after.focus();
    parent.expanded = false;
    await stable();
    expect(document.activeElement).toBe(after);
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(document.activeElement).toBe(parent);
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(after);
  });

  it('should leave focus on a visible sibling when another branch collapses', async () => {
    await userEvent.click(sibling.querySelector('span'));
    parent.expanded = false;
    await stable();
    expect(document.activeElement).toBe(sibling);
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(after);
  });

  it('should preserve a visible tab stop and nested expansion when reopening', async () => {
    await userEvent.click(sibling.querySelector('span'));
    before.focus();
    parent.expanded = false;
    await stable();
    parent.expanded = true;
    await stable();
    expect(child.expanded).toBe(true);
    expect(document.activeElement).toBe(before);
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(sibling);
    await userEvent.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(grandchild);
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(after);
  });

  it('should keep the sibling as the Tab entry point when another branch reopens', async () => {
    await userEvent.click(grandchild.querySelector('span'));
    after.focus();
    parent.expanded = false;
    await stable();
    await userEvent.click(sibling.querySelector('span'));
    before.focus();
    parent.expanded = true;
    await stable();
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(sibling);
  });

  it('should leave focus alone when close is only a request', async () => {
    tree.behaviorExpand = false;
    await stable();
    await userEvent.click(grandchild.querySelector('span'));
    parent.close();
    await stable();
    expect(parent.expanded).toBe(true);
    expect(document.activeElement).toBe(grandchild);
  });

  describe('keyboard refresh batching', () => {
    it('should not refresh keyboard items for behavior option changes', async () => {
      const refresh = vi.spyOn(KeyNavigationListController.prototype, 'refreshItems');
      tree.behaviorExpand = false;
      tree.behaviorSelect = true;
      tree.selectable = 'single';
      await stable();
      expect(refresh).not.toHaveBeenCalled();
      before.focus();
      await userEvent.keyboard('{Tab}{ArrowDown}');
      expect(document.activeElement).toBe(child);
    });

    it('should not refresh keyboard items for programmatic selection updates', async () => {
      tree.selectable = 'multi';
      tree.behaviorSelect = true;
      await stable();
      const refresh = vi.spyOn(KeyNavigationListController.prototype, 'refreshItems');
      sibling.selected = true;
      tree.requestUpdate();
      await stable();
      expect(refresh).not.toHaveBeenCalled();
      expect(sibling.selected).toBe(true);
      before.focus();
      await userEvent.keyboard('{Tab}');
      expect(document.activeElement).toBe(parent);
    });

    it('should batch keyboard refreshes when many branches change together', async () => {
      const branches = Array.from({ length: 50 }, () => {
        const node = document.createElement('nve-tree-node');
        node.expandable = true;
        node.textContent = 'Branch';
        return node;
      });
      tree.append(...branches);
      await stable();
      const refresh = vi.spyOn(KeyNavigationListController.prototype, 'refreshItems');
      branches.forEach(node => {
        node.expanded = true;
      });
      await stable();
      expect(refresh).toHaveBeenCalledOnce();
      before.focus();
      await userEvent.keyboard('{Tab}');
      expect(document.activeElement).toBe(parent);
    });

    it('should batch keyboard refreshes when rows are removed together', async () => {
      const branches = Array.from({ length: 50 }, () => {
        const node = document.createElement('nve-tree-node');
        node.textContent = 'Branch';
        return node;
      });
      tree.append(...branches);
      await stable();
      const refresh = vi.spyOn(KeyNavigationListController.prototype, 'refreshItems');
      branches.forEach(node => node.remove());
      await stable();
      expect(refresh).toHaveBeenCalledOnce();
      before.focus();
      await userEvent.keyboard('{Tab}');
      expect(document.activeElement).toBe(parent);
    });
  });
});
