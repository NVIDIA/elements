// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveElement, RenderOptions, TemplateResult } from 'lit';
import { render } from 'lit';

import { getEnv } from '@nvidia-elements/foundations/internal/state';

import { LogService } from '../services/log.service.js';
import type { LegacyDecoratorTarget } from '../types/index.js';
import { getSSRMismatchWarning } from '../utils/audit-logs.js';

type UnprotectedLitElement = ReactiveElement & {
  update: () => void;
  render: () => TemplateResult;
  renderOptions: RenderOptions;
  _internals?: ElementInternals;
};

/**
 * Catch and manage hydration related fallbacks for SSR
 */
export function typeSSR<T extends UnprotectedLitElement>(options: { log?: boolean } = { log: true }): ClassDecorator {
  return (target: LegacyDecoratorTarget) =>
    target.addInitializer!(
      (instance: T & { _internals: ElementInternals }) => new TypeSSRController(instance, options)
    );
}

export class TypeSSRController<T extends ReactiveElement> implements ReactiveController {
  // https://www.konnorrogers.com/posts/2024/running-lit-ssr-in-web-awesome#hydration-errors
  didSSR = Boolean(this.host.shadowRoot);

  constructor(
    private host: T & UnprotectedLitElement,
    private options: { log?: boolean }
  ) {
    this.host.addController(this);

    // https://github.com/lit/lit/issues/1434#issuecomment-1598332000
    if (this.didSSR) {
      const controllerOptions = this.options;
      const updateOriginal = host.update;
      Object.defineProperty(host, 'update', {
        value: function () {
          try {
            updateOriginal.call(host);
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
          } catch (_) {
            const renderRoot = host.renderRoot as HTMLElement;
            renderRoot.innerHTML = renderRoot.innerHTML.split('<!--lit-part ')[0]!;
            render(host.render(), renderRoot, host.renderOptions);

            if (getEnv() !== 'production' && controllerOptions.log) {
              LogService.warn(getSSRMismatchWarning(host.localName));
            }
          }
          return updateOriginal;
        }
      });
    }
  }

  #firstUpdate = true;
  hostUpdated() {
    // https://github.com/lit/lit/discussions/4697
    // https://github.com/w3c/csswg-drafts/issues/6867#issuecomment-1599444407
    if (this.didSSR && this.#firstUpdate) {
      this.#firstUpdate = false;
      this.host.shadowRoot?.querySelectorAll('slot').forEach(slotElement => {
        slotElement.dispatchEvent(new Event('slotchange', { bubbles: true, composed: false, cancelable: false }));
      });

      // if SSR reflect role attribute to host
      if (this.host._internals?.role) {
        this.host.setAttribute('role', this.host._internals.role);
      }
    }
  }
}
