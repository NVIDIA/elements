// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { Compartment, Prec, type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';

/** Connects CSS font sizing to native theme changes, including inside fixed-size views. */
export function createFontSizeExtension(): Extension {
  const theme = new Compartment();
  return [
    Prec.lowest(theme.of([])),
    ViewPlugin.define(view => {
      // A sibling resolves em/inherit against the same parent as the editor. Its size
      // remains responsive to CSS after the native theme adopts a resolved pixel size.
      const probe = view.dom.ownerDocument.createElement('span');
      probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText =
        'position:absolute;visibility:hidden;pointer-events:none;overflow:hidden;width:0;height:1em;font-size:var(--font-size, inherit)';
      view.dom.after(probe);
      let previous = probe.ownerDocument.defaultView?.getComputedStyle(probe).fontSize ?? '';
      const observer = new ResizeObserver(() => {
        if (!probe.isConnected) return;
        const size = probe.ownerDocument.defaultView?.getComputedStyle(probe).fontSize;
        if (!size || size === previous) return;
        previous = size;
        // A native theme change invalidates cached font metrics even when the
        // scroll container itself hasn't resized. This is a view-only transaction.
        view.dispatch({ effects: theme.reconfigure(EditorView.theme({ '&': { fontSize: size } })) });
      });
      observer.observe(probe);
      return {
        destroy() {
          observer.disconnect();
          probe.remove();
        }
      };
    })
  ];
}
