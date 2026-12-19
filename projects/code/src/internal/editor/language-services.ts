// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { CodeLanguageService, CodeRegistration } from './types.js';

/** Owns only field/view language-service attachment handles. */
export class EditorLanguageServices {
  readonly languageServices = new Map<object, CodeLanguageService>();

  constructor(private readonly changed: () => void) {}

  register(value: CodeLanguageService): CodeRegistration<CodeLanguageService> {
    const key = {};
    this.languageServices.set(key, value);
    this.changed();
    return {
      update: next => {
        if (!this.languageServices.has(key)) return;
        this.languageServices.set(key, next);
        this.changed();
      },
      dispose: () => {
        if (this.languageServices.delete(key)) this.changed();
      }
    };
  }
}
