// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { popoverInterest, type PopoverInterestTarget } from '@nvidia-elements/forms/internal';
import {
  clickOutsideElementBounds,
  appendRootNodeStyle,
  getFlattenedFocusableItems,
  getActiveElement,
  audit
} from '@nvidia-elements/core/internal';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type { Dropdown } from '@nvidia-elements/core/dropdown';
import {
  getHostAnchor,
  handledNoncancelablePopoverCommands
} from '../internal/controllers/type-native-popover.utils.js';
import globalStyles from './dropdown-group.global.css?inline';

const openDelay = 150;
const exitDelay = 300;

type GroupDropdown = Dropdown & {
  [popoverInterest]?: NonNullable<PopoverInterestTarget[typeof popoverInterest]> & { detach(): void };
};

interface GroupMember {
  detach(): void;
  updateSemantics(): void;
}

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
  didOpen: boolean;
  leftAt?: number;
}

function trackInvokerSemantics(dropdown: Dropdown) {
  const links = new Map<ElementInternals, { expanded: string | null; hasPopup: string | null }>();

  function update() {
    if (!links.size) return;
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
    const semantics = links.get(internals);
    if (!semantics) return;
    internals.ariaHasPopup = semantics.hasPopup;
    internals.ariaExpanded = semantics.expanded;
    links.delete(internals);
  }

  return {
    update,
    link({ _internals }: DropdownInterestSource) {
      if (!_internals || links.has(_internals)) return;
      links.set(_internals, { expanded: _internals.ariaExpanded, hasPopup: _internals.ariaHasPopup });
      update();
    },
    unlink({ _internals }: DropdownInterestSource) {
      if (_internals) restore(_internals);
    },
    clear() {
      links.forEach((_, internals) => restore(internals));
    }
  };
}

const dismissibleGroups = new WeakMap<Document, Set<DropdownGroup>>();

