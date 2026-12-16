// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { LitElement, html, isServer, nothing, type PropertyValues } from 'lit';
import { property } from 'lit/decorators/property.js';
import { queryAssignedElements } from 'lit/decorators/query-assigned-elements.js';
import { state } from 'lit/decorators/state.js';

import { Checkbox } from '@nvidia-elements/core/checkbox';
import { Icon } from '@nvidia-elements/core/icon';
import { IconButton } from '@nvidia-elements/core/icon-button';
import {
  StateSelectedController,
  TypeExpandableController,
  TypeSelectableController,
  audit,
  getFlattenedFocusableItems,
  hostAttr,
  isFocusable,
  stateExpanded,
  stateHighlighted,
  typeSSR
} from '@nvidia-elements/core/internal';
import { TypeAnchorController, TypeCommandController } from '@nvidia-elements/forms/internal';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { I18nController, type I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import type { Tree } from './tree.js';
import { updateNodeSelection } from './utils.js';
import styles from './tree-node.css?inline';

const i18nDefaults = {
  expand: 'expand'
} satisfies I18nDefaults;

function isExpandable(node: TreeNode) {
  return node.expandable || node.expanded || !!node.nodes?.length;
}

/**
 * @element nve-tree-node
 * @description A tree view widget presents a hierarchical list. Any item in the hierarchy may have child items, and items that have children can expand or collapse to show or hide the children.
 * @documentation https://nvidia.github.io/elements/docs/elements/tree/
 * @since 1.2.0
 * @entrypoint \@nvidia-elements/core/tree
 * @event open - Dispatched when the node opens.
 * @event close - Dispatched when the node closes.
 * @event select - Dispatched when the node selection state changes.
 * @command --select - use to select the node
 * @command --deselect - use to deselect the node
 * @command --toggle-select - use to toggle the node selection state
 * @command --open - use to open the node
 * @command --close - use to close the node
 * @command --toggle - use to toggle open / closed state of the node
 * @slot - Use default slot for basic text content or nested <nve-tree-node> elements.
 * @slot prefix - Use for prefix content before the node title.
 * @slot suffix - Use for suffix content after the node title.
 * @slot content - Use only for extended long form content containing interactive elements or form inputs.
 * @cssprop --color
 * @cssprop --border-radius
 * @cssprop --font-size
 * @cssprop --min-height
 * @cssprop --text-wrap
 * @cssprop --font-weight
 * @cssprop --width

 * @csspart icon-button - The icon button element
 * @csspart icon - The icon element
 * @csspart checkbox - The checkbox element

 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/treeview/
 *
 */
@audit()
@typeSSR({ log: false }) // warning about ssr mismatch disabled as tree node will never be a 1:1 match in ssr due to performance constraints and slot complexity
@stateExpanded<TreeNode>(node => ({ isExpandable: isExpandable(node) }))
@scopedRegistry()
@stateHighlighted()
export class TreeNode extends LitElement {
  /** Command to invoke on a node title click or Enter on its header. */
  @property({ type: String }) command = '';

  /** ID of the element that receives the command. */
  @property({ type: String, reflect: true }) commandfor: string | null = null;

  /** Direct command target, taking precedence over commandfor. */
  @property({ attribute: false }) commandForElement: HTMLElement | null = null;

  /**
   * Determines if node is in an expanded state.
   */
  @property({ type: Boolean, reflect: true }) expanded = false;

  /**
   * Determines whether if node is in a selected state.
   */
  @property({ type: Boolean, reflect: true }) selected = false;

  /**
   * Determines whether a node can be expandable. Expandable by default if slotted nodes exist.
   */
  @property({ type: Boolean }) expandable = false;

  /**
   * Determines whether a node can be in a selected state. Nodes can be in a single or multi select state.
   */
  @property({ type: String }) selectable: 'single' | 'multi';

  /**
   * Determines the highlighted state of the element. Highlighted states serve non-interactive selections where nodes may relate to other selected portions of the UI.
   */
  @property({ type: Boolean }) highlighted = false;

  #i18nController: I18nController<this> = new I18nController<this>(this, i18nDefaults);

  /**
   * Updates internal string values for internationalization.
   */
  @property({ type: Object }) i18n = this.#i18nController.i18n;

  /** @private */
  @hostAttr() slot = 'nodes';

  get #tree() {
    return this.closest<Tree>('nve-tree');
  }

  /**
   * Returns the slotted child tree nodes.
   */
  @queryAssignedElements({ slot: 'nodes' }) readonly nodes!: TreeNode[];

  /** @private */
  @state() indeterminate = false;

  /** @private */
  @state() behaviorExpand = false;

  /** @private */
  @state() behaviorSelect = false;

  #typeAnchorController = new TypeAnchorController(this);

  #typeExpandableController = new TypeExpandableController(this);

  #typeSelectableController = new TypeSelectableController(this);

  #typeCommandController = new TypeCommandController(this, { events: [] });

  constructor() {
    super();
    new StateSelectedController(this);
  }

  /** @private */
  get readOnly(): boolean {
    return this.#typeAnchorController.readOnly;
  }

  static metadata = {
    tag: 'nve-tree-node',
    version: '0.0.0',
    parents: ['nve-tree', 'nve-tree-node']
  };

  static elementDefinitions = {
    [IconButton.metadata.tag]: IconButton,
    [Icon.metadata.tag]: Icon,
    [Checkbox.metadata.tag]: Checkbox
  };

  static styles = useStyles([styles]);

  declare _internals: ElementInternals;

  /* eslint-disable @nvidia-elements/lint/no-missing-control-label */
  render() {
    return html`
      <div internal-host @slotchange=${this.#nodeUpdate}>
        <div part="_node">
          ${
            isExpandable(this)
              ? html` <nve-icon-button
                  part="icon-button"
                  exportparts="icon:icon-button-icon"
                  @pointerup=${this.#toggleExpand}
                  role="presentation"
                  tabindex="-1"
                  size="sm"
                  container="inline"
                  nofocus>
                  <nve-icon part="icon" name="caret" direction=${this.expanded ? 'down' : 'right'} size="sm"></nve-icon>
                </nve-icon-button>`
              : nothing
          }
          ${
            this.selectable === 'multi'
              ? html` <nve-checkbox part="checkbox" nofocus>
                  <input
                    type="checkbox"
                    @change=${this.#toggleMultiSelection}
                    .checked=${this.selected}
                    .indeterminate=${this.indeterminate}
                    .ariaLabel=${this.i18n.expand}
                    tabindex="-1" />
                </nve-checkbox>`
              : nothing
          }
          <div tabindex="0" part="_node-header">
            <div class="node-title" @click=${this.#nodeHeaderClick}>
              <slot name="prefix" part="_prefix"></slot>
              <slot></slot>
              <slot name="suffix" part="_suffix"></slot>
            </div>
            <slot name="content" part="_content"></slot>
          </div>
        </div>
        <div role="group" part="_nodes" ?inert=${!this.expanded}><slot name="nodes"></slot></div>
      </div>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    attachInternals(this);
    this._internals.role = 'treeitem';
    this.addEventListener('keydown', this.#onKeydown);
    this.addEventListener('keyup', this.#onKeyup);
    this.#nodeUpdate();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this.#onKeydown);
    this.removeEventListener('keyup', this.#onKeyup);
  }

  protected willUpdate(properties: PropertyValues<this>) {
    super.willUpdate(properties);
    if (isServer || !properties.has('expanded')) return;
    // Move focus before rendering makes the collapsed child group inert.
    if (!this.expanded && this.#hasFocusInChildNodes) {
      this.shadowRoot?.querySelector<HTMLElement>('[part="_node-header"]')?.focus({ preventScroll: true });
    }
  }

  protected updated(properties: PropertyValues<this>) {
    super.updated(properties);
    if (properties.has('expanded')) this.#tree?._handleNodeExpansionChange();
    if (properties.has('selected')) this.#tree?._handleNodeSelectionChange();
  }

  get #hasFocusInChildNodes() {
    return this.nodes.some(node => node.matches(':focus-within'));
  }

  /** opens and sets the expanded state automatically if behaviorExpand is true */
  open() {
    this.#typeExpandableController.open();
  }

  /** closes and sets the expanded state automatically if behaviorExpand is true */
  close() {
    this.#typeExpandableController.close();
  }

  #nodeUpdate() {
    this.requestUpdate();
    this.#toggleExpandableState();
  }

  #toggleExpandableState() {
    isExpandable(this) ? this._internals.states.add('is-expandable') : this._internals.states.delete('is-expandable');
  }

  #onKeydown = (e: KeyboardEvent) => {
    const isSelectionKey = this.selectable && e.code === 'Space';
    const isExpansionKey = isExpandable(this) && (e.code === 'ArrowLeft' || e.code === 'ArrowRight');

    if (e.target === this && (isSelectionKey || isExpansionKey)) {
      e.preventDefault();
    }
  };

  #invokeFromKeyboard(e: KeyboardEvent) {
    if (e.code !== 'Enter' || e.defaultPrevented || e.repeat) {
      return;
    }
    const origin = e.composedPath()[0];
    const header = this.shadowRoot?.querySelector('[part="_node-header"]');
    if (origin === header || origin === this) {
      this.#typeCommandController.invoke();
    }
  }

  #onKeyup = (e: KeyboardEvent) => {
    this.#invokeFromKeyboard(e);
    if (isExpandable(this) && e.code === 'ArrowLeft' && e.target === this) {
      this.close();
    }

    if (isExpandable(this) && e.code === 'ArrowRight' && e.target === this) {
      this.open();
    }

    if (e.code === 'Space' && e.target === this && this.selectable) {
      this.#toggleSelection();
    }
  };

  #nodeHeaderClick(e: Event) {
    const hasFocusableElements = getFlattenedFocusableItems(e.currentTarget as HTMLElement).length;
    if (isExpandable(this) && !this.selectable && !hasFocusableElements) {
      this.#toggleExpand();
    }

    const clickedControl = this.#getClickedControl(e);
    if (this.selectable && (!clickedControl || this.#isDefaultSlotLink(clickedControl))) {
      this.#toggleSelection();
    }

    if (!clickedControl && !e.defaultPrevented) {
      this.#typeCommandController.invoke();
    }
  }

  #getClickedControl(e: Event) {
    // Stop at the title so the focusable row and its ancestors aren't treated as clicked controls.
    for (const target of e.composedPath()) {
      if (target === e.currentTarget) break;
      if (target instanceof Element && isFocusable(target)) return target;
      if (target instanceof HTMLLabelElement && target.control && isFocusable(target.control)) return target.control;
    }
    return undefined;
  }

  #isDefaultSlotLink(target: Element) {
    return target instanceof HTMLAnchorElement && target.parentElement === this && !target.slot;
  }

  #toggleExpand() {
    this.#typeExpandableController.toggle();
  }

  #toggleSelection() {
    if (this.selectable === 'single') {
      this.#toggleSingleSelection();
    }

    if (this.selectable === 'multi') {
      this.#toggleMultiSelection();
    }
  }

  #toggleSingleSelection() {
    this.#typeSelectableController.toggle();
    if (this.behaviorSelect) {
      this.#tree!.nodes.filter(n => n !== this).forEach(n => (n.selected = false));
    }
  }

  #toggleMultiSelection() {
    this.#typeSelectableController.toggle();

    if (this.behaviorSelect) {
      this.nodes.forEach(n => {
        n.selected = this.selected;
        n.indeterminate = false;
      });
      this.#tree!.nodes.forEach(node => updateNodeSelection(node));
    }
  }
}
