// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html, LitElement } from 'lit';
import { property } from 'lit/decorators/property.js';
import { state } from 'lit/decorators/state.js';
import { queryAssignedElements } from 'lit/decorators/query-assigned-elements.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { useStyles } from '@nvidia-elements/foundations/internal/styles';
import type MarkdownIt from 'markdown-it';
import styles from './markdown.css?inline';

/** Default configuration for markdown-it parser */
const CONFIG = {
  html: false,
  linkify: true,
  typographer: true,
  breaks: false
} as const;

/**
 * A Web Component that renders markdown content.
 *
 * Supports two input modes:
 * - `source` property: Markdown content set programmatically
 * - `<template>` slot: Markdown content inside a template element
 *
 * @element nve-markdown
 * @cssprop --padding - The padding of the component
 * @description Renders Markdown as HTML with Elements styles. Set content through the source property or place Markdown in a slotted template.
 * @documentation https://nvidia.github.io/elements/docs/markdown/
 * @since 0.1.0
 * @entrypoint \@nvidia-elements/markdown/markdown
 * @slot - The slot can contain a template element with markdown content
 * @alpha
 */
export class Markdown extends LitElement {
  static styles = useStyles([styles]);

  static readonly metadata = {
    tag: 'nve-markdown',
    version: '0.0.0'
  };

  static elementDefinitions = {};

  /**
   * Markdown content source, settable programmatically
   */
  @property({ type: String }) source = '';

  /**
   * Enables raw HTML in the source property and slotted templates. Defaults to false.
   * Enable only for trusted content because raw HTML bypasses escaping and sanitization.
   */
  @property({ type: Boolean, attribute: 'allow-html' }) allowHtml = false;

  /**
   * Markdown-it instance for parsing markdown content (lazy-loaded)
   */
  #markdownIt?: InstanceType<typeof MarkdownIt>;

  /**
   * Internal state for the content to render
   */
  @state() private renderedHtml = '';

  /**
   * Tracks the currently pending markdown parse so tests and consumers can await
   * `updateComplete` before reading rendered output.
   */
  #pendingMarkdownParsing: Promise<void> = Promise.resolve();

  /**
   * Query assigned elements in the default slot
   */
  @queryAssignedElements({ slot: '' }) private slotElements!: HTMLElement[];

  render() {
    return html`
      <div internal-host>${unsafeHTML(this.renderedHtml)}</div>
      <slot @slotchange=${this.#processSlottedContent}></slot>
    `;
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    const result = await super.getUpdateComplete();
    const pendingMarkdownParsing = this.#pendingMarkdownParsing;

    await pendingMarkdownParsing;
    await super.getUpdateComplete();

    return result;
  }

  protected updated(changedProperties: Map<string | number | symbol, unknown>) {
    const allowHtmlChanged = changedProperties.has('allowHtml');
    if (changedProperties.get('allowHtml') === true) {
      // Clear trusted output even if reparsing fails.
      this.#clearRenderedHtml();
    }
    if (changedProperties.has('source') || allowHtmlChanged) {
      if (this.source) {
        this.#renderMarkdown(this.source);
      } else {
        // Source cleared, check for slotted content or clear rendered output
        this.#clearRenderedHtml();
        this.#processSlottedContent();
      }
    }
  }

  /**
   * Process slotted content to extract markdown from template elements.
   * Only processes when source property is empty (source takes priority).
   */
  #processSlottedContent(): void {
    // Don't process slotted content if we have content from the source property
    if (this.source) return;

    const templateElement = this.slotElements.find(e => e.localName === 'template') as HTMLTemplateElement | undefined;

    if (!templateElement) {
      this.#clearRenderedHtml();
      return;
    }

    const content = templateElement.innerHTML.trim();

    this.#renderMarkdown(content);
  }

  #renderMarkdown(markdown: string): void {
    const allowHtml = this.allowHtml;
    const pending = this.#parseMarkdown(markdown, { html: Object.is(allowHtml, true) })
      .then(parsed => {
        if (this.#pendingMarkdownParsing === pending && this.allowHtml === allowHtml) {
          this.renderedHtml = parsed;
        }
      })
      .catch(_error => {
        // Don't update renderedHtml on parsing error - keep previous content
        console.debug('Markdown parsing failed, keeping previous content');
      });
    this.#pendingMarkdownParsing = pending;
  }

  #clearRenderedHtml(): void {
    this.#pendingMarkdownParsing = Promise.resolve();
    this.renderedHtml = '';
  }

  /**
   * Parse markdown content to HTML using markdown-it.
   * Lazy-loads the markdown-it instance only when needed for better performance.
   *
   * @param markdown - The markdown content to parse
   * @param options - Whether to allow raw HTML for this parse
   * @returns Parsed HTML content or empty string if input is empty
   */
  async #parseMarkdown(markdown: string, options: { html: boolean }): Promise<string> {
    if (!markdown) return '';

    if (!this.#markdownIt) {
      const { default: Parser } = await import('markdown-it');
      this.#markdownIt ??= new Parser(CONFIG);
    }

    try {
      return this.#markdownIt.set(options).render(markdown);
    } catch (error) {
      console.error('Error parsing markdown:', error);
      // Re-throw the error so calling methods can handle it
      throw error;
    }
  }
}
