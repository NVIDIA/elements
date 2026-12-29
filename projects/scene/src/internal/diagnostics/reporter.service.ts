// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneErrorCode, SceneErrorDetail } from './errors.js';

class DiagnosticReporterService {
  readonly #active = new WeakMap<Element, Set<string>>();

  update(
    element: Element,
    code: SceneErrorCode,
    options: {
      active: boolean;
      message: string;
      severity?: SceneErrorDetail['severity'];
      /** Distinguishes simultaneous episodes that intentionally share one public diagnostic code. */
      episodeKey?: string;
    }
  ): void {
    const { active, episodeKey, message, severity = 'error' } = options;
    const key = episodeKey ?? code;
    const activeEpisodes = this.#active.get(element);
    if (!active) {
      if (!activeEpisodes) return;
      activeEpisodes.delete(key);
      if (activeEpisodes.size === 0) this.#active.delete(element);
      return;
    }
    const episodes = activeEpisodes ?? new Set<string>();
    if (episodes.has(key)) return;
    this.#active.set(element, episodes.add(key));
    const log = severity === 'error' ? console.error : console.warn;
    log(`[${code}] ${message}`, element);
    element.dispatchEvent(
      new CustomEvent<SceneErrorDetail>('nve-scene-error', {
        bubbles: true,
        composed: true,
        cancelable: false,
        detail: { code, element, message, severity }
      })
    );
  }
}

export const diagnosticReporterService = new DiagnosticReporterService();
