// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

declare module '*.css' {
  const content: string;
  export default content;
}

declare module '*.css?inline' {
  const content: string;
  export = content;
}

declare module 'markdown-it' {
  interface MarkdownIt {
    set(config: Record<string, unknown>): MarkdownIt;
    render(markdown: string): string;
  }
  interface MarkdownItConstructor {
    new (config?: Record<string, unknown>): MarkdownIt;
  }
  const MarkdownIt: MarkdownItConstructor;
  export default MarkdownIt;
}
