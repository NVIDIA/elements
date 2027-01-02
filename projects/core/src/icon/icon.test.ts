// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';

import { Icon, mergeIcons } from '@nvidia-elements/core/icon';

import { createFixture, removeFixture, elementIsStable, untilEvent } from '@internals/testing';
import '@nvidia-elements/core/icon/define.js';

import { IconRegistry } from './registry.js';

describe(Icon.metadata.tag, () => {
  let fixture: HTMLElement;
  let element: Icon;

  beforeEach(async () => {
    fixture = await createFixture(
      // eslint-disable-next-line @nvidia-elements/lint/no-missing-icon-name
      html`<nve-icon></nve-icon>`
    );
    element = fixture.querySelector(Icon.metadata.tag);
    await elementIsStable(element);
  });

  afterEach(() => {
    removeFixture(fixture);
    vi.restoreAllMocks();
  });

  it('should define element', () => {
    expect(customElements.get(Icon.metadata.tag)).toBeDefined();
  });

  it('should register deprecated icon aliases from the define entrypoint', async () => {
    expect(customElements.get(Icon.metadata.tag)).toBe(Icon);
    vi.resetModules();
    const alias = vi.spyOn(Icon, 'alias');

    await import('./define.js?deprecated-alias-test');

    expect(alias).toHaveBeenCalledWith({
      'thumb-stroke': 'thumb',
      'bell-stroke': 'bell',
      'bookmark-stroke': 'bookmark',
      'dot-stroke': 'dot',
      'filter-stroke': 'filter',
      'flag-stroke': 'flag',
      'globe-alt-stroke': 'globe-alt',
      'information-circle-stroke': 'information-circle',
      'pointer-stroke': 'pointer',
      'question-mark-circle-stroke': 'question-mark-circle'
    });
    expect(await Icon._icons['thumb-stroke'].svg()).toBe(await Icon._registry.resolve('thumb'));
  });

  it('should provide a aria role of img', async () => {
    await elementIsStable(element);
    expect(element._internals.role).toBe('img');
  });

  it('should use aria-hidden to semantically hide the SVG in favor of the host element role', async () => {
    await elementIsStable(element);
    expect(element.shadowRoot.querySelector('[internal-host]').getAttribute('aria-hidden')).toBe('true');
  });

  it('should update svg reference when "name" is updated', async () => {
    expect(element.name).eq(undefined);
    element.name = 'book';
    await elementIsStable(element);
    expect(element.shadowRoot.innerHTML).includes('<div internal-host=""');
  });

  it('should reflect name attribute for CSS selectors', async () => {
    expect(element.name).eq(undefined);
    element.name = 'book';
    await elementIsStable(element);
    expect(element.getAttribute('name')).toBe('book');
  });

  it('should allow icon aliasing', async () => {
    /** @deprecated aliases */
    Icon.alias({
      'chevron-up': 'chevron',
      'chevron-right': 'chevron',
      'chevron-down': 'chevron',
      'chevron-left': 'chevron',
      'additional-actions': 'more-actions',
      analytics: 'pie-chart',
      annotation: 'transparent-box',
      'app-switcher': 'switch-apps',
      assist: 'chat-bubble',
      attached: 'paper-clip',
      breadcrumb: 'checron-right',
      'category-list': 'bars-3-bottom-left',
      checkmark: 'check',
      chop: 'scissors',
      collection: 'rectangle-stack-vertical',
      'dark-mode': 'moon',
      dashboard: 'add-grid',
      date: 'calendar',
      docs: 'book',
      domains: 'globe-alt-stroke',
      'expand-full-screen': 'maximize',
      expand: 'maximize',
      'expand-panel': 'arrow-stop',
      'collapse-panel': 'arrow-stop',
      'failed-badge': 'x-circle',
      failed: 'x-circle',
      'favorite-filled': 'star',
      'favorite-outline': 'star-stroke',
      feedback: 'megaphone',
      'filter-ouline': 'filter-stroke',
      flagged: 'flag',
      'free-text': 'edit',
      help: 'question-mark-circle',
      hidden: 'eye-hidden',
      'important-badge': 'exclamation-circle',
      'inbox-1': 'carousel-vertical',
      information: 'information-circle',
      interaction: 'cursor-rays',
      'light-mode': 'sun',
      mail: 'envelope',
      maintenance: 'wrench',
      'minus-badge': 'miunus-circle',
      'navigate-back': 'arrow',
      'navigate-to': 'arrow',
      notification: 'bell',
      obstacle: 'traffic-cone',
      'open-external-link': 'arrow-angle',
      organization: 'office-building',
      pan: 'hand',
      'passed-or-success': 'checkmark-circle',
      location: 'map-pin',
      'pinned-1': 'pin',
      'plugin-store': 'plug',
      plugins: 'plug',
      'plus-badge': 'plus-circle',
      plus: 'add',
      project: 'folder',
      'refresh-1': 'redo',
      retry: 'redo',
      reset: 'undo',
      schedule: 'clock',
      'set-priority': 'chart-bar',
      settings: 'gear',
      shortcut: 'lightning-bolt',
      'success-badge': 'checkmark-circle',
      support: 'chat-bubble',
      'system-status': 'chip',
      transparency: 'circle-half',
      team: 'person-3',
      user: 'person',
      'video-pause': 'pause',
      'video-play': 'play',
      'video-stop': 'stop',
      'view-as-list': 'bars-4',
      'view-as-table-outline': 'table',
      visible: 'eye',
      warning: 'exclamation-triangle',
      tutorial: 'academic-cap',
      debugging: 'bug',
      insights: 'projector',
      beginning: 'arrow-stop',
      end: 'arrow-stop',
      'carousel-vertical': 'carousel',
      'carousel-horizontal': 'carousel',
      'thumbs-down-stroke': 'thumb-stroke',
      'thumbs-down': 'thumb',
      'thumbs-up-stroke': 'thumb-stroke',
      'thumbs-up': 'thumb'
    });

    await elementIsStable(element);
    expect(await Icon._registry.resolve('chevron-up')).toBe(await Icon._registry.resolve('chevron'));
  });

  it('should render an eagerly registered SVG', async () => {
    await Icon.add({ 'test:svg': '<svg id="test-svg"><path d=""/></svg>' });
    element.name = 'test:svg';
    await elementIsStable(element);

    expect(element.shadowRoot.querySelector('svg')?.id).toBe('test-svg');
    // Legacy registries read the provider directly.
    expect(await Icon._icons['test:svg'].svg()).toBe('<svg id="test-svg"><path d=""/></svg>');
  });

  it('should render the solid icon appearance when available', async () => {
    await (customElements.get(Icon.metadata.tag) as typeof Icon).add({
      'test:appearance': { svg: () => '<svg id="test-appearance"><path d=""/></svg>' },
      'test:appearance-solid': { svg: () => '<svg id="test-appearance-solid"><path d=""/></svg>' }
    });

    removeFixture(fixture);
    fixture = await createFixture(html`<nve-icon name="test:appearance" appearance="solid"></nve-icon>`);
    const el = fixture.querySelector<Icon>(Icon.metadata.tag);
    await elementIsStable(el);

    expect(el.appearance).toBe('solid');
    expect(el.shadowRoot.innerHTML).toContain('test-appearance-solid');
  });

  it('should fall back to the outline icon when a solid appearance is unavailable', async () => {
    await (customElements.get(Icon.metadata.tag) as typeof Icon).add({
      'test:outline-only': { svg: () => '<svg id="test-outline-only"><path d=""/></svg>' }
    });

    removeFixture(fixture);
    fixture = await createFixture(html`<nve-icon name="test:outline-only" appearance="solid"></nve-icon>`);
    const el = fixture.querySelector<Icon>(Icon.metadata.tag);
    await elementIsStable(el);

    expect(el.shadowRoot.innerHTML).toContain('test-outline-only');
    expect(el.shadowRoot.innerHTML).not.toContain('test-outline-only-solid');
  });

  it('should not reflect the default outline appearance', async () => {
    expect(element.appearance).toBeUndefined();
    expect(element.hasAttribute('appearance')).toBe(false);

    element.appearance = 'outline';
    await elementIsStable(element);

    expect(element.hasAttribute('appearance')).toBe(false);
  });

  it('should requestUpdate when new icon is registered', async () => {
    const spy = vi.spyOn(element, 'requestUpdate');
    element.name = 'test:request-update';
    await elementIsStable(element);

    const event = untilEvent(document, 'nve-icon-test:request-update');

    await (customElements.get(Icon.metadata.tag) as typeof Icon).add({
      'test:request-update': { svg: () => '<svg id="test-svg-request-update"><path d=""/></svg>' }
    });

    expect(await event).toBeDefined();
    expect(spy).toHaveBeenCalled();
  });

  it.each(['/icons/test.svg', 'https://example.com/icon.svg'] as const)(
    'should fetch an SVG URL from name: %s',
    async url => {
      const fetchSpy = vi
        .spyOn(window, 'fetch')
        .mockImplementation(() => Promise.resolve(new Response('<svg id="test-svg-url"/>')));

      element.name = url;
      await elementIsStable(element);

      expect(fetchSpy).toHaveBeenCalledWith(url);
      await expect.poll(() => element.shadowRoot.querySelector('svg')?.id).toBe('test-svg-url');
    }
  );

  it('should keep SVG URLs unchanged for solid appearance', async () => {
    const url = '/icons/appearance.svg';
    const fetchSpy = vi
      .spyOn(window, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response('<svg id="url-appearance"/>')));
    await Icon.add({ [`${url}-solid`]: '<svg id="registered-solid"/>' });

    element.name = url;
    element.appearance = 'solid';
    await elementIsStable(element);

    expect(fetchSpy).toHaveBeenCalledWith(url);
    await expect.poll(() => element.shadowRoot.querySelector('svg')?.id).toBe('url-appearance');
  });

  it('should clear the SVG when URL loading fails', async () => {
    element.name = 'person';
    await elementIsStable(element);
    expect(element.shadowRoot.querySelector('svg')).not.toBeNull();
    vi.spyOn(window, 'fetch').mockRejectedValue(new Error('Network error'));

    element.name = '/icons/unavailable.svg';
    await elementIsStable(element);

    expect(element.shadowRoot.querySelector('svg')).toBeNull();
  });

  it('should ignore failed SVG URL loads after the icon name changes', async () => {
    const pending = Promise.withResolvers<Response>();
    vi.spyOn(window, 'fetch').mockImplementation(() => pending.promise);

    element.name = '/icons/stale.svg';
    await element.updateComplete;
    element.name = 'person';
    await elementIsStable(element);
    const svg = element.shadowRoot.querySelector('svg');
    expect(svg).not.toBeNull();

    pending.reject(new Error('Network error'));
    await new Promise(resolve => setTimeout(resolve));
    await elementIsStable(element);

    expect(element.shadowRoot.querySelector('svg')).toBe(svg);
  });

  it('should resolve icons from a replaced icon registry', async () => {
    const icons = Icon._icons;
    try {
      Icon._icons = { ...icons, 'test:replaced': { svg: () => '<svg id="test-replaced"><path d=""/></svg>' } };
      element.name = 'test:replaced';
      await elementIsStable(element);

      expect(element.shadowRoot.querySelector('svg')?.id).toBe('test-replaced');
    } finally {
      Icon._icons = icons;
    }
  });

  it('should treat registered strings as SVG markup', async () => {
    const fetchSpy = vi.spyOn(window, 'fetch');
    await Icon.add({ 'test:svg-url': 'https://example.com/icon.svg' });
    element.name = 'test:svg-url';
    await elementIsStable(element);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(element.shadowRoot.querySelector('svg')).toBeNull();
  });

  it('should ignore stale SVG loads after the icon name changes', async () => {
    const first = Promise.withResolvers<string>();
    const second = Promise.withResolvers<string>();
    await Icon.add({
      'test:first': { svg: () => first.promise },
      'test:second': { svg: () => second.promise }
    });

    element.name = 'test:first';
    await element.updateComplete;
    element.name = 'test:second';
    await element.updateComplete;

    second.resolve('<svg id="second"><path d=""/></svg>');
    await elementIsStable(element);
    first.resolve('<svg id="first"><path d=""/></svg>');
    await new Promise(resolve => setTimeout(resolve));
    await elementIsStable(element);

    expect(element.shadowRoot.innerHTML).toContain('id="second"');
    expect(element.shadowRoot.innerHTML).not.toContain('id="first"');
  });

  it('should dispatch event with icons detail when adding icons', async () => {
    const iconName = 'test-svg-with-detail';
    let receivedDetail: unknown;

    const eventPromise = new Promise<void>(resolve => {
      document.addEventListener(`${Icon.metadata.tag}-${iconName}`, ((event: CustomEvent) => {
        receivedDetail = event.detail;
        resolve();
      }) as EventListener);
    });

    await (customElements.get(Icon.metadata.tag) as typeof Icon).add({
      [iconName]: { svg: () => '<svg id="test-svg-with-detail"><path d=""/></svg>' }
    });

    await eventPromise;
    expect(receivedDetail).toBeDefined();
    expect((receivedDetail as { svg: () => string }).svg).toBeDefined();
  });

  it('should only requestUpdate when event detail contains the icon name', async () => {
    const spy = vi.spyOn(element, 'requestUpdate');
    element.name = 'test:specific-icon';
    await elementIsStable(element);
    spy.mockClear();

    // Add a different icon - should NOT trigger requestUpdate for this element
    await (customElements.get(Icon.metadata.tag) as typeof Icon).add({
      'different-icon': { svg: () => '<svg id="different-icon"><path d=""/></svg>' }
    });

    // Wait for any potential async updates
    await new Promise(resolve => setTimeout(resolve, 50));
    await elementIsStable(element);

    // The element should not have called requestUpdate since the added icon
    // does not match the element's name
    expect(spy).not.toHaveBeenCalled();
  });

  it('should requestUpdate only when matching icon is added', async () => {
    const iconName = 'test-svg-matching';
    // Create a new fixture with the name already set so the event listener is registered correctly
    removeFixture(fixture);
    fixture = await createFixture(html`<nve-icon name=${iconName}></nve-icon>`);
    const el = fixture.querySelector<Icon>(Icon.metadata.tag);
    await elementIsStable(el);

    const spy = vi.spyOn(el, 'requestUpdate');

    await (customElements.get(Icon.metadata.tag) as typeof Icon).add({
      [iconName]: { svg: () => '<svg id="test-svg-matching"><path d=""/></svg>' }
    });

    await new Promise(resolve => setTimeout(resolve, 50));
    expect(spy).toHaveBeenCalled();
  });

  it('should ignore matching icon events after disconnect', async () => {
    const iconName = 'test-svg-disconnected';
    removeFixture(fixture);
    fixture = await createFixture(html`<nve-icon name=${iconName}></nve-icon>`);
    const el = fixture.querySelector<Icon>(Icon.metadata.tag);
    await elementIsStable(el);

    const spy = vi.spyOn(el, 'requestUpdate');
    removeFixture(fixture);
    fixture = undefined as unknown as HTMLElement;

    document.dispatchEvent(
      new CustomEvent(`${Icon.metadata.tag}-${iconName}`, {
        detail: { svg: () => '<svg id="test-svg-disconnected"><path d=""/></svg>' }
      })
    );
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(spy).not.toHaveBeenCalled();
  });

  it('should register icons when custom elements are unavailable', async () => {
    vi.stubGlobal('customElements', undefined);
    try {
      await Icon.add({ 'test:no-custom-elements': '<svg id="no-custom-elements"></svg>' });
    } finally {
      vi.unstubAllGlobals();
    }

    element.name = 'test:no-custom-elements';
    await elementIsStable(element);

    expect(element.shadowRoot?.querySelector('svg')?.id).toBe('no-custom-elements');
  });

  it('should skip aliases and merges when custom elements are unavailable', async () => {
    class Registered extends Icon {
      static override _registry = new IconRegistry();
    }
    const merge = vi.spyOn(Registered._registry, 'merge');
    const alias = vi.spyOn(Icon._registry, 'alias');

    vi.stubGlobal('customElements', undefined);
    try {
      Icon.alias({ 'test:no-custom-elements-alias': 'book' });
      mergeIcons(Registered);
    } finally {
      vi.unstubAllGlobals();
    }
    await customElements.whenDefined(Icon.metadata.tag);

    expect(alias).not.toHaveBeenCalled();
    expect(merge).not.toHaveBeenCalled();
  });

  it('should keep registered icons when the catalog fails to load during a merge', async () => {
    class Registered extends Icon {
      static override _registry = new IconRegistry();
    }
    Registered._registry.add('book', { svg: () => '<svg id="old-book"></svg>' });
    const add = vi.spyOn(Registered, 'add');
    const loadCatalog = vi.spyOn(Icon._registry, 'loadCatalog').mockRejectedValue(new Error('Network error'));

    mergeIcons(Registered);
    await new Promise(resolve => setTimeout(resolve));

    expect(loadCatalog).toHaveBeenCalledOnce();
    expect(add).not.toHaveBeenCalled();
    expect(await Registered._registry.resolve('book')).toContain('old-book');
  });
});
