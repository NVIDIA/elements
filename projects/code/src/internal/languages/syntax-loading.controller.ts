// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveController, ReactiveControllerHost } from 'lit';

import { getParser, loadParser, subscribeLanguages } from './registry.js';

interface SyntaxLoadingControllerOptions {
  /** Invalidates derived highlighting when the selected syntax changes outside a host property update. */
  readonly onSyntaxChange: () => void;
}

/** Loads the host's selected syntax and reports availability. */
export class SyntaxLoadingController implements ReactiveController {
  #stop?: () => void;
  #language?: string;
  #parser?: ReturnType<typeof getParser>;

  constructor(
    private readonly host: ReactiveControllerHost & HTMLElement & { language: string },
    private readonly options: SyntaxLoadingControllerOptions
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    this.#stop = subscribeLanguages(names => {
      if (!names.includes(this.host.language?.toLowerCase() ?? '')) return;
      if (this.#language === this.host.language) {
        const parser = getParser(this.host.language);
        if (parser !== this.#parser) {
          this.#parser = parser;
          this.options.onSyntaxChange();
          this.host.requestUpdate();
        }
      }
      this.#load();
    });
    this.#selectLanguage();
  }

  hostDisconnected(): void {
    this.#stop?.();
    this.#stop = undefined;
    this.#language = undefined;
    this.#parser = undefined;
  }

  hostUpdate(): void {
    if (this.host.isConnected && this.#language !== this.host.language) this.#selectLanguage();
  }

  #selectLanguage(): void {
    this.#language = this.host.language;
    this.#parser = getParser(this.host.language);
    this.#load();
  }

  #load(): void {
    void loadParser(this.host.language).catch(() => {});
  }
}
