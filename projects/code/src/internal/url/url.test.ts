// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';
import { getWebUrl } from './index.js';

describe('getWebUrl', () => {
  it('encodes spaces in a web URL query', () => {
    expect(getWebUrl('https://example.com/docs?q=hello world#rule')).toBe(
      'https://example.com/docs?q=hello%20world#rule'
    );
  });

  it('canonicalizes scheme, host, and default port', () => {
    expect(getWebUrl('HTTP://EXAMPLE.COM:80/docs')).toBe('http://example.com/docs');
  });

  it('trims surrounding URL whitespace', () => {
    expect(getWebUrl('  https://example.com  ')).toBe('https://example.com/');
  });

  it('preserves encoded path text without interpreting it as a scheme', () => {
    expect(getWebUrl('https://example.com/%6Aavascript:example')).toBe('https://example.com/%6Aavascript:example');
  });

  it('accepts a local HTTP development URL', () => {
    expect(getWebUrl('http://localhost:5178/docs')).toBe('http://localhost:5178/docs');
  });

  it('rejects a JavaScript URL', () => {
    expect(getWebUrl('javascript:alert(1)')).toBeUndefined();
  });

  it('rejects a mixed-case JavaScript scheme', () => {
    expect(getWebUrl('JaVaScRiPt:alert(1)')).toBeUndefined();
  });

  it('rejects a control-character-obfuscated JavaScript scheme', () => {
    expect(getWebUrl('\njava\tscript:alert(1)')).toBeUndefined();
  });

  it('rejects a data URL', () => {
    expect(getWebUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
  });

  it('rejects an application command URL', () => {
    expect(getWebUrl('command:workbench.action.closeWindow')).toBeUndefined();
  });

  it('rejects a file URL', () => {
    expect(getWebUrl('file:///workspace/source.ts')).toBeUndefined();
  });

  it('rejects an email URL', () => {
    expect(getWebUrl('mailto:example@example.com')).toBeUndefined();
  });

  it('rejects a protocol-relative URL', () => {
    expect(getWebUrl('//example.com/docs')).toBeUndefined();
  });

  it('rejects a root-relative URL', () => {
    expect(getWebUrl('/docs/rule')).toBeUndefined();
  });

  it('rejects a document-relative URL', () => {
    expect(getWebUrl('docs/rule')).toBeUndefined();
  });

  it('rejects a percent-encoded scheme', () => {
    expect(getWebUrl('https%3A%2F%2Fexample.com')).toBeUndefined();
  });

  it('rejects an HTTPS URL without a host', () => {
    expect(getWebUrl('https://')).toBeUndefined();
  });

  it('rejects empty input', () => {
    expect(getWebUrl('')).toBeUndefined();
  });

  it('rejects text that is not a URL', () => {
    expect(getWebUrl('not a URL')).toBeUndefined();
  });
});
