// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { SceneErrorCode, SceneErrorDetail } from './errors.js';

const activeEpisodes = new WeakMap<Element, Set<string>>();
type Diagnostic = SceneErrorCode | { code: SceneErrorCode; episodeKey: string };

export const reportError = createReporter('error');
export const reportWarning = createReporter('warning');

/** A false or absent message ends the diagnostic episode. Empty strings remain active. */
function createReporter(severity: SceneErrorDetail['severity']) {
  return (element: Element, diagnostic: Diagnostic, message?: string | false): void => {
    const code = typeof diagnostic === 'string' ? diagnostic : diagnostic.code;
    const key = typeof diagnostic === 'string' ? diagnostic : diagnostic.episodeKey;
    const current = activeEpisodes.get(element);
    if (typeof message !== 'string') {
      if (!current) return;
      current.delete(key);
      if (current.size === 0) activeEpisodes.delete(element);
      return;
    }
    const episodes = current ?? new Set<string>();
    if (episodes.has(key)) return;
    activeEpisodes.set(element, episodes.add(key));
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
  };
}
