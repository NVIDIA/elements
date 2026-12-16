// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PropertyValues } from 'lit';
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';

import {
  appendRootNodeStyle,
  audit,
  KeyNavigationListController,
  onChildListMutation
} from '@nvidia-elements/core/internal';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { KeynavListConfig } from '@nvidia-elements/core/internal';

import { TreeNode } from './tree-node.js';
import { updateNodeSelection } from './utils.js';
import styles from './tree.css?inline';
import globalStyles from './tree.global.css?inline';

/**
 * @element nve-tree
 * @description A tree view widget presents a hierarchical list. Any item in the hierarchy may have child items, and items that have children can expand or collapse to show or hide the children.
 * @documentation https://nvidia.github.io/elements/docs/elements/tree/
 * @since 1.2.0
 * @entrypoint \@nvidia-elements/core/tree
 * @slot - tree nodes
 * @cssprop --max-width
 * @cssprop --node-border - Border style for tree node depth indicator
 * @event open - Dispatched from a child nve-tree-node when opened.
 * @event close - Dispatched from a child nve-tree-node when closed.
 * @event select - Dispatched from a child nve-tree-node when its selection state changes.
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/treeview/
 *
 */
@audit()
export class Tree extends LitElement {
  /**
   * Determines whether all nodes can be in a selected state. Nodes can be in a single or multi select state.
   */
  @property({ type: String }) selectable: 'single' | 'multi';

  /**
   * Determines whether the tree nodes should handle auto-expanding behavior.
   */
  @property({ type: Boolean, attribute: 'behavior-expand' }) behaviorExpand = false;

  /**
   * Determines whether the tree nodes should handle auto-select behavior.
   */
  @property({ type: Boolean, attribute: 'behavior-select' }) behaviorSelect = false;

  /**
   * Determines if the node depth border renders.
   */
  @property({ type: Boolean, reflect: true }) border = false;

  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-tree',
    version: '0.0.0',
    children: ['nve-tree-node']
  };

  _internals: ElementInternals;

  #keynavController = new KeyNavigationListController(this);
  #previousKeynavItems: HTMLElement[] = [];

  #nodesChanged = false;
  #keynavUpdatePending = true;

  #observers: MutationObserver[] = [];

  /** Returns the tree nodes in document order. */
  get nodes() {
    return Array.from(this.querySelectorAll<TreeNode>(TreeNode.metadata.tag));
  }

  /** @private */
  get keynavListConfig(): KeynavListConfig {
    return {
      items: this.openNodes
        .map(node => node.shadowRoot?.querySelector('[part="_node-header"]'))
        .filter((el): el is HTMLElement => el instanceof HTMLElement),
      layout: 'vertical'
    };
  }

  /** @private */
  get openNodes(): TreeNode[] {
    const expandedAncestors = new Set<Element>([this]);
    return this.nodes.filter(node => {
      if (!node.parentElement || !expandedAncestors.has(node.parentElement)) return false;
      if (node.expanded) expandedAncestors.add(node);
      return true;
    });
  }

  render() {
    return html`
      <div internal-host>
        <slot name="nodes"></slot>
      </div>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    attachInternals(this);
    appendRootNodeStyle(this, globalStyles);
    this._internals.role = 'tree';
    this.#nodesChanged = true;
    this.#keynavUpdatePending = true;
    this.requestUpdate();

    this.#observers.push(
      onChildListMutation(
        this,
        () => {
          this.#nodesChanged = true;
          this.#keynavUpdatePending = true;
          this.requestUpdate();
        },
        { subtree: true }
      )
    );
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#observers.forEach(o => o.disconnect());
  }

  async updated(props: PropertyValues<this>) {
    super.updated(props);
    await this.updateComplete;
    if (this.#nodesChanged || props.has('selectable') || props.has('behaviorExpand') || props.has('behaviorSelect')) {
      this.#nodesChanged = false;
      this.#syncNodeOptions();
    }
    this.#syncNodeSelections();
    if (this.#keynavUpdatePending) {
      this.#keynavUpdatePending = false;
      this.#keynavController.refreshItems(this.#previousKeynavItems);
      this.#previousKeynavItems = Array.from(this.keynavListConfig.items);
    }
  }

  /** @internal */
  _handleNodeExpansionChange() {
    this.#keynavUpdatePending = true;
    this.requestUpdate();
  }

  /** @internal */
  _handleNodeSelectionChange() {
    if (this.behaviorSelect && this.selectable === 'multi') {
      this.requestUpdate();
    }
  }

  #syncNodeOptions() {
    this.nodes.forEach(node => {
      node.selectable = this.selectable;
      node.behaviorExpand = this.behaviorExpand;
      node.behaviorSelect = this.behaviorSelect;
    });
  }

  #syncNodeSelections() {
    if (this.behaviorSelect && this.selectable === 'multi') {
      this.nodes.forEach(node => updateNodeSelection(node));
    }
  }
}
