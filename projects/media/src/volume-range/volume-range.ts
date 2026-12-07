// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PropertyValues } from 'lit';
import { html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators/property.js';
import { state } from 'lit/decorators/state.js';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import { I18nController, type I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';
import { TypeCommandController } from '@nvidia-elements/forms/internal';
import { SliderFormControlMixin } from '@nvidia-elements/forms/mixins';
import { MediaStateController } from '../internal/controllers/media-state.controller.js';
import { mediaCommands } from '../internal/media-command.js';
import type { MediaState } from '../internal/media-state.js';
import mediaRangeStyles from '../internal/media-range.css?inline';
import styles from './volume-range.css?inline';

const i18nDefaults = {
  volume: 'volume'
} satisfies I18nDefaults;

/**
 * @element nve-media-volume-range
 * @description Sets the controlled media's volume on its native scale from 0 to 1. Use the slider to submit the current volume as a numeric form value.
 * @documentation https://nvidia.github.io/elements/docs/media/volume-range/
 * @since 1.0.0
 * @entrypoint \@nvidia-elements/media/volume-range
 * @cssprop --background
 * @cssprop --track-background
 * @cssprop --track-height
 * @cssprop --track-border-radius
 * @cssprop --thumb-background
 * @cssprop --thumb-border
 * @cssprop --thumb-height
 * @cssprop --thumb-width
 * @cssprop --height - Block size of the range control.
 * @cssprop --width - Inline size of the range control.
 * @cssprop --cursor - Cursor over the range input.
 * @cssprop --track-progress - Fraction of the track filled, from 0 to 1. The component updates this value.
 * @aria https://www.w3.org/WAI/ARIA/apg/patterns/slider/
 * @stable false
 */
export class MediaVolumeRange extends SliderFormControlMixin(LitElement) {
  static styles = useStyles([mediaRangeStyles, styles]);

  static override readonly sliderDefaults = {
    max: 1,
    step: 0.01,
    value: 1
  };

  static readonly metadata = {
    tag: 'nve-media-volume-range',
    valueSchema: {
      type: 'number' as const
    },
    version: '0.0.0'
  };

  @property({ type: String, reflect: true }) command: string = mediaCommands.setVolume;

  @property({ type: String, attribute: 'commandfor', reflect: true }) commandfor: string | null = null;

  @property({ attribute: false }) commandForElement: HTMLElement | null = null;

  #i18nController: I18nController<this> = new I18nController<this>(this, i18nDefaults);

  /** Enables updating internal string values for internationalization. */
  @property({ type: Object }) i18n = this.#i18nController.i18n;

  protected readonly commandController = new TypeCommandController(this, { events: ['input'] });

  @state() protected mediaDisabled = false;

  #mediaStateController = new MediaStateController(this, mediaState => this.#handleMediaState(mediaState));

  override connectedCallback() {
    super.connectedCallback();
    this.tabIndex = -1;
  }

  render() {
    return html`
      <div internal-host>
        <input
          type="range"
          min=${this.min}
          max=${this.max}
          step=${this.step}
          .value=${`${this.value}`}
          ?disabled=${this.disabled || this.readOnly || this.mediaDisabled}
          aria-label=${this.ariaLabel ?? this.i18n.volume}
          aria-readonly=${this.readOnly ? 'true' : nothing}
          @input=${this.#onInput}
          @change=${this.#onChange}
        />
      </div>
    `;
  }

  override updated(changedProperties: PropertyValues<this>) {
    super.updated(changedProperties);
    this.#syncTrackProgress();
  }

  override updateSliderState() {
    super.updateSliderState();
    if (this.mediaDisabled) {
      this._internals.setFormValue(null);
    }
  }

  #onInput = (event: InputEvent) => {
    event.stopPropagation();
    if (this.mediaDisabled) {
      return;
    }

    this.valueAsNumber = (event.currentTarget as HTMLInputElement).valueAsNumber;
    this.dispatchInputEvent();
  };

  #onChange = (event: Event) => {
    event.stopPropagation();
    this.dispatchChangeEvent();
  };

  #syncTrackProgress() {
    const range = this.max - this.min;
    const progress = range > 0 ? (this.value - this.min) / range : 0;
    this.style.setProperty('--track-progress', `${Math.min(1, Math.max(0, progress))}`);
  }

  #handleMediaState = (mediaState: MediaState | null) => {
    if (!mediaState) {
      return;
    }

    this.mediaDisabled = !Number.isFinite(mediaState.volume);
    this.valueAsNumber = clamp(mediaState.volume, this.min, this.max);
    this.updateSliderState();
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
