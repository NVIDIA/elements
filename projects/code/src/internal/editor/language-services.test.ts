// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from 'vitest';
import { EditorLanguageServices } from './language-services.js';
describe('language-service attachment handles', () => {
  it('isolates handles and makes disposal terminal', () => {
    const changed = vi.fn();
    const services = new EditorLanguageServices(changed);
    const a = services.register({});
    const b = services.register({});
    expect(services.languageServices.size).toBe(2);
    a.dispose();
    a.update({});
    a.dispose();
    expect(services.languageServices.size).toBe(1);
    b.update({});
    b.dispose();
    expect(services.languageServices.size).toBe(0);
    expect(changed).toHaveBeenCalledTimes(5);
  });
});
