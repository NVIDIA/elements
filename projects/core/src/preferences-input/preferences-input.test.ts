// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, onTestFinished } from 'vitest';

import { type Control } from '@nvidia-elements/core/forms';
import { type MenuItem } from '@nvidia-elements/core/menu';
import '@nvidia-elements/core/preferences-input/define.js';
import { PreferencesInput } from '@nvidia-elements/core/preferences-input';
import { type Switch } from '@nvidia-elements/core/switch';

import { createFixture, elementIsStable, emulateClick, removeFixture, untilEvent } from '@internals/testing';

describe(`${PreferencesInput.metadata.tag}: style check`, () => {
  let fixture: HTMLElement;
  let element: PreferencesInput;

  async function setupPreferences(css?: string) {
    if (css) {
      const style = new CSSStyleSheet();
      style.replaceSync(css);
      document.adoptedStyleSheets.push(style);
      onTestFinished(() => {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== style);
      });
    }
    fixture = await createFixture(html`
      <form>
        <nve-preferences-input name="config" .value=${{ 'color-scheme': 'auto' }}></nve-preferences-input>
      </form>
    `);
    onTestFinished(() => removeFixture(fixture));
    element = fixture.querySelector(PreferencesInput.metadata.tag);
    await elementIsStable(element);
  }

  it('should define element', () => {
    expect(customElements.get(PreferencesInput.metadata.tag)).toBeDefined();
  });

  it('should capitalize the color scheme label', async () => {
    await setupPreferences();
    const label = element.shadowRoot.querySelector('label');

    if (!(label instanceof HTMLLabelElement)) {
      throw new Error('Expected a color scheme label');
    }

    expect(getComputedStyle(label).textTransform).toBe('capitalize');
  });

  /**
   * Test form properties
   */
  it('should provide the associated form', async () => {
    await setupPreferences();
    const form = fixture.querySelector('form');
    expect(element.form).toBe(form);
  });

  it('should provide the type', async () => {
    await setupPreferences();
    expect(element.type).toBe('nve-preferences-input');
  });

  it('should provide the validity', async () => {
    await setupPreferences();
    expect(element.validity.valid).toBe(true);
  });

  it('should provide the validity message', async () => {
    await setupPreferences();
    expect(element.validationMessage).toBe('');
  });

  it('should provide the validity message', async () => {
    await setupPreferences();
    expect(element.willValidate).toBe(true);
  });

  /**
   * Test default value
   */
  it('should set value as object', async () => {
    await setupPreferences();
    const form = fixture.querySelector('form');
    expect(Object.fromEntries(new FormData(form))).toEqual({
      'config-color-scheme': 'auto',
      'config-reduced-motion': 'false',
      'config-scale': 'default'
    });
  });

  it('should set and merge value as form data', async () => {
    await setupPreferences();
    const form = fixture.querySelector('form');
    element.value = { 'color-scheme': 'dark' };

    expect(Object.fromEntries(new FormData(form))).toEqual({
      'config-color-scheme': 'dark',
      'config-reduced-motion': 'false',
      'config-scale': 'default'
    });
  });

  /**
   * Test change event
   */
  it('should emit change event on user input', async () => {
    await setupPreferences(`:root {
      --nve-config-color-scheme-light: true;
      --nve-config-color-scheme-dark: true;
      --nve-config-scale-compact: true;
      --nve-config-reduced-motion: true;
    }`);

    const form = fixture.querySelector('form');
    const colorMenu = element.shadowRoot.querySelectorAll<Control>('nve-control')[0];
    const scaleMenu = element.shadowRoot.querySelectorAll<Control>('nve-control')[1];
    const motionMenu = element.shadowRoot.querySelector<Control>('nve-switch');

    expect(Object.fromEntries(new FormData(form))).toEqual({
      'config-color-scheme': 'auto',
      'config-reduced-motion': 'false',
      'config-scale': 'default'
    });

    const changeEvent = untilEvent(element, 'change');
    const colorMenuDarkOption = colorMenu.querySelectorAll<MenuItem>('nve-menu-item')[2];
    emulateClick(colorMenuDarkOption);
    const scaleMenuCompactOption = scaleMenu.querySelectorAll<MenuItem>('nve-menu-item')[1];
    emulateClick(scaleMenuCompactOption);
    const motionMenuOption = motionMenu.querySelector<HTMLInputElement>('input');
    emulateClick(motionMenuOption);
    await changeEvent;

    expect(Object.fromEntries(new FormData(form))).toEqual({
      'config-color-scheme': 'dark',
      'config-reduced-motion': 'true',
      'config-scale': 'compact'
    });

    element.checkValidity();
    expect(element._internals.validity.valid).toBe(true);
  });

  /**
   * Test input event
   */
  it('should emit input event on user input', async () => {
    await setupPreferences(`:root {
      --nve-config-color-scheme-light: true;
      --nve-config-color-scheme-dark: true;
      --nve-config-scale-compact: true;
      --nve-config-reduced-motion: true;
    }`);

    const form = fixture.querySelector('form');
    const colorMenu = element.shadowRoot.querySelectorAll<Control>('nve-control')[0];
    const scaleMenu = element.shadowRoot.querySelectorAll<Control>('nve-control')[1];
    const motionMenu = element.shadowRoot.querySelector<Control>('nve-switch');

    expect(Object.fromEntries(new FormData(form))).toEqual({
      'config-color-scheme': 'auto',
      'config-reduced-motion': 'false',
      'config-scale': 'default'
    });

    const inputEvent = untilEvent(element, 'input');
    const colorMenuDarkOption = colorMenu.querySelectorAll<MenuItem>('nve-menu-item')[2];
    emulateClick(colorMenuDarkOption);
    const scaleMenuCompactOption = scaleMenu.querySelectorAll<MenuItem>('nve-menu-item')[1];
    emulateClick(scaleMenuCompactOption);
    const motionMenuOption = motionMenu.querySelector<HTMLInputElement>('input');
    emulateClick(motionMenuOption);
    await inputEvent;

    expect(Object.fromEntries(new FormData(form))).toEqual({
      'config-color-scheme': 'dark',
      'config-reduced-motion': 'true',
      'config-scale': 'compact'
    });

    element.checkValidity();
    expect(element._internals.validity.valid).toBe(true);
  });

  /**
   * Test visibility of color controls
   */
  it('should show color controls when "true"', async () => {
    await setupPreferences(`:root {
      --nve-config-color-scheme-light: true;
      --nve-config-color-scheme-dark: true;
    }`);

    const node = element.shadowRoot.querySelectorAll<Control>('nve-control')[0];
    expect(node.checkVisibility()).toBe(true);
  });

  it('should show color controls when "false"', async () => {
    await setupPreferences(`:root {
      --nve-config-color-scheme-light: false;
      --nve-config-color-scheme-dark: false;
    }`);

    const node = element.shadowRoot.querySelectorAll<Control>('nve-control')[0];
    expect(node.checkVisibility()).toBe(true);
  });

  it('should show color controls when "null"', async () => {
    await setupPreferences(`:root {}`);

    const node = element.shadowRoot.querySelectorAll<Control>('nve-control')[0];
    expect(node.checkVisibility()).toBe(true);
  });

  /**
   * Test visibility of scale controls
   */
  it('should show scale controls when "true"', async () => {
    await setupPreferences(`:root { --nve-config-scale-compact: true; }`);

    const node = element.shadowRoot.querySelectorAll<Control>('nve-control')[1];
    expect(node.checkVisibility()).toBe(true);
  });

  it('should hide scale controls when "false"', async () => {
    await setupPreferences(`:root { --nve-config-scale-compact: false; }`);

    const node = element.shadowRoot.querySelectorAll<Control>('nve-control')[1];
    expect(node).toBe(undefined);
  });

  it('should hide scale controls when "null"', async () => {
    await setupPreferences(`:root {}`);

    const node = element.shadowRoot.querySelectorAll<Control>('nve-control')[1];
    expect(node).toBe(undefined);
  });

  /**
   * Test visibility of motion controls
   */
  it('should show motion controls when "true"', async () => {
    await setupPreferences(`:root { --nve-config-reduced-motion: true; }`);

    const node = element.shadowRoot.querySelector<Switch>('nve-switch');
    expect(node.checkVisibility()).toBe(true);
  });

  it('should hide motion controls when "false"', async () => {
    await setupPreferences(`:root { --nve-config-reduced-motion: false; }`);

    const node = element.shadowRoot.querySelector<Switch>('nve-switch');
    expect(node).toBe(null);
  });

  it('should hide motion controls when "null"', async () => {
    await setupPreferences(`:root {}`);

    const node = element.shadowRoot.querySelector<Switch>('nve-switch');
    expect(node).toBe(null);
  });
});
