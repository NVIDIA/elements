// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PropertyValues } from 'lit';
import { html, isServer, nothing } from 'lit';
import { property } from 'lit/decorators/property.js';
import { ifDefined } from 'lit/directives/if-defined.js';

import { Checkbox } from '@nvidia-elements/core/checkbox';
import { Dropdown } from '@nvidia-elements/core/dropdown';
import { Control } from '@nvidia-elements/core/forms';
import { Icon } from '@nvidia-elements/core/icon';
import { inputStyles } from '@nvidia-elements/core/input';
import {
  createLightDismiss,
  focusElementTimeout,
  getDisplayValue,
  getElementUpdate,
  getPropertyChanges
} from '@nvidia-elements/core/internal';
import { Menu, MenuItem } from '@nvidia-elements/core/menu';
import { Tag } from '@nvidia-elements/core/tag';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { ContainerElement } from '@nvidia-elements/core/internal';
import type { I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';

import styles from './combobox.css?inline';

const comboboxI18nDefaults = {
  select: 'select',
  selected: 'selected',
  noResults: 'no results',
  create: 'create'
} satisfies I18nDefaults;

/**
 * @element nve-combobox
 * @description Combines an editable input with an autocomplete dropdown. Pair the input with a datalist or select to supply options.
 * @documentation https://nvidia.github.io/elements/docs/elements/combobox/
 * @since 0.17.0
 * @entrypoint \@nvidia-elements/core/combobox
 * @slot - default slot for an input and a datalist/select element
 * @slot prefix-icon - slot for icon before the input
 * @slot footer - slot for dropdown footer content
 * @cssprop --scroll-height
 * @cssprop --padding
 * @cssprop --font-size
 * @cssprop --height
 * @cssprop --background
 * @cssprop --color
 * @cssprop --border-radius
 * @cssprop --border
 * @cssprop --cursor
 * @cssprop --font-weight
 * @cssprop --width
 * @cssprop --border-color
 * @cssprop --max-height
 * @cssprop --text-transform
 * @csspart tag - The tag element for selected items
 * @csspart dropdown - The dropdown popup element
 * @csspart menu - The menu element
 * @csspart menu-item - The menu item elements
 * @csspart checkbox - The checkbox element
 * @csspart icon - The icon element
 * @event scroll - Fires when the user scrolls the dropdown option list. Throttled to one dispatch per animation frame. `detail: { scrollTop, scrollHeight, clientHeight }`.
 * @event create - Fires when the user confirms a value that doesn't match any existing option and the `behavior-create` attribute exists. `detail: { value }`.
 * @csspart create-option - The menu item element for creating new options
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-autocomplete-list/
 */
@scopedRegistry()
export class Combobox extends Control implements ContainerElement {
  protected override get i18nDefaults(): I18nDefaults {
    return comboboxI18nDefaults;
  }

  /**
   * Reduces the visual container for a minimal borderless appearance while preserving whitespace bounds.
   * Use when embedding within another container such as a toolbar.
   */
  @property({ type: String, reflect: true }) container: 'flat';

  /** Controls inline tags in multi-select mode. */
  @property({ type: String, reflect: true, attribute: 'tag-layout' }) tagLayout: 'hidden' | 'wrap';

  /** Enable creation of new options when the input value doesn't match any existing option. Dispatches a `create` event with `{ value }` detail. */
  @property({ type: Boolean, reflect: true, attribute: 'behavior-create' }) behaviorCreate: boolean;

  static styles = useStyles([...Control.styles, inputStyles, styles]);

  static readonly metadata = {
    tag: 'nve-combobox',
    version: '0.0.0'
  };

  static elementDefinitions = {
    [Checkbox.metadata.tag]: Checkbox,
    [Icon.metadata.tag]: Icon,
    [Dropdown.metadata.tag]: Dropdown,
    [Menu.metadata.tag]: Menu,
    [MenuItem.metadata.tag]: MenuItem,
    [Tag.metadata.tag]: Tag
  };

  /**
   * If a <select> exists, on focus all options show by default.
   * If a <datalist> exists, on focus only options that match the current input value show.
   */

  #_datalist: HTMLSelectElement | null;
  get #datalist(): HTMLSelectElement | null {
    if (!this.#_datalist) {
      this.#_datalist = this.shadowRoot
        ? ((this.shadowRoot
            .querySelector('slot')
            ?.assignedElements({ flatten: true })
            ?.find(i => i.tagName === 'DATALIST' || i.tagName === 'SELECT') ??
            this.querySelector('datalist, select')) as HTMLSelectElement)
        : null;
    }
    return this.#_datalist;
  }

  #_select: HTMLSelectElement | null;
  get #select(): HTMLSelectElement | null {
    if (!this.#_select) {
      this.#_select = this.shadowRoot
        ? ((this.shadowRoot
            .querySelector('slot')
            ?.assignedElements({ flatten: true })
            ?.find(i => i.tagName === 'SELECT') ?? this.querySelector('select')) as HTMLSelectElement)
        : null;
    }
    return this.#_select;
  }

  get #options(): HTMLOptionElement[] {
    return Array.from(this.#datalist?.options ? this.#datalist.options : []);
  }

  get #items() {
    return Array.from(this.shadowRoot!.querySelectorAll<MenuItem>(MenuItem.metadata.tag));
  }

  get #dropdown() {
    return this.shadowRoot!.querySelector<Dropdown>(Dropdown.metadata.tag);
  }

  get #input() {
    return this.shadowRoot!.querySelector('[input]');
  }

  get #tags() {
    return this.shadowRoot!.querySelector('.tags');
  }

  get #hasAvailableOptions() {
    return this.#options.find(o => !o.disabled && !o.hidden);
  }

  get #hasFooterContent() {
    return !!this.querySelector('[slot="footer"]');
  }

  get #showCreateItem(): boolean {
    if (!this.behaviorCreate || this.input?.disabled) return false;
    const value = this.input?.value.trim();
    if (!value) return false;
    return !this.#findOptionMatch(value);
  }

  #findOptionMatch(value: string): HTMLOptionElement | undefined {
    const lower = value.toLowerCase();
    return this.#options.find(o => {
      const display = o.textContent!.trim() || o.value;
      return display.toLowerCase() === lower || o.value.toLowerCase() === lower;
    });
  }

  #observers: (MutationObserver | ResizeObserver)[] = [];
  #syncPending = false;
  #overflowFrame?: number;
  #overflowObserver?: ResizeObserver;
  #overflowTarget: Element | null = null;

  protected _associateDatalist = false;

  protected get prefixContent() {
    return this.#select?.multiple && !this.#tagLayoutIsHidden
      ? html` <div class="tags-label" aria-hidden="true"
            >${this.#select.selectedOptions.length} ${this.i18n.selected}</div
          >
          <div class="tags">
            ${Array.from<HTMLOptionElement>(this.#select.selectedOptions).map(
              o =>
                html` <nve-tag
                  part="tag"
                  readonly
                  color="gray-slate"
                  closable
                  .value=${o.value}
                  @click=${() => this.#selectValue(o)}
                  >${getDisplayValue(o)}</nve-tag
                >`
            )}
          </div>`
      : html`<slot name="prefix-icon"></slot>`;
  }

  get #tagLayoutIsHidden() {
    return this.tagLayout === 'hidden';
  }

  get #largeOptionsList() {
    return (this.#datalist?.options?.length ?? 0) > 50;
  }

  get #isPristine() {
    return !this._internals.states.has('dirty');
  }

  protected get suffixContent() {
    if (isServer) return nothing;
    const options = this.#options;
    const largeOptionsList = this.#largeOptionsList;
    const isPristine = this.#isPristine;
    const visibleOptions = options.filter(o => !o.hidden).filter(o => !(o.value === '' && o.disabled));
    const hasNoResults = visibleOptions.filter(o => !o.disabled).length === 0;
    const showCreateItem = this.#showCreateItem;
    // Keep the markup compact within the method line limit.
    // oxfmt-ignore
    return html`
    <nve-dropdown part="dropdown" .popoverType=${'manual'} .modal=${false} @open=${this.#openDropdown} @close=${this.#closeDropdown} hidden .anchor=${this.#input as HTMLElement} position="bottom">
      <nve-menu part="menu" role="listbox" style="--width: 100%; --min-width: fit-content" aria-label=${ifDefined(this.i18n.select)}>
        ${visibleOptions.map(
          o => html`
          <nve-menu-item part="menu-item" .option=${getDisplayValue(o)} role="option" @click=${() => this.#selectValue(o)} ?selected=${o.selected} aria-selected=${o.selected ? 'true' : 'false'} ?disabled=${o.disabled} aria-label=${getDisplayValue(o)}>
            ${this.#getOptionCheckbox(o)}
            ${largeOptionsList || isPristine ? getDisplayValue(o) : html`<span role="presentation">${(o.label ? o.label : o.value)?.split('')?.map((c, ci) => html`<span ?matches=${this.#characterAtIndexMatches(c, ci)}>${c}</span>`)}</span>`}
          </nve-menu-item>`
        )}
        ${hasNoResults && !showCreateItem ? html`<nve-menu-item part="menu-item" .value=${''} disabled>${this.i18n.noResults}</nve-menu-item>` : nothing}
        ${
          showCreateItem
            ? html`<nve-menu-item part="create-option" role="button" aria-label=${`${this.i18n.create} "${this.input?.value.trim()}"`} @click=${this.#onCreateItemClick}>
          <nve-icon part="icon" name="add" size="sm"></nve-icon> "${this.input?.value.trim()}"
        </nve-menu-item>`
            : nothing
        }
      </nve-menu>
      <slot name="footer"></slot>
    </nve-dropdown>`;
  }

  #getOptionCheckbox(o: HTMLOptionElement) {
    const select = this.#select;
    if (select?.multiple && this.#largeOptionsList) {
      return html`<input
        aria-hidden="true"
        type="checkbox"
        .checked=${o.selected}
        .disabled=${o.disabled}
        .name=${o.selected ? 'check' : undefined} />`;
    } else if (select?.multiple) {
      /* eslint-disable @nvidia-elements/lint/no-missing-control-label */
      return html`<nve-checkbox part="checkbox"
        ><input
          aria-hidden="true"
          type="checkbox"
          .checked=${o.selected}
          .disabled=${o.disabled}
          .name=${o.selected ? 'check' : undefined}
      /></nve-checkbox>`;
    } else if (select) {
      return html`<nve-icon part="icon" name="check" size="sm"></nve-icon>`;
    } else {
      return nothing;
    }
  }

  firstUpdated(props: PropertyValues<this>) {
    super.firstUpdated(props);
    this.shadowRoot!.addEventListener('slotchange', () => this.#onSlottedChildMutation());
    void this.#initializeAfterFirstUpdate();
  }

  async #initializeAfterFirstUpdate() {
    await this.updateComplete;
    this.#setupSingleSelect();
    this.#setupMultipleSelect();
    this.#setupAutoCompleteKeyEvents();
    this.#setupMenuItemUpdateEvents();
    this.#setupOpenKeyEvents();
    this.#setupSlotStates();
    await this.#setupLightDismiss();
    this.input.setAttribute('list', '');
    this.input.autocomplete = 'off';
  }

  updated(props: PropertyValues<this>) {
    super.updated(props);
    this.#setupOverflowListener();
  }

  connectedCallback() {
    super.connectedCallback();
    const observer = new MutationObserver(() => this.#onSlottedChildMutation());
    observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['selected', 'disabled', 'value'],
      characterData: true
    });
    this.#observers.push(observer);
    this.#setupOptionObservers();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#observers.forEach(observer => observer.disconnect());
    this.#observers.length = 0;
    this.#overflowObserver?.disconnect();
    this.#overflowTarget = null;
    this._internals.states.delete('multiple-overflow');
    this.#cleanupOptionObservers();
    if (this.#overflowFrame !== undefined) cancelAnimationFrame(this.#overflowFrame);
    this.#overflowFrame = undefined;
  }

  reset() {
    this.#dropdown!.hidePopover();
    if (this.#select) {
      this.#select.selectedIndex = -1;
    }
    super.reset();
  }

  /** Select all options provided */
  selectAll() {
    this.#options.forEach(o => (o.selected = true));
    this.requestUpdate();
    this.#select!.dispatchEvent(new Event('input', { bubbles: true }));
    this.#select!.dispatchEvent(new Event('change', { bubbles: true }));
  }

  #setupSingleSelect() {
    if (this.#select && !this.#select.multiple) {
      this.#setupInitialValue();
      this.#syncSelectValueStates();
    }
  }

  #setupMultipleSelect() {
    if (this.#select?.multiple) {
      this.#setupInitialValue();
      this.#syncSelectValueStates();
      this._internals.states.add('multiple');
    }
  }

  #setupInitialValue() {
    const selected = Array.from(this.#select!.selectedOptions).find((o: HTMLOptionElement) =>
      o.hasAttribute('selected')
    );
    if (selected && !this.#select!.multiple && !this.input.defaultValue) {
      this.input.value = getDisplayValue(selected);
    }
  }

  #updateInputValue() {
    if (!this.#select!.multiple && !this.input.defaultValue) {
      this.input.value = getDisplayValue(
        Array.from(this.#select!.selectedOptions).find(o => o.value === this.#select!.value)!
      );
    }
  }

  #syncSelectValueStates() {
    this.#observers.push(
      getElementUpdate(this.#select!, 'value', () => {
        this.#updateInputValue();
        this.requestUpdate();
      })
    );
  }

  #trackedOptions = new Map<HTMLOptionElement, ReturnType<typeof getPropertyChanges>>();

  #setupOptionObservers() {
    this.#_datalist = null;
    this.#_select = null;
    this.#syncOptionSelectedStates();
    this.requestUpdate();
  }

  #cleanupOptionObservers() {
    this.#trackedOptions.forEach(cleanup => cleanup?.());
    this.#trackedOptions.clear();
  }

  #syncOptionSelectedStates() {
    if (!this.isConnected) return;
    this.#options.forEach(o => {
      if (!this.#trackedOptions.has(o)) {
        this.#trackedOptions.set(
          o,
          getPropertyChanges(o, 'selected', () => this.requestUpdate())
        );
      }
    });
  }

  #onSlottedChildMutation() {
    if (!this.#syncPending) {
      this.#syncPending = true;
      queueMicrotask(() => {
        this.#syncPending = false;
        if (!this.isConnected) return;
        this.#_datalist = null;
        this.#_select = null;
        this.#cleanupStaleTrackedOptions();
        this.#syncOptionSelectedStates();
        this.requestUpdate();
      });
    }
  }

  #cleanupStaleTrackedOptions() {
    const currentOptions = new Set(this.#options);
    for (const [tracked, cleanup] of this.#trackedOptions) {
      if (!currentOptions.has(tracked)) {
        cleanup?.();
        this.#trackedOptions.delete(tracked);
      }
    }
  }

  #openDropdown() {
    this.#dropdown!.hidden = false;
  }

  #closeDropdown() {
    this.#dropdown!.hidden = true;
    this._internals.states.delete('dirty');
    this.#validateSingleSelectValue();
  }

  #setupAutoCompleteKeyEvents() {
    this.addEventListener('keydown', (e: KeyboardEvent) => {
      const value = this.input.value.trim();

      if (e.code === 'Tab') {
        if (this.#hasAvailableOptions && this.#dropdown!.matches(':popover-open') && value !== '') {
          e.preventDefault();
          // the menu item option property caches/stores the option value instead of value to prevent unnecessary lit lifecycle updates for each menu item
          this.#setInputValue((this.#items[0] as MenuItem & { option: string }).option);
          this.#setSelectValue(
            this.#options.find(
              o => (o.label ? o.label : o.value) === (this.#items[0] as MenuItem & { option: string }).option
            )!
          );
        }
        this.#dropdown!.hidePopover();
      }

      if (e.code === 'Enter' && this.behaviorCreate && !this.input.disabled && value) {
        const match = this.#findOptionMatch(value);
        if (match) {
          this.#selectValue(match);
        } else {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.#dispatchCreate();
        }
      }
    });
  }

  #setupMenuItemUpdateEvents() {
    this.input.addEventListener('input', () => this.#filterOptions());
    this.shadowRoot!.addEventListener('slotchange', () => this.#filterOptions());
  }

  async #setupLightDismiss() {
    const dropdown = this.#dropdown!;
    await dropdown.updateComplete;
    const options = {
      element: dropdown.shadowRoot!.querySelector<HTMLElement>('[internal-host]')!,
      focusElement: this.input
    };
    createLightDismiss(options, () => {
      if (this.#dropdown!.matches(':popover-open')) {
        this.#dropdown!.hidePopover();
      }
    });
  }

  #setupOpenKeyEvents() {
    this.#tags?.addEventListener('pointerup', () => {
      if (this.tagLayout !== 'wrap') return;
      this.input.focus();
      setTimeout(() => this.#openListBox(), 0);
    });

    this.input.addEventListener('pointerdown', () => {
      this.#openListBox();
    });

    this.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.code !== 'Tab' && e.code !== 'Escape') {
        this.#openListBox();
      }

      if (e?.code === 'ArrowDown' && (this.getRootNode() as ShadowRoot).activeElement === this.input) {
        this.#dropdown!.tabIndex = 0;
        this.#items[0]?.focus();
        e.preventDefault();
      }
    });
  }

  #selectValue(option: { selected?: boolean; label?: string; value?: string }) {
    if (!this.#select?.multiple) {
      this.#setInputValue(getDisplayValue(option));
      this.#dropdown!.hidePopover();
      focusElementTimeout(this.input);
    }

    if (this.#select) {
      option.selected = !option.selected;
      this.#setSelectValue(option);
    }

    this.requestUpdate();
  }

  #onCreateItemClick() {
    this.#dispatchCreate();
  }

  #dispatchCreate() {
    const value = this.input.value.trim();
    if (value) {
      this.dispatchEvent(new CustomEvent('create', { detail: { value }, bubbles: true, composed: true }));
      this.input.value = '';
      this.#dropdown!.hidePopover();
      focusElementTimeout(this.input);
      this.requestUpdate();
    }
  }

  #characterAtIndexMatches(character: string, index: number) {
    if (this.#hasAvailableOptions) {
      return this.input.value.toLowerCase()[index]?.toLowerCase() === character.toLowerCase();
    }
    return false;
  }

  #filterOptions() {
    this.#options.forEach(option => {
      const hasLabel = option.textContent!.trim().length;
      if (hasLabel) {
        const matchesLabel = option.textContent!.toLocaleLowerCase().includes(this.input?.value.toLowerCase());
        option.hidden = !matchesLabel;
      } else {
        const matchesValue = option.value.toLocaleLowerCase().includes(this.input?.value.toLowerCase());
        option.hidden = !matchesValue;
      }
    });
    this.requestUpdate();
  }

  #openListBox() {
    if (!this.input.disabled && !this.#dropdown!.matches(':popover-open')) {
      const { width } = this.#input!.getBoundingClientRect();
      if (this.#select) {
        this.#options.forEach(option => (option.hidden = false));
        this.requestUpdate();
      } else {
        this.#filterOptions();
      }
      this.#dropdown!.style.setProperty('--min-width', `${width}px`);
      // explicitly provide source as the performance optimizations in the suffixContent getter prevent the dropdown from setting its anchor/trigger reliably
      this.#dropdown!.showPopover({ source: this.#input as HTMLElement });
      this.#dropdown!.tabIndex = -1;
    }
  }

  #validateSingleSelectValue() {
    const invalidInputValue =
      this.#select &&
      !this.#select.multiple &&
      !this.#options.filter(o => !(o.value === '' && o.disabled)).find(o => getDisplayValue(o) === this.input.value);
    if (invalidInputValue) {
      this.#options.forEach(o => (o.selected = false));
      this.#setInputValue('');
      this.#setSelectValue({ value: '', selected: false });
    }
  }

  #setInputValue(value: string) {
    this.input.value = value;
    this.input.dispatchEvent(new Event('input', { bubbles: true }));
    this.input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  #setSelectValue(option: { value?: string; selected?: boolean }) {
    const found = [...this.#options, { value: '', selected: null as boolean | null }].find(
      o => o.value === option.value
    );
    if (found) found.selected = option.selected ?? null;

    if (this.#select && !this.#select.multiple) {
      this.#select.value = option.value!;
    }

    this.#select?.dispatchEvent(new Event('input', { bubbles: true }));
    this.#select?.dispatchEvent(new Event('change', { bubbles: true }));
  }

  #setupOverflowListener() {
    if (!this.isConnected) return;
    const tags = this.#select?.multiple && !this.#tagLayoutIsHidden ? this.#tags : null;
    if (tags === this.#overflowTarget) return;

    this.#overflowObserver?.disconnect();
    this.#overflowTarget = tags;
    if (this.#overflowFrame !== undefined) cancelAnimationFrame(this.#overflowFrame);
    this.#overflowFrame = undefined;
    if (!tags) {
      this._internals.states.delete('multiple-overflow');
      return;
    }

    this.#overflowObserver ??= new ResizeObserver(() => {
      if (this.#overflowFrame !== undefined) return;
      // Overflow styles can resize the input and tags. Apply them outside observer delivery.
      this.#overflowFrame = requestAnimationFrame(() => {
        this.#overflowFrame = undefined;
        const currentTags = this.#tags;
        if (this.isConnected && currentTags) this.#updateMultipleOverflow(currentTags.getBoundingClientRect().width);
      });
    });
    this.#overflowObserver.observe(tags);
    this.#overflowObserver.observe(this.#input!);
  }

  #updateMultipleOverflow(tagWidth: number) {
    const INPUT_MIN_WIDTH = 100;
    if (this.#select?.multiple && tagWidth > this.#input!.getBoundingClientRect().width - INPUT_MIN_WIDTH) {
      this._internals.states.add('multiple-overflow');
    } else {
      this._internals.states.delete('multiple-overflow');
    }
  }

  #setupSlotStates() {
    this.#setSlotStates();
    this.shadowRoot!.addEventListener('slotchange', () => this.#setSlotStates());
  }

  #setSlotStates() {
    if (this.#hasFooterContent) {
      this._internals.states.add('footer-content');
    } else {
      this._internals.states.delete('footer-content');
    }
  }
}
