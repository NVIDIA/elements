// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { loadParser } from '../internal/languages/registry.js';
import './go.js';

describe('go language', () => {
  it('loads a lezer go parser that parses go source', async () => {
    const parser = await loadParser('go');

    expect(parser).toBeDefined();
    expect(parser?.parse('package main').topNode.name).toBe('SourceFile');
  });
});
