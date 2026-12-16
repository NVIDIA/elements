// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';

import {
  clickOutsideElementBounds,
  appendRootNodeStyle,
  getFlattenedFocusableItems,
  getActiveElement,
  getCustomElementRegistry,
  audit
} from '@nvidia-elements/core/internal';
import { popoverInterest, type PopoverInterestTarget } from '@nvidia-elements/forms/internal';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { Dropdown } from '@nvidia-elements/core/dropdown';

import {
  getHostAnchor,
  handledNoncancelablePopoverCommands
} from '../internal/controllers/type-native-popover.utils.js';
import globalStyles from './dropdown-group.global.css?inline';

const openDelay = 150;
const exitDelay = 300;

type GroupMember = NonNullable<PopoverInterestTarget[typeof popoverInterest]> & {
  detach(): void;
  updateSemantics(): void;
};

type GroupDropdown = Dropdown & { [popoverInterest]?: GroupMember };

interface DropdownInterestSource extends HTMLElement {
  interestForElement?: HTMLElement | null;
  disabled?: boolean;
  readOnly?: boolean;
  _internals?: ElementInternals;
}

interface PendingHover {
  dropdown: Dropdown;
  source: DropdownInterestSource;
  enteredAt: number;
}

interface HoveredDropdown {
  source: DropdownInterestSource;
  committed: boolean;
  exit?: { leftAt: number; accepted?: boolean };
}

function trackInvokerSemantics(dropdown: Dropdown) {
  let links: Map<ElementInternals, { expanded: string | null; hasPopup: string | null }> | undefined;

  function update() {
    if (!links?.size) return;
    const hasMenu = Array.from(dropdown.querySelectorAll('nve-menu')).some(
      menu => menu.closest('nve-dropdown') === dropdown
    );
    const expanded = String(dropdown.matches(':popover-open'));
    links.forEach((semantics, internals) => {
      internals.ariaHasPopup = hasMenu ? 'menu' : semantics.hasPopup;
      internals.ariaExpanded = hasMenu ? expanded : semantics.expanded;
    });
  }

  function restore(internals: ElementInternals) {
    const semantics = links?.get(internals);
    if (!semantics) return;
    internals.ariaHasPopup = semantics.hasPopup;
    internals.ariaExpanded = semantics.expanded;
    links?.delete(internals);
  }

  return {
    update,
    link({ _internals }: DropdownInterestSource) {
      if (!_internals) return;
      links ??= new Map();
      if (links.has(_internals)) return;
      links.set(_internals, { expanded: _internals.ariaExpanded, hasPopup: _internals.ariaHasPopup });
      update();
    },
    unlink({ _internals }: DropdownInterestSource) {
      if (_internals) restore(_internals);
    },
    clear() {
      links?.forEach((_, internals) => restore(internals));
    }
  };
}

const dismissibleGroups = new WeakMap<Document, Set<DropdownGroup>>();

function dismissOnEscape(this: Document, event: KeyboardEvent) {
  if (event.defaultPrevented || event.code !== 'Escape') return;
  const group = Array.from(dismissibleGroups.get(this) ?? []).at(-1);
  if (group) {
    event.preventDefault();
    group.close();
  }
}

/**
 * @element nve-dropdown-group
 * @description Coordinates related dropdowns and cascading submenus. The group reports when a member opens or closes so applications can respond to menu activity.
 * @documentation https://nvidia.github.io/elements/docs/elements/dropdown-group/
 * @since 1.30.1
 * @entrypoint \@nvidia-elements/core/dropdown-group
 * @slot - default slot for dropdown content
 * @event open - Dispatched when a dropdown in the group opens
 * @event close - Dispatched when a dropdown in the group closes
 * @cssprop --arrow-transform - Transform applied to the popover arrow
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/menubar/
 */
@audit()
export class DropdownGroup extends LitElement {
  static styles = useStyles([]);

  static readonly metadata = {
    tag: 'nve-dropdown-group',
    version: '0.0.0',
    children: ['nve-dropdown']
  };

  protected get dropdowns() {
    return Array.from(this.children).filter(
      (child): child is Dropdown => child.localName === 'nve-dropdown' && !child.getAttribute('slot')
    );
  }