function dismissOnEscape(event: KeyboardEvent) {
  if (event.defaultPrevented || event.code !== 'Escape' || !(event.currentTarget instanceof Document)) return;
  const group = Array.from(dismissibleGroups.get(event.currentTarget) ?? []).at(-1);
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
  #pending?: PendingHover;
  #openTimer?: ReturnType<typeof setTimeout>;
  #closeTimer?: ReturnType<typeof setTimeout>;
  #hovered = new Map<Dropdown, HoveredDropdown>();
  #listeners?: AbortController;

  #getOpener(dropdown: Dropdown) {
    return this.#getPreviewSource(dropdown) ?? this.#openingTriggers.get(dropdown);
  }

  #focusDropdown(dropdown: Dropdown) {
    getFlattenedFocusableItems(dropdown)[0]?.focus();
  }

  connectedCallback() {
    super.connectedCallback();
    appendRootNodeStyle(this, globalStyles);
    this.#syncDropdowns();
    this.ownerDocument?.addEventListener('pointerup', this.#pointerup);
    this.addEventListener('keydown', this.#keydown);
    this.addEventListener('command', this.#onCommand, true);
    this.addEventListener('beforetoggle', this.#onBeforeToggle, true);
    this.addEventListener('toggle', this.#onToggle, true);
    this.addEventListener('open', this.#onOpen as EventListener);
    this.addEventListener('close', this.#onClose as EventListener);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#members.forEach(member => member.detach());
    this.#rootDropdown = undefined;
    this.#openingTriggers = new WeakMap();
    this.ownerDocument?.removeEventListener('pointerup', this.#pointerup);
    this.removeEventListener('keydown', this.#keydown);
    this.removeEventListener('command', this.#onCommand, true);
    this.removeEventListener('beforetoggle', this.#onBeforeToggle, true);
    this.removeEventListener('toggle', this.#onToggle, true);
    this.removeEventListener('open', this.#onOpen as EventListener);
    this.removeEventListener('close', this.#onClose as EventListener);
  }

  #syncDropdowns() {
    const members = new Set(this.dropdowns);
    if (this.#rootDropdown && !members.has(this.#rootDropdown)) {
      this.#openingTriggers.delete(this.#rootDropdown);
      this.#rootDropdown = undefined;
    }
    this.#members.forEach((member, dropdown) => {
      if (!members.has(dropdown)) member.detach();
    });
    for (const dropdown of members) {
      if (!this.#members.has(dropdown)) this.#attachDropdown(dropdown);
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
    const isNavigationKey = event.code === 'Escape' || event.code === 'ArrowLeft' || event.code === 'ArrowRight';
    if (event.defaultPrevented || !isNavigationKey) return;
    const path = event.composedPath();
    const boundary = this.#findDropdownBoundary(path);
    const dropdown = this.#findOwnedDropdown(boundary);
    if (!dropdown && boundary !== this) return;

    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (dropdown) this.#navigate(event, path, dropdown);
  }

  #findDropdownBoundary(path: EventTarget[]) {
    return path.find(
      node =>
        node instanceof HTMLElement && (node.localName === 'nve-dropdown' || node.localName === 'nve-dropdown-group')
    );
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

  #openSubmenu(trigger: HTMLElement, event: KeyboardEvent) {
    if (trigger.matches('[disabled], [readonly]')) return;
    const submenu = this.#getSubmenu(trigger);
    if (!submenu) return;
    event.preventDefault();
    event.stopPropagation();
    if (!this.#activatePreview(submenu, trigger)) {
      submenu.showPopover({ source: trigger });
    }
  }

  #getSubmenu(trigger: HTMLElement) {
    const popoverInvoker = trigger as HTMLElement & {
      popoverTargetElement?: HTMLElement | null;
      popoverTargetAction?: string;
    };
    const commandInvoker = trigger as HTMLElement & { commandForElement?: HTMLElement | null; command?: string };
    if (popoverInvoker.popoverTargetElement && popoverInvoker.popoverTargetAction !== 'hide') {
      return this.#findOwnedDropdown(popoverInvoker.popoverTargetElement);
    }
    if (commandInvoker.command === 'show-popover' || commandInvoker.command === 'toggle-popover') {
      return this.#findOwnedDropdown(commandInvoker.commandForElement);
    }
    return undefined;
  }

  #findOwnedDropdown(target: unknown): Dropdown | undefined {
    return this.dropdowns.find(dropdown => dropdown === target);
  }

  #onCommand(event: Event) {
    if (!(event instanceof CommandEvent) || event.defaultPrevented) return;
    if (handledNoncancelablePopoverCommands.get(event) === this) handledNoncancelablePopoverCommands.delete(event);

    const dropdown = this.#findOwnedDropdown(event.composedPath()[0]);
    if (!dropdown || !this.#members.has(dropdown)) return;

    const { command, source } = event;
    if (command === 'hide-popover') {
      this.#cancelPendingHover(dropdown);
    } else if (
      (command === 'show-popover' || command === 'toggle-popover') &&
      this.#activatePreview(dropdown, source)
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

  #onOpen(event: CustomEvent<{ trigger?: HTMLElement }>) {
    const dropdown = this.#findOwnedDropdown(event.composedPath()[0]);
    if (dropdown) {
      if (!this.#rootDropdown?.matches(':popover-open')) {
        this.#rootDropdown = dropdown;
      }
      const trigger = this.#recordOpeningTrigger(dropdown, event.detail?.trigger);
      if (!this.#isHovered(dropdown)) {
        if (trigger) this.#prepareActivation(dropdown, trigger);
        this.#commitBranch(this.#ancestors(dropdown).add(dropdown));
        this.#focusDropdown(dropdown);
      }
    }
  }

  #recordOpeningTrigger(dropdown: Dropdown, source?: HTMLElement) {
    this.#openingTriggers.delete(dropdown);
    const trigger = this.#getPreviewSource(dropdown) ?? source;
    if (trigger instanceof HTMLElement) this.#openingTriggers.set(dropdown, trigger);
    return trigger;
  }

  #onBeforeToggle(event: ToggleEvent) {
    const dropdown = this.#findOwnedDropdown(event.composedPath()[0]);
    if (!dropdown) return;
    this.#cancelPendingHover(dropdown);
    if (event.newState === 'closed' && !dropdown.matches(':focus-within')) {
      this.#openingTriggers.delete(dropdown);
    }
  }

  #onToggle(event: ToggleEvent) {
    const dropdown = this.#findOwnedDropdown(event.composedPath()[0]);
    if (!dropdown) return;
    this.#members.get(dropdown)?.updateSemantics();
    const entry = this.#hovered.get(dropdown);
    if (!entry) return;
    if (event.newState === 'open') entry.didOpen = true;
    else this.#forgetPreview(dropdown);
  }

  #onClose(event: CustomEvent) {
    const dropdown = this.#findOwnedDropdown(event.composedPath()[0]);
    if (dropdown) {
      const trigger = this.#openingTriggers.get(dropdown);
      const branch = this.#branch(dropdown);
      if (branch.some(item => this.#hovered.has(item))) this.#hideBranch(branch);
      this.#retryPendingHover();
      if (dropdown === this.#rootDropdown) {
        this.#rootDropdown = undefined;
      }
      this.#openingTriggers.delete(dropdown);
      this.#restoreFocus(trigger, [dropdown]);
    }
  }

  /** Closes every descendant dropdown in the group. */
  close() {
    const root = this.#rootDropdown;
    const trigger = root ? this.#getOpener(root) : undefined;
    const restoreFromRoot = root && (!this.#isHovered(root) || this.#hasFocusInBranch(root));
    this.#rootDropdown = undefined;
    const dropdowns = Array.from(this.querySelectorAll('nve-dropdown'));
    this.#sortDeepestFirst(dropdowns);
    this.#cancelPendingHover();
    this.querySelectorAll('nve-dropdown-group').forEach(group => {
      if (group instanceof DropdownGroup) group.#cancelPendingHover();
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
    return dropdowns.sort((first, second) => this.#ancestors(second).size - this.#ancestors(first).size);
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

  #prepareHover(dropdown: Dropdown, source: HTMLElement, switchAt: number): boolean | number | 'blocked' {
    const parent = this.#parentForSource(source);
    if (parent === false || !this.dropdowns.includes(dropdown)) return false;
    if (parent && !this.#isAvailableParent(parent, dropdown)) return false;
    const siblings = this.#siblings(dropdown, parent);
    if (!siblings.length) return true;
    if (siblings.some(item => this.#isHovered(item) || this.#hasFocusInBranch(item))) return 'blocked';
    const remaining = switchAt - performance.now();
    if (remaining > 0) return remaining;
    siblings.forEach(sibling => this.#closeBranch(sibling));
    return true;
  }

  #isAvailableParent(parent: Dropdown, dropdown: Dropdown) {
    return parent.matches(':popover-open') && parent !== dropdown && !this.#ancestors(parent).has(dropdown);
  }

  #activatePreview(dropdown: Dropdown, source: Element | null) {
    if (!(source instanceof HTMLElement)) return false;
    this.#prepareActivation(dropdown, source);

    const entry = this.#hovered.get(dropdown);
    if (!entry || entry.committed || entry.source !== source || !dropdown.matches(':popover-open')) return false;
    if (!this.#isValidPreview(dropdown, entry.source)) return false;

    this.#commitBranch(this.#ancestors(dropdown).add(dropdown));
    if (entry.didOpen) this.#focusDropdown(dropdown);
    return true;
  }

  #prepareActivation(dropdown: Dropdown, source: HTMLElement) {
    const parent = this.#parentForSource(source);
    if (parent === false || (parent && !this.#isAvailableParent(parent, dropdown))) return;
    this.#siblings(dropdown, parent)
      .filter(sibling => this.#hovered.has(sibling) || source === this.#getPreviewSource(dropdown))
      .forEach(sibling => this.#closeBranch(sibling));
  }

  #attachDropdown(dropdown: GroupDropdown) {
    dropdown[popoverInterest]?.detach();
    const originalType = dropdown.popoverType;
    const semantics = trackInvokerSemantics(dropdown);
    const binding: NonNullable<GroupDropdown[typeof popoverInterest]> = {
      link: (source: DropdownInterestSource) => {
        if (
          this.#isHovered(dropdown) &&
          this.#getPreviewSource(dropdown) === source &&
          (source.disabled || source.readOnly)
        ) {
          this.#unlinkInvoker(dropdown, source);
        }
        semantics.link(source);
      },
      unlink: (source: DropdownInterestSource) => {
        semantics.unlink(source);
        this.#unlinkInvoker(dropdown, source);
      },
      enter: source => this.#enterPreview(dropdown, source),
      leave: source => this.#leavePreview(dropdown, source),
      handleAction: (action, source) => {
        if (action === 'hide') {
          this.#cancelPendingHover(dropdown);
          return false;
        }
        return this.#activatePreview(dropdown, source);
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
    this.#members.set(dropdown, { detach: binding.detach, updateSemantics: semantics.update });
    dropdown.popoverType = 'manual';
  }

  #getPreviewSource(dropdown: Dropdown) {
    return this.#hovered.get(dropdown)?.source;
  }

  #isHovered(dropdown: Dropdown) {
    return this.#hovered.get(dropdown)?.committed === false;
  }

  #enterPreview(dropdown: Dropdown, source: DropdownInterestSource) {
    const entry = this.#hovered.get(dropdown);
    if (entry?.source === source) {
      entry.leftAt = undefined;
      this.#scheduleClose();
    }
    if (dropdown.matches(':popover-open') || !this.#isValidPreview(dropdown, source)) return;

    this.#pending = { dropdown, source, enteredAt: performance.now() };
    this.#scheduleOpen(openDelay);
    this.#syncHoverListeners();
  }

  #leavePreview(dropdown: Dropdown, source: DropdownInterestSource) {
    if (this.#pending?.source === source) this.#cancelPendingHover(dropdown);
  }

  #unlinkInvoker(dropdown: Dropdown, source: DropdownInterestSource) {
    this.#leavePreview(dropdown, source);
    if (this.#getPreviewSource(dropdown) === source && this.#isHovered(dropdown)) dropdown.hidePopover();
  }

  #cancelPendingHover(dropdown?: Dropdown) {
    if (!this.#pending || (dropdown && dropdown !== this.#pending.dropdown)) return;
    this.#pending = undefined;
    clearTimeout(this.#openTimer);
    this.#openTimer = undefined;
    this.#syncHoverListeners();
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
      this.#pending = undefined;
      this.#openPreview(dropdown, source);
    } else if (typeof ready === 'number') {
      this.#scheduleOpen(ready);
    } else if (ready === false) {
      this.#cancelPendingHover();
    }
  };

  #isValidPreview(dropdown: Dropdown, source: DropdownInterestSource) {
    return (
      this.#members.has(dropdown) &&
      dropdown.isConnected &&
      source.isConnected &&
      source.ownerDocument === dropdown.ownerDocument &&
      source.interestForElement === dropdown &&
      !source.disabled &&
      !source.readOnly
    );
  }

  #openPreview(dropdown: Dropdown, source: DropdownInterestSource) {
    if (
      dropdown.matches(':popover-open') ||
      !this.#dispatchInterest(dropdown, 'interest', source) ||
      dropdown.matches(':popover-open') ||
      !this.#isValidPreview(dropdown, source)
    ) {
      this.#syncHoverListeners();
      return;
    }

    this.#hovered.set(dropdown, { source, committed: false, didOpen: false });
    dropdown.inert = false;
    this.#syncHoverListeners();
    dropdown.showPopover({ source: dropdown.anchor ? getHostAnchor(dropdown) : source });
    if (dropdown.matches(':popover-open')) {
      const groups = dismissibleGroups.get(dropdown.ownerDocument);
      if (groups?.delete(this)) groups.add(this);
    } else {
      dropdown.inert = true;
      this.#forgetPreview(dropdown);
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
    if (this.#listeners) return;
    this.#listeners = new AbortController();
    const { ownerDocument } = this;
    const options = { capture: true, signal: this.#listeners.signal };
    ownerDocument.addEventListener('pointerover', this.#onPointerOver, options);
    ownerDocument.addEventListener('pointerout', this.#onPointerOut, options);
    ownerDocument.addEventListener('focusin', this.#onFocusChange, options);
    ownerDocument.addEventListener('focusout', this.#onFocusChange, options);
  }

  #registerDismissal(active: boolean) {
    const { ownerDocument } = this;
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
        entry.leftAt = inside ? undefined : (entry.leftAt ?? now);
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
      if (
        !entry.committed &&
        entry.leftAt !== undefined &&
        dropdown.matches(':popover-open') &&
        !this.#hasFocusInBranch(dropdown)
      ) {
        nextExit = Math.min(nextExit, entry.leftAt + exitDelay);
      }
    });
    if (nextExit !== Infinity)
      this.#closeTimer = setTimeout(this.#closeExpired, Math.max(0, nextExit - performance.now()));
  }

  #closeExpired = () => {
    const now = performance.now();
    this.#hovered.forEach((entry, dropdown) => {
      if (entry.committed || entry.leftAt === undefined || entry.leftAt + exitDelay > now) return;
      if (!dropdown.matches(':popover-open') || this.#hasFocusInBranch(dropdown)) return;
      entry.leftAt = undefined;
      if (!this.#dispatchInterest(dropdown, 'loseinterest', entry.source)) return;
      this.#closeBranch(dropdown);
    });
    this.#scheduleClose();
  };

  #dispatchInterest(dropdown: Dropdown, type: 'interest' | 'loseinterest', source: DropdownInterestSource) {
    return dropdown.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { source }));
  }

  #commitBranch(branch: Iterable<Dropdown>) {
    for (const dropdown of branch) {
      const entry = this.#hovered.get(dropdown);
      if (entry) entry.committed = true;
    }
    this.#scheduleClose();
    this.#syncHoverListeners();
  }
}
