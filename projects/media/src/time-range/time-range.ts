// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { PropertyValues } from 'lit';
import { html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators/property.js';
import { state } from 'lit/decorators/state.js';
import { styleMap } from 'lit/directives/style-map.js';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import { I18nController, type I18nDefaults } from '@nvidia-elements/foundations/internal/i18n';
import { TypeCommandController } from '@nvidia-elements/forms/internal';
import { SliderFormControlMixin } from '@nvidia-elements/forms/mixins';
import { MediaStateController } from '../internal/controllers/media-state.controller.js';
import { mediaCommands } from '../internal/media-command.js';
import { isMediaTimeSpans, type MediaState, type MediaTimeSpan } from '../internal/media-state.js';
import mediaRangeStyles from '../internal/media-range.css?inline';
import styles from './time-range.css?inline';

const i18nDefaults = {
  currentTime: 'current time'
} satisfies I18nDefaults;

/**
 * @element nve-media-time-range
 * @description Lets users scrub media with a finite duration and displays buffered spans when available. It submits the current playback time in seconds as a numeric form value.
 * @documentation https://nvidia.github.io/elements/docs/media/time-range/
 * @since 1.0.0
 * @entrypoint \@nvidia-elements/media/time-range
 * @cssprop --background
 * @cssprop --buffer-background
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
export class MediaTimeRange extends SliderFormControlMixin(LitElement) {
  static styles = useStyles([mediaRangeStyles, styles]);

  static override readonly sliderDefaults = {
    max: 1,
    step: 0.1
  };

  static readonly metadata = {
    tag: 'nve-media-time-range',
    valueSchema: {
      type: 'number' as const
    },
    version: '0.0.0'
  };

  @property({ type: String, reflect: true }) command: string = mediaCommands.seek;

  @property({ type: String, attribute: 'commandfor', reflect: true }) commandfor: string | null = null;

  @property({ attribute: false }) commandForElement: HTMLElement | null = null;

  /** Ordered, disjoint buffered media time spans in seconds. Controller state overrides this value while connected. */
  // eslint-disable-next-line local/primitive-property -- Disjoint buffered time spans map directly to native TimeRanges.
  @property({ type: Array, attribute: 'buffered-ranges' })
  bufferedRanges: readonly MediaTimeSpan[] = [];

  #i18nController: I18nController<this> = new I18nController<this>(this, i18nDefaults);

  /** Enables updating internal string values for internationalization. */
  @property({ type: Object }) i18n = this.#i18nController.i18n;

  protected readonly commandController = new TypeCommandController(this, { events: ['input'] });

  @state() protected mediaDisabled = false;

  @state() protected mediaBufferedRanges: readonly MediaTimeSpan[] | null = null;

  #mediaStateController = new MediaStateController(this, mediaState => this.#handleMediaState(mediaState));

  override connectedCallback() {
    super.connectedCallback();
    this.tabIndex = -1;
  }

  render() {
    return html`
      <div internal-host>
        ${this.#renderBufferedRanges()}
        <input
          type="range"
          min=${this.min}
          max=${this.max}
          step=${getInputStep(this.min, this.max, this.step)}
          .value=${`${this.value}`}
          ?disabled=${this.disabled || this.readOnly || this.mediaDisabled}
          aria-label=${this.ariaLabel ?? this.i18n.currentTime}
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

  #renderBufferedRanges() {
    const bufferedRanges = this.mediaBufferedRanges ?? this.bufferedRanges;
    return isMediaTimeSpans(bufferedRanges) ? bufferedRanges.map(span => this.#renderBufferedRange(span)) : nothing;
  }

  #renderBufferedRange({ start, end }: MediaTimeSpan) {
    const range = this.max - this.min;
    if (!Number.isFinite(range) || range <= 0) {
      return nothing;
    }

    const rangeStart = clamp((start - this.min) / range, 0, 1);
    const rangeEnd = clamp((end - this.min) / range, 0, 1);
    if (rangeEnd <= rangeStart) {
      return nothing;
    }

    return html`
      <span
        class="buffered-range"
        aria-hidden="true"
        style=${styleMap({
          '--buffered-range-start': `${rangeStart}`,
          '--buffered-range-size': `${rangeEnd - rangeStart}`
        })}
      ></span>
    `;
  }

  #handleMediaState = (mediaState: MediaState | null) => {
    this.mediaBufferedRanges = mediaState?.buffered ?? null;
    if (!mediaState) {
      return;
    }

    const duration = mediaState.duration;
    this.mediaDisabled = !Number.isFinite(duration) || duration <= 0;
    this.min = 0;
    this.max = this.mediaDisabled ? 0 : duration;
    this.valueAsNumber = mediaState.ended ? this.max : clamp(mediaState.currentTime, this.min, this.max);
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function getInputStep(min: number, max: number, step: number) {
  const range = max - min;
  const intervals = Math.ceil(range / step);
  return range > 0 && Number.isFinite(intervals) && intervals > 0 ? (range / intervals) * (1 - Number.EPSILON) : step;
}