  render() {
    return html`
      <div internal-host>
        <slot @slotchange=${this.#syncDropdowns}></slot>
      </div>
    `;
  }

  #openingTriggers = new WeakMap<Dropdown, HTMLElement>();
  #rootDropdown?: Dropdown;
  #members = new Map<Dropdown, GroupMember>();
  #initializingMembers = new WeakSet<Dropdown>();
  #pending?: PendingHover;
  #openingPreview?: { dropdown: Dropdown; canceled: boolean; event?: ToggleEvent };
  #openTimer?: ReturnType<typeof setTimeout>;
  #closeTimer?: ReturnType<typeof setTimeout>;
  #hovered = new Map<Dropdown, HoveredDropdown>();
  #listeners?: AbortController;
  #listenerDocument?: Document;

  #getOpener(dropdown: Dropdown) {
    return this.#getPreviewSource(dropdown) ?? this.#openingTriggers.get(dropdown);
  }

  #focusDropdown(dropdown: Dropdown) {
    getFlattenedFocusableItems(dropdown)[0]?.focus();
  }

  connectedCallback() {
    super.connectedCallback();
    this.#listenerDocument = this.ownerDocument;
    appendRootNodeStyle(this, globalStyles);
    this.#syncDropdowns();
    this.#listenerDocument.addEventListener('pointerup', this.#pointerup);
    this.addEventListener('keydown', this.#keydown);
    this.addEventListener('command', this.#onCommand, true);
    this.addEventListener('beforetoggle', this.#onBeforeToggle, true);
    this.addEventListener('toggle', this.#onToggle, true);
    this.addEventListener('open', this.#onOpen);
    this.addEventListener('close', this.#onClose);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#initializingMembers = new WeakSet();
    this.#cancelPreviewOpening();
    this.#members.forEach(member => member.detach());
    this.#rootDropdown = undefined;
    this.#openingTriggers = new WeakMap();
    this.#listenerDocument?.removeEventListener('pointerup', this.#pointerup);
    this.#listenerDocument = undefined;
    this.removeEventListener('keydown', this.#keydown);
    this.removeEventListener('command', this.#onCommand, true);
    this.removeEventListener('beforetoggle', this.#onBeforeToggle, true);
    this.removeEventListener('toggle', this.#onToggle, true);
    this.removeEventListener('open', this.#onOpen);
    this.removeEventListener('close', this.#onClose);
  }

  #syncDropdowns() {
    if (!this.isConnected) return;
    const members = new Set(this.dropdowns);
    if (this.#rootDropdown && !members.has(this.#rootDropdown)) {
      this.#openingTriggers.delete(this.#rootDropdown);
      this.#rootDropdown = undefined;
    }
    this.#members.forEach((member, dropdown) => {
      if (!members.has(dropdown)) member.detach();
    });
    for (const dropdown of members) {
      if (this.#members.has(dropdown) || this.#initializingMembers.has(dropdown)) continue;
      if (dropdown.hasUpdated) this.#attachDropdown(dropdown);
      else void this.#attachInitializedDropdown(dropdown);
    }
  }

  async #attachInitializedDropdown(dropdown: Dropdown) {
    const initializingMembers = this.#initializingMembers;
    initializingMembers.add(dropdown);
    try {
      if (!dropdown.matches(':defined')) {
        await getCustomElementRegistry(dropdown)?.whenDefined(dropdown.localName);
      }
      await dropdown.updateComplete;
      if (
        dropdown.hasUpdated &&
        this.#initializingMembers === initializingMembers &&
        this.dropdowns.includes(dropdown)
      ) {
        this.#attachDropdown(dropdown);
      }
    } finally {
      initializingMembers.delete(dropdown);
    }
  }

  #pointerup = (event: PointerEvent) => {
    const dropdowns = this.#openDropdowns();
    const path = event.composedPath();
    if (
      dropdowns.length &&
      dropdowns.every(dropdown => {
        const opener = this.#getOpener(dropdown);
        return (!opener || !path.includes(opener)) && clickOutsideElementBounds(event, dropdown);
      })
    ) {
      this.close();
    }
  };

  #keydown(event: KeyboardEvent) {
    const { code } = event;
    const isNavigationKey = code === 'Escape' || code === 'ArrowLeft' || code === 'ArrowRight';
    if (event.defaultPrevented || !isNavigationKey) return;
    const path = event.composedPath();
    const boundary = path.find(
      node =>
        node instanceof HTMLElement && (node.localName === 'nve-dropdown' || node.localName === 'nve-dropdown-group')
    );
    const dropdown = this.#findOwnedDropdown(boundary);
    if (!dropdown && boundary !== this) return;

    if (code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (dropdown) this.#navigate(event, path, dropdown);
  }

  #navigate(event: KeyboardEvent, path: EventTarget[], dropdown: Dropdown) {
    const target = getActiveElement(this.ownerDocument);
    if (!(target instanceof HTMLElement) || !path.includes(target)) return;
    const rtl = getComputedStyle(this).direction === 'rtl';
    const openKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const closeKey = rtl ? 'ArrowRight' : 'ArrowLeft';

    if (event.code === openKey) {
      this.#openSubmenu(target, event);
      return;
    }

    if (event.code === closeKey && target.localName === 'nve-menu-item') {
      event.preventDefault();
      event.stopPropagation();
      dropdown.hidePopover();
    }
  }

  #openSubmenu(
    trigger: HTMLElement & Partial<PopoverTargetAttributes & Pick<HTMLButtonElement, 'commandForElement' | 'command'>>,
    event: KeyboardEvent
  ) {
    if (trigger.matches('[disabled], [readonly]')) return;
    let target: Element | null | undefined;
    if (trigger.popoverTargetElement && trigger.popoverTargetAction !== 'hide') {
      target = trigger.popoverTargetElement;
    } else if (trigger.command === 'show-popover' || trigger.command === 'toggle-popover') {
      target = trigger.commandForElement;
    }
    const submenu = target && this.#findOwnedDropdown(target);
    if (!submenu) return;
    event.preventDefault();
    event.stopPropagation();
    if (!this.#activatePreview(submenu, trigger, 'show')) {
      submenu.showPopover({ source: trigger });
    }
  }

  #findOwnedDropdown(target: unknown): Dropdown | undefined {
    return this.dropdowns.find(dropdown => dropdown === target);
  }

  #getEventDropdown(event: Event) {
    return this.#findOwnedDropdown(event.composedPath()[0]);
  }

  #onCommand(event: Event) {
    if (!(event instanceof CommandEvent) || event.defaultPrevented) return;
    if (handledNoncancelablePopoverCommands.get(event) === this) handledNoncancelablePopoverCommands.delete(event);

    const dropdown = this.#getEventDropdown(event);
    if (!dropdown) return;

    const { command, source } = event;
    if (command === 'hide-popover') {
      this.#cancelPendingHover(dropdown);
    } else if (
      (command === 'show-popover' || command === 'toggle-popover') &&
      this.#activatePreview(dropdown, source, command === 'show-popover' ? 'show' : 'toggle')
    ) {
      this.#preventCommandDefault(event);
    }
  }

  #preventCommandDefault(event: CommandEvent) {
    if (event.cancelable) {
      event.preventDefault();
    } else {
      handledNoncancelablePopoverCommands.set(event, this);
      queueMicrotask(() => handledNoncancelablePopoverCommands.delete(event));
    }
  }

  #onOpen(event: Event) {
    const dropdown = this.#getEventDropdown(event);
    if (!dropdown) return;
    const preview = this.#getUncommittedPreview(dropdown);
    const trigger = this.#getOpener(dropdown);
    const parent = this.#parentForSource(trigger);
    if (!this.#rootDropdown?.matches(':popover-open') || (!preview && parent === null)) {
      this.#rootDropdown = dropdown;
    }
    if (preview) return;
    this.#commitBranch(dropdown);
    if (trigger && this.#isAvailableParent(parent, dropdown)) this.#closeActivationSiblings(dropdown, parent);
    this.#focusDropdown(dropdown);
  }

  #onBeforeToggle(event: ToggleEvent) {
    const dropdown = this.#getEventDropdown(event);
    if (!dropdown) return;
    this.#cancelPendingHover(dropdown);
    if (event.newState === 'open') {
      const opening = this.#openingPreview;
      if (opening?.dropdown === dropdown) {
        opening.event = event;
        if (opening.canceled) event.preventDefault();
      }
      return;
    }
    if (!dropdown.matches(':focus-within') && !this.#hasFocusInBranch(dropdown)) {
      this.#openingTriggers.delete(dropdown);
    }
    this.#forgetPreview(dropdown);
    this.#dismissContainedPreviews(dropdown);
  }

  #onToggle(event: ToggleEvent) {
    const dropdown = this.#getEventDropdown(event);
    if (!dropdown) return;
    this.#members.get(dropdown)?.updateSemantics();
    if (event.newState !== 'open') return;

    // A close and reopen can coalesce into one native toggle without an open event.
    const opener = event.oldState === 'closed' ? this.#openingTriggers.get(dropdown) : undefined;
    const source = this.#getPreviewSource(dropdown) ?? opener ?? event.source;
    if (source instanceof HTMLElement) this.#openingTriggers.set(dropdown, source);
    else this.#openingTriggers.delete(dropdown);
  }

  #onClose(event: Event) {
    const dropdown = this.#getEventDropdown(event);
    if (!dropdown) return;
    const trigger = this.#openingTriggers.get(dropdown);
    const branch = this.#branch(dropdown);
    const closesBranch = branch.some(item => this.#hovered.has(item));
    if (closesBranch) this.#hideBranch(branch);
    this.#retryPendingHover();
    if (dropdown === this.#rootDropdown) this.#rootDropdown = undefined;
    this.#openingTriggers.delete(dropdown);
    this.#restoreFocus(trigger, closesBranch ? [dropdown, ...branch] : [dropdown]);
  }

  #dismissContainedPreviews(dropdown: Dropdown) {
    dropdown.querySelectorAll('nve-dropdown-group').forEach(group => {
      if (group instanceof DropdownGroup) {
        group.#cancelPreviewOpening();
        group.#hovered.forEach((_, preview) => group.#closeBranch(preview));
      }
    });
  }

  /** Closes every descendant dropdown in the group. */
  close() {
    const root = this.#rootDropdown;
    const trigger = root ? this.#getOpener(root) : undefined;
    const restoreFromRoot = root && (!this.#getUncommittedPreview(root) || this.#hasFocusInBranch(root));
    this.#rootDropdown = undefined;
    const dropdowns = this.#sortDeepestFirst(Array.from(this.querySelectorAll('nve-dropdown')));
    this.#cancelPreviewOpening();
    this.querySelectorAll('nve-dropdown-group').forEach(group => {
      if (group instanceof DropdownGroup) group.#cancelPreviewOpening();
    });
    this.#openingTriggers = new WeakMap();
    dropdowns.forEach(dropdown => dropdown.hidePopover());
    if (restoreFromRoot) this.#restoreFocus(trigger, dropdowns);
  }

  #restoreFocus(trigger: HTMLElement | undefined, dropdowns: readonly Dropdown[]) {
    if (!trigger?.isConnected) return;
    const activeElement = this.ownerDocument.activeElement;
    const focusLost = !activeElement || activeElement === this.ownerDocument.body;
    if (focusLost || dropdowns.some(item => item.matches(':focus-within'))) trigger.focus();
  }

  #openDropdowns() {
    return this.dropdowns.filter(dropdown => dropdown.matches(':popover-open'));
  }

  #parentForSource(source?: HTMLElement): Dropdown | null | false {
    for (let element = source; element;) {
      const boundary = element.closest('nve-dropdown, nve-dropdown-group');
      if (boundary) {
        if (boundary === this || boundary.contains(this)) return null;
        return this.#findOwnedDropdown(boundary) ?? false;
      }
      const root = element.getRootNode();
      element = root instanceof ShadowRoot && root.host instanceof HTMLElement ? root.host : undefined;
    }
    return null;
  }

  #ancestors(dropdown: Dropdown) {
    const ancestors = new Set<Dropdown>();
    let parent = this.#parentOf(dropdown);
    while (parent && parent !== dropdown && !ancestors.has(parent)) {
      ancestors.add(parent);
      parent = this.#parentOf(parent);
    }
    return ancestors;
  }

  #parentOf(dropdown: Dropdown) {
    return this.#parentForSource(this.#getOpener(dropdown));
  }

  #branch(dropdown: Dropdown) {
    return this.#openDropdowns().filter(item => item === dropdown || this.#ancestors(item).has(dropdown));
  }

  #branchAt(path: EventTarget[]) {
    const dropdown = this.dropdowns.find(item => path.includes(item));
    return dropdown && this.#ancestors(dropdown).add(dropdown);
  }

  #hasFocusInBranch(dropdown: Dropdown) {
    return this.#branch(dropdown).some(item => item.matches(':focus-within'));
  }

  #sortDeepestFirst(dropdowns: Dropdown[]) {
    if (dropdowns.length < 2) return dropdowns;
    const byDepth = dropdowns.map(dropdown => ({ dropdown, depth: this.#closeDepth(dropdown) }));
    byDepth.sort((first, second) => second.depth - first.depth);
    return byDepth.map(({ dropdown }) => dropdown);
  }

  #closeDepth(dropdown: Dropdown) {
    const chain = new Set<Dropdown>();
    let current: Dropdown | null | undefined = dropdown;
    while (current && this.contains(current) && !chain.has(current)) {
      chain.add(current);
      const container: HTMLElement | null = current.parentElement;
      const openerParent: Dropdown | null | false = container instanceof DropdownGroup && container.#parentOf(current);
      current = openerParent || container?.closest('nve-dropdown');
    }
    return chain.size;
  }

  #hideBranch(branch: Dropdown[]) {
    this.#sortDeepestFirst(branch).forEach(item => item.hidePopover());
  }

  #closeBranch(dropdown: Dropdown) {
    this.#hideBranch(this.#branch(dropdown));
  }

  #siblings(dropdown: Dropdown, parent: Dropdown | null) {
    return this.#openDropdowns().filter(item => item !== dropdown && this.#parentOf(item) === parent);
  }

  #hasBlockingSibling(siblings: Dropdown[]) {
    return siblings.some(item => this.#getUncommittedPreview(item) || this.#hasFocusInBranch(item));
  }

  #prepareHover(dropdown: Dropdown, source: HTMLElement, switchAt: number): boolean | number | 'blocked' {
    const parent = this.#parentForSource(source);
    if (!this.#isAvailableParent(parent, dropdown)) return false;
    const siblings = this.#siblings(dropdown, parent);
    if (!siblings.length) return true;
    if (this.#hasBlockingSibling(siblings)) return 'blocked';
    const remaining = switchAt - performance.now();
    return remaining > 0 ? remaining : true;
  }

  #isAvailableParent(parent: Dropdown | null | false, dropdown: Dropdown): parent is Dropdown | null {
    return (
      parent === null ||
      (parent !== false &&
        parent.matches(':popover-open') &&
        parent !== dropdown &&
        !this.#ancestors(parent).has(dropdown))
    );
  }

  #activatePreview(dropdown: Dropdown, source: Element | null, action: 'show' | 'toggle') {
    if (!(source instanceof HTMLElement) || !dropdown.matches(':popover-open')) return false;
    if (!this.#canActivatePreview(dropdown, source, action)) return false;

    const parent = this.#parentForSource(source);
    if (!this.#isAvailableParent(parent, dropdown)) return false;
    this.#commitActivation(dropdown, source, parent);
    return true;
  }

  #canActivatePreview(dropdown: Dropdown, source: DropdownInterestSource, action: 'show' | 'toggle') {
    if (action === 'toggle') {
      return this.#getUncommittedPreview(dropdown)?.source === source && this.#isValidPreview(dropdown, source);
    }
    return (
      this.#members.has(dropdown) && this.dropdowns.includes(dropdown) && this.#isAvailableSource(dropdown, source)
    );
  }

  #commitActivation(dropdown: Dropdown, source: HTMLElement, parent: Dropdown | null) {
    const preview = this.#hovered.get(dropdown);
    const shouldFocus = !preview || this.#openingTriggers.has(dropdown);
    if (preview) preview.source = source;
    if (shouldFocus) this.#openingTriggers.set(dropdown, source);
    if (!parent) this.#rootDropdown = dropdown;
    this.#commitBranch(dropdown);
    this.#closeActivationSiblings(dropdown, parent);
    if (shouldFocus) this.#focusDropdown(dropdown);
  }

  #closeActivationSiblings(dropdown: Dropdown, parent: Dropdown | null) {
    this.#siblings(dropdown, parent)
      .filter(sibling => parent || this.#hovered.has(sibling) || this.#hovered.has(dropdown))
      .forEach(sibling => this.#closeBranch(sibling));
  }

  #attachDropdown(dropdown: GroupDropdown) {
    dropdown[popoverInterest]?.detach();
    const originalType = dropdown.popoverType;
    const semantics = trackInvokerSemantics(dropdown);
    const binding: GroupMember = {
      updateSemantics: semantics.update,
      link: (source: DropdownInterestSource) => {
        if (this.#getUncommittedPreview(dropdown)?.source === source && (source.disabled || source.readOnly)) {
          this.#unlinkInvoker(dropdown, source);
        }
        semantics.link(source);
      },
      unlink: (source: DropdownInterestSource) => {
        semantics.unlink(source);
        this.#unlinkInvoker(dropdown, source);
      },
      enter: source => this.#enterPreview(dropdown, source),
      leave: source => this.#cancelPendingHover(dropdown, source),
      handleAction: (action, source) => {
        if (action === 'hide') {
          this.#cancelPendingHover(dropdown);
          return false;
        }
        return this.#activatePreview(dropdown, source, action);
      },
      detach: () => {
        this.#cancelPendingHover(dropdown);
        this.#forgetPreview(dropdown);
        semantics.clear();
        this.#members.delete(dropdown);
        dropdown[popoverInterest] = undefined;
        dropdown.popoverType = originalType;
      }
    };
    dropdown[popoverInterest] = binding;
    this.#members.set(dropdown, binding);
    dropdown.popoverType = 'manual';
  }

  #getPreviewSource(dropdown: Dropdown) {
    return this.#hovered.get(dropdown)?.source;
  }

  #getUncommittedPreview(dropdown: Dropdown) {
    const preview = this.#hovered.get(dropdown);
    return preview?.committed === false ? preview : undefined;
  }

  #enterPreview(dropdown: Dropdown, source: DropdownInterestSource) {
    const entry = this.#hovered.get(dropdown);
    if (entry?.source === source) {
      entry.exit = undefined;
      this.#scheduleClose();
    }
    if (dropdown.matches(':popover-open') || !this.#isValidPreview(dropdown, source)) return;

    this.#pending = { dropdown, source, enteredAt: performance.now() };
    this.#scheduleOpen(openDelay);
    this.#syncHoverListeners();
  }

  #unlinkInvoker(dropdown: Dropdown, source: DropdownInterestSource) {
    this.#cancelPendingHover(dropdown, source);
    if (this.#getUncommittedPreview(dropdown)?.source === source) dropdown.hidePopover();
  }

  #cancelPendingHover(dropdown?: Dropdown, source?: DropdownInterestSource) {
    const pending = this.#pending;
    if (!pending || (dropdown && dropdown !== pending.dropdown) || (source && source !== pending.source)) return;
    this.#pending = undefined;
    clearTimeout(this.#openTimer);
    this.#openTimer = undefined;
    this.#syncHoverListeners();
  }

  #cancelPreviewOpening() {
    this.#cancelPendingHover();
    const opening = this.#openingPreview;
    if (opening) {
      opening.canceled = true;
      opening.event?.preventDefault();
    }
  }

  #scheduleOpen(delay: number) {
    clearTimeout(this.#openTimer);
    this.#openTimer = setTimeout(this.#openWhenReady, delay);
  }

  #retryPendingHover() {
    if (this.#pending && !this.#openTimer) this.#scheduleOpen(0);
  }

  #openWhenReady = () => {
    this.#openTimer = undefined;
    const pending = this.#pending;
    if (!pending) return;
    if (!this.#isValidPreview(pending.dropdown, pending.source)) {
      this.#cancelPendingHover();
      return;
    }

    const { dropdown, source, enteredAt } = pending;
    const ready = this.#prepareHover(dropdown, source, enteredAt + exitDelay);
    if (this.#pending !== pending) return;
    if (ready === true) {
      this.#openPreview(pending);
    } else if (typeof ready === 'number') {
      this.#scheduleOpen(ready);
    } else if (ready === false) {
      this.#cancelPendingHover();
    }
  };

  #isValidPreview(dropdown: Dropdown, source: DropdownInterestSource) {
    // The binding can outlive slot ownership until slotchange runs.
    return (
      this.#members.has(dropdown) &&
      dropdown.isConnected &&
      dropdown.hasAttribute('popover') &&
      this.dropdowns.includes(dropdown) &&
      source.interestForElement === dropdown &&
      this.#isAvailableSource(dropdown, source)
    );
  }

  #isAvailableSource(dropdown: Dropdown, source: DropdownInterestSource) {
    return (
      source.isConnected &&
      source.ownerDocument === dropdown.ownerDocument &&
      !source.disabled &&
      !source.readOnly &&
      !this.#hasClosedContainer(source)
    );
  }

  #hasClosedContainer(source: HTMLElement) {
    for (let element: Element | undefined = source; element;) {
      if (element.closest('nve-dropdown:not(:popover-open)')) return true;
      const root = element.getRootNode();
      element = root instanceof ShadowRoot ? root.host : undefined;
    }
    return false;
  }

  #acceptPreview(pending: PendingHover) {
    const { dropdown, source } = pending;
    const accepted = !dropdown.matches(':popover-open') && this.#dispatchInterest(dropdown, 'interest', source);
    if (this.#pending !== pending) return false;
    this.#pending = undefined;

    if (!accepted || dropdown.matches(':popover-open') || !this.#isValidPreview(dropdown, source)) return false;
    const parent = this.#parentForSource(source);
    if (!this.#isAvailableParent(parent, dropdown)) return false;
    const siblings = this.#siblings(dropdown, parent);
    return this.#hasBlockingSibling(siblings) ? false : siblings;
  }

  #openPreview(pending: PendingHover) {
    const siblings = this.#acceptPreview(pending);
    if (!siblings) {
      this.#syncHoverListeners();
      return;
    }

    const { dropdown, source } = pending;
    if (!this.#showPreview(dropdown, source)) return;
    if (siblings.some(sibling => this.#hasFocusInBranch(sibling))) {
      dropdown.hidePopover();
      return;
    }

    const groups = dismissibleGroups.get(dropdown.ownerDocument);
    if (groups?.delete(this)) groups.add(this);
    siblings.forEach(sibling => this.#closeBranch(sibling));
  }

  #showPreview(dropdown: Dropdown, source: DropdownInterestSource) {
    const wasInert = dropdown.inert;
    this.#openingTriggers.delete(dropdown);
    this.#hovered.set(dropdown, { source, committed: false });
    dropdown.inert = false;
    this.#syncHoverListeners();
    let opened = false;
    try {
      opened = this.#showCancelablePreview(dropdown, source);
      return opened;
    } finally {
      if (!opened) {
        dropdown.inert = wasInert;
        this.#forgetPreview(dropdown);
      }
    }
  }

  #showCancelablePreview(dropdown: Dropdown, source: DropdownInterestSource) {
    const opening = { dropdown, canceled: false };
    this.#openingPreview = opening;
    try {
      dropdown.showPopover({ source: dropdown.anchor ? getHostAnchor(dropdown) : source });
      if (opening.canceled && dropdown.matches(':popover-open')) dropdown.hidePopover();
      return !opening.canceled && dropdown.matches(':popover-open');
    } finally {
      this.#openingPreview = undefined;
    }
  }

  #forgetPreview(dropdown: Dropdown) {
    if (!this.#hovered.delete(dropdown)) return;
    this.#scheduleClose();
    this.#syncHoverListeners();
  }

  #syncHoverListeners() {
    const hasHover = Array.from(this.#hovered.values()).some(entry => !entry.committed);
    if (this.#pending || hasHover) {
      this.#listenForHover();
    } else {
      this.#listeners?.abort();
      this.#listeners = undefined;
    }
    this.#registerDismissal(hasHover);
  }

  #listenForHover() {
    const ownerDocument = this.#listenerDocument;
    if (this.#listeners || !ownerDocument) return;
    this.#listeners = new AbortController();
    const options = { capture: true, signal: this.#listeners.signal };
    ownerDocument.addEventListener('pointerover', this.#onPointerOver, options);
    ownerDocument.addEventListener('pointerout', this.#onPointerOut, options);
    ownerDocument.addEventListener('focusin', this.#onFocusChange, options);
    ownerDocument.addEventListener('focusout', this.#onFocusChange, options);
  }

  #registerDismissal(active: boolean) {
    const ownerDocument = this.#listenerDocument;
    if (!ownerDocument) return;
    const groups = dismissibleGroups.get(ownerDocument) ?? new Set<DropdownGroup>();
    if (active && !groups.has(this)) {
      if (!groups.size) ownerDocument.addEventListener('keydown', dismissOnEscape);
      groups.add(this);
      dismissibleGroups.set(ownerDocument, groups);
    } else if (!active && groups.delete(this) && !groups.size) {
      ownerDocument.removeEventListener('keydown', dismissOnEscape);
      dismissibleGroups.delete(ownerDocument);
    }
  }

  #onPointerOver = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') this.#updatePointer(event.composedPath());
  };

  #onPointerOut = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') this.#updatePointer(event.relatedTarget ? [event.relatedTarget] : []);
  };

  #updatePointer(path: EventTarget[]) {
    const branch = this.#branchAt(path);
    const now = performance.now();
    this.#hovered.forEach((entry, dropdown) => {
      if (!entry.committed) {
        const inside = branch?.has(dropdown) || path.includes(entry.source);
        entry.exit = inside ? undefined : (entry.exit ?? { leftAt: now });
      }
    });
    this.#scheduleClose();
  }

  #onFocusChange = () => {
    queueMicrotask(() => {
      this.#scheduleClose();
      this.#retryPendingHover();
    });
  };

  #scheduleClose() {
    clearTimeout(this.#closeTimer);
    let nextExit = Infinity;
    this.#hovered.forEach((entry, dropdown) => {
      const exit = this.#pendingExit(entry, dropdown);
      if (exit) nextExit = Math.min(nextExit, exit.leftAt + exitDelay);
    });
    if (nextExit !== Infinity)
      this.#closeTimer = setTimeout(this.#closeExpired, Math.max(0, nextExit - performance.now()));
  }

  #pendingExit(entry: HoveredDropdown, dropdown: Dropdown) {
    const { exit } = entry;
    if (entry.committed || !exit || exit.accepted === false) return;
    if (!dropdown.matches(':popover-open') || this.#hasFocusInBranch(dropdown)) return;
    return exit;
  }

  #closeExpired = () => {
    const now = performance.now();
    this.#hovered.forEach((entry, dropdown) => {
      const exit = this.#pendingExit(entry, dropdown);
      if (!exit || exit.leftAt + exitDelay > now) return;
      exit.accepted ??= this.#dispatchInterest(dropdown, 'loseinterest', entry.source);
      if (exit.accepted && this.#hovered.get(dropdown) === entry && this.#pendingExit(entry, dropdown) === exit) {
        this.#closeBranch(dropdown);
      }
    });
    this.#scheduleClose();
  };

  #dispatchInterest(dropdown: Dropdown, type: 'interest' | 'loseinterest', source: DropdownInterestSource) {
    return dropdown.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { source }));
  }

  #commitBranch(dropdown: Dropdown) {
    for (const item of this.#ancestors(dropdown).add(dropdown)) {
      const entry = this.#hovered.get(item);
      if (entry) entry.committed = true;
    }
    this.#scheduleClose();
    this.#syncHoverListeners();
  }
}
