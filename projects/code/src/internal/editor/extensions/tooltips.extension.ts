// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { Extension } from '@codemirror/state';
import {
  EditorView,
  ViewPlugin,
  closeHoverTooltips,
  hasHoverTooltips,
  keymap,
  runScopeHandlers,
  showTooltip,
  tooltips,
  type ViewUpdate
} from '@codemirror/view';

const popupTheme = EditorView.theme({
  '.cm-tooltip[class]': {
    pointerEvents: 'auto',
    border: 'var(--nve-ref-border-width-sm) solid var(--nve-ref-border-color-muted)',
    borderRadius: 'var(--nve-ref-border-radius-md)',
    background: 'var(--nve-sys-layer-overlay-background)',
    color: 'var(--nve-sys-layer-overlay-color)',
    boxShadow: 'var(--nve-ref-shadow-400)',
    fontFamily: 'var(--nve-ref-font-family-inter)',
    fontSize: 'var(--nve-ref-font-size-100)'
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': {
    padding: 'var(--nve-ref-space-xs)',
    fontFamily: 'var(--font-family)'
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
    padding: 'var(--nve-ref-space-xs) var(--nve-ref-space-sm)',
    borderRadius: 'var(--nve-ref-border-radius-sm)',
    lineHeight: 'var(--nve-ref-font-line-height-snug)'
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected=true]': {
    background: 'var(--nve-sys-accent-secondary-background)',
    color: 'var(--nve-sys-contrast-emphasis-color)'
  },
  '.cm-tooltip.cm-completionInfo, .cm-lsp-documentation': {
    padding: 'var(--nve-ref-space-sm)',
    lineHeight: 'var(--nve-ref-font-line-height-moderate)'
  },
  '.cm-tooltip-section:not(:first-child)': {
    borderTop: 'var(--nve-ref-border-width-sm) solid var(--nve-ref-border-color-muted)'
  },
  '.cm-lsp-documentation pre, .cm-lsp-documentation code': {
    fontFamily: 'var(--font-family, var(--nve-ref-font-family-roboto-mono))'
  },
  '.cm-lsp-documentation a, .cm-completionInfo a': {
    color: 'var(--nve-sys-text-link-color)'
  },
  '.cm-lsp-documentation a:hover, .cm-lsp-documentation a:focus-visible, .cm-completionInfo a:hover, .cm-completionInfo a:focus-visible':
    {
      color: 'var(--nve-sys-text-link-hover-color)'
    }
});

/**
 * Presents native CodeMirror tooltips in a stable host-owned top-layer parent.
 * Rich editor popups use the interactive overlay palette shared with Toggletip.
 * The parent stays in the editor's shadow root and survives resource switches.
 * Retained editor states must never receive a parent owned by a discarded view.
 */
export function createTooltipExtension(parent: HTMLElement): Extension {
  return [
    tooltips({ parent }),
    popupTheme,
    ViewPlugin.define(view => new TooltipHost(view, parent)),
    keymap.of([
      {
        key: 'Escape',
        run: view => {
          if (!hasHoverTooltips(view.state)) return false;
          view.dispatch({ effects: closeHoverTooltips });
          return true;
        }
      }
    ])
  ];
}

class TooltipHost {
  constructor(
    private readonly view: EditorView,
    private readonly parent: HTMLElement
  ) {
    this.#sync(view);
    // eslint-disable-next-line local-typescript/require-listener-cleanup -- CodeMirror owns this plugin's constructor/destroy lifecycle; destroy removes the listener.
    parent.addEventListener('keydown', this.#keydown);
  }

  update(update: ViewUpdate): void {
    this.#sync(update.view);
  }

  destroy(): void {
    this.parent.removeEventListener('keydown', this.#keydown);
    if (this.parent.matches(':popover-open')) this.parent.hidePopover();
  }

  #keydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && runScopeHandlers(this.view, event, 'editor')) {
      event.preventDefault();
      this.view.focus();
    }
  };

  #sync(view: EditorView): void {
    const visible = view.state.facet(showTooltip).some(Boolean);
    const open = this.parent.matches(':popover-open');
    if (visible && !open && this.parent.isConnected) this.parent.showPopover();
    else if (!visible && open) this.parent.hidePopover();
  }
}
