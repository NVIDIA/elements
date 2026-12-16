// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PropertyValues } from 'lit';
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';

import { Icon } from '@nvidia-elements/core/icon';
import { ButtonFormControlMixin } from '@nvidia-elements/forms/mixins';
import { attachInternals } from '@nvidia-elements/foundations/internal/a11y';
import { scopedRegistry } from '@nvidia-elements/foundations/internal/decorators';
import { I18nController, type I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';

import { MediaStateController } from '../internal/controllers/media-state.controller.js';
import { mediaCommands } from '../internal/media-command.js';
import type { MediaState } from '../internal/media-state.js';
import mediaButtonStyles from '../internal/media-button.css?inline';
import styles from './pip-button.css?inline';

const i18nDefaults = {
  enterPip: 'enter picture in picture',
  exitPip: 'exit picture in picture'
} satisfies I18nDefaults;

/**
 * @element nve-media-pip-button
 * @description Requests picture-in-picture changes for the controlled video. Use it to let users view video in a separate floating window where the browser supports it.
 * @documentation https://nvidia.github.io/elements/docs/media/pip-button/
 * @since 1.2.0
 * @entrypoint \@nvidia-elements/media/pip-button
 * @slot - Optional custom icon content.
 * @cssprop --background
 * @cssprop --color
 * @cssprop --border
 * @cssprop --border-radius
 * @cssprop --height
 * @cssprop --width
 * @cssprop --padding
 * @cssprop --font-weight - Font weight of the button label.
 * @cssprop --font-size - Font size of the button label.
 * @cssprop --text-decoration - Text decoration of the button label.
 * @cssprop --text-align - Alignment of the button label text.
 * @cssprop --cursor - Cursor over the button.
 * @cssprop --gap - Spacing between the button contents.
 * @cssprop --min-width - Lower width limit for the button.
 * @cssprop --text-transform - Capitalization of the button label.
 * @cssprop --line-height - Line height of the button label.
 * @csspart icon - The fallback icon element.
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/button/
 * @stable false
 */
@scopedRegistry()
export class MediaPipButton extends ButtonFormControlMixin(LitElement) {
  static styles = useStyles([mediaButtonStyles, styles]);

  static elementDefinitions = {
    [Icon.metadata.tag]: Icon
  };

  static readonly metadata = {
    tag: 'nve-media-pip-button',
    version: '0.0.0'
  };

  override command: string = mediaCommands.togglePip;

  @property({ type: Boolean, reflect: true, noAccessor: true }) declare pressed: boolean;

  #pipAvailable = false;

  override get disabled(): boolean {
    return super.disabled || (!this.#pipAvailable && !this.pressed);
  }

  override set disabled(value: boolean) {
    super.disabled = value;
  }

  #i18nController: I18nController<this> = new I18nController<this>(this, i18nDefaults);

  /** Enables updating internal string values for internationalization. */
  @property({ type: Object }) i18n = this.#i18nController.i18n;

  #mediaStateController = new MediaStateController(this, mediaState => this.#syncMediaState(mediaState));

  constructor() {
    super();
    this.type = 'button';
    this.pressed = false;
  }

  render() {
    return html`
      <div internal-host interaction-state focus-within aria-hidden="true">
        <slot>
          <nve-icon name="picture-in-picture" aria-hidden="true" part="icon"></nve-icon>
        </slot>
      </div>
    `;
  }

  get #defaultAriaLabel() {
    return (this.pressed ? this.i18n.exitPip : this.i18n.enterPip) ?? null;
  }

  override updated(changedProperties: PropertyValues<this>) {
    super.updated(changedProperties);
    this.#syncDefaultAriaLabel();
  }

  #syncDefaultAriaLabel() {
    attachInternals(this);
    this._internals.ariaLabel = this.#defaultAriaLabel;
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.#syncMediaState(null);
  }

  #syncMediaState = (state: MediaState | null) => {
    this.#pipAvailable = state?.pipAvailable ?? false;
    this.pressed = state?.pip ?? false; // eslint-disable-line local/stateless-property -- PiP button mirrors the target controller state.
    this.requestUpdate();
  };
}
