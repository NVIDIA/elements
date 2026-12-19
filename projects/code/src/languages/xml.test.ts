// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { loadParser } from '../internal/languages/registry.js';
import './xml.js';

describe('xml language', () => {
  it('loads a lezer xml parser that parses xml source', async () => {
    const parser = await loadParser('xml');

    expect(parser).toBeDefined();
    expect(parser?.parse('<root></root>').topNode.name).toBe('Document');
  });
});
