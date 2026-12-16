// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';

import '@nvidia-elements/core/card/define.js';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/forms/define.js';
import '@nvidia-elements/core/dropdown/define.js';
import '@nvidia-elements/core/radio/define.js';
import '@nvidia-elements/core/checkbox/define.js';
import '@nvidia-elements/core/icon/define.js';
import '@nvidia-elements/core/menu/define.js';
import '@nvidia-elements/core/tooltip/define.js';

export default {
  title: 'Elements/Dropdown',
  component: 'nve-dropdown'
};

/**
 * @summary Basic dropdown implementation using popovertarget attribute to connect trigger and dropdown. Useful for simple dropdown menus.
 */
export const Default = {
  render: () => html`
    <nve-button popovertarget="dropdown">button</nve-button>
    <nve-dropdown id="dropdown">dropdown content</nve-dropdown>
  `
};

/**
 * @summary Dropdown with popover-positioned menu for trigger-based actions. Use for context menus, settings, and user actions where content appears on demand relative to a trigger button.
 */
export const Menu = {
  render: () => html`
    <nve-button popovertarget="dropdown-menu">dropdown</nve-button>
    <nve-dropdown id="dropdown-menu">
      <nve-menu>
        <nve-menu-item><nve-icon name="person"></nve-icon> profile</nve-menu-item>
        <nve-menu-item><nve-icon name="gear"></nve-icon> settings</nve-menu-item>
        <nve-menu-item><nve-icon name="star"></nve-icon> favorites</nve-menu-item>
        <nve-divider></nve-divider>
        <nve-menu-item><nve-icon name="logout"></nve-icon> logout</nve-menu-item>
      </nve-menu>
    </nve-dropdown>
  `
};

/**
 * @summary Preview a dropdown with an interest invoker. Use the show action to keep the dropdown open when the user activates the button.
 */
export const HoverMenu = {
  render: () => html`
    <nve-button interestfor="hover-menu" popovertarget="hover-menu" popovertargetaction="show" aria-haspopup="menu">Actions</nve-button>
    <nve-dropdown id="hover-menu">
      <nve-menu>
        <nve-menu-item>Rename</nve-menu-item>
        <nve-menu-item>Duplicate</nve-menu-item>
      </nve-menu>
    </nve-dropdown>
  `
};

/**
 * @summary Closed dropdowns anchored to a resizable panel. Measure repeated layout before and after opening and dismissing every menu.
 * @tags test-case performance
 */
export const ClosedPopoverLayout = {
  render: () => html`
    <section id="closed-popover-layout" nve-layout="column gap:md">
      <p nve-text="body">Measure 120 resize/layout operations with 64 closed menus, first fresh and then after dismissal. Lower times mean less work.</p>
      <nve-button data-run>Run benchmark</nve-button>
      <p nve-text="body" role="status">Ready. Each run resets the menus; setup time is excluded.</p>
      <div
        data-panel
        nve-layout="column gap:sm pad:sm"
        style="resize: horizontal; overflow: auto; width: 640px; min-width: 320px; max-width: 100%; height: 360px;">
        ${Array.from(
          { length: 64 },
          (_, index) => html`
            <div nve-layout="row full:width align:right">
              <nve-button popovertarget=${`closed-popover-layout-menu-${index}`}>Menu ${index + 1}</nve-button>
              <nve-dropdown id=${`closed-popover-layout-menu-${index}`}>Menu ${index + 1} content</nve-dropdown>
            </div>
          `
        )}
      </div>
    </section>
    <script type="module">
      const root = document.querySelector('#closed-popover-layout');
      let panel = root.querySelector('[data-panel]');
      const template = panel.cloneNode(true);
      const button = root.querySelector('[data-run]');
      const status = root.querySelector('[role="status"]');

      function measure() {
        panel.style.width = '640px';
        panel.getBoundingClientRect();
        const start = performance.now();
        for (let iteration = 0; iteration < 120; iteration++) {
          panel.style.width = (iteration % 2 ? 800 : 480) + 'px';
          // Force each width change to finish layout within the measured interval.
          panel.getBoundingClientRect();
        }
        const elapsed = performance.now() - start;
        return elapsed.toFixed(1) + ' ms (' + (elapsed / 120).toFixed(2) + ' ms/operation)';
      }

      button.addEventListener('click', async () => {
        button.disabled = true;
        status.textContent = 'Running both measurements…';
        try {
          const freshPanel = template.cloneNode(true);
          panel.replaceWith(freshPanel);
          panel = freshPanel;
          const menus = Array.from(panel.querySelectorAll('nve-dropdown'));
          await Promise.all(menus.map(menu => menu.updateComplete));
          await new Promise(requestAnimationFrame);
          const fresh = measure();
          for (const menu of menus) {
            menu.showPopover({ source: menu.previousElementSibling });
            // Flush open layout only during preparation so exit transitions can run.
            menu.getBoundingClientRect();
            menu.hidePopover();
          }
          await new Promise(requestAnimationFrame);
          await Promise.allSettled(menus.flatMap(menu => menu.getAnimations().map(animation => animation.finished)));
          const dismissed = measure();
          status.textContent = '120 resize/layout operations each. Never opened: ' + fresh + '. After dismissal: ' + dismissed + '.';
        } finally {
          button.disabled = false;
        }
      });
    </script>
  `
};

/**
 * @summary Dropdown using anchor attribute to reference trigger element by ID. Alternative approach for connecting dropdowns to their triggers.
 * @tags test-case
 */
export const Visual = {
  render: () => html`
    <nve-dropdown anchor="btn">dropdown content</nve-dropdown>
    <nve-button id="btn">button</nve-button>
  `
};

/**
 * @summary Event handling for dropdown open and close events. Useful for adding custom behavior when dropdown state changes.
 * @tags test-case
 */
export const Events = {
  inline: false,
  render: () => html`
    <nve-dropdown id="dropdown">dropdown content</nve-dropdown>
    <nve-button popovertarget="dropdown">button</nve-button>
    <script type="module">
      const dropdown = document.querySelector('nve-dropdown');
      dropdown.addEventListener('beforetoggle', () => console.log('beforetoggle'));
      dropdown.addEventListener('toggle', () => console.log('toggle'));
      dropdown.addEventListener('open', () => console.log('open'));
      dropdown.addEventListener('close', () => console.log('close'));
    </script>
  `
};

/**
 * @summary Dropdown with closable attribute that allows users to dismiss the dropdown by clicking close button.
 * @tags test-case
 */
export const Closable = {
  render: () => html`
    <nve-dropdown anchor="btn" closable>
      <h3 nve-text="label">Title</h3>
      <p nve-text="body">some text content in a closable dropdown</p>
    </nve-dropdown>
    <nve-button id="btn">button</nve-button>
  `
};

/**
 * @summary Dropdown with structured content using header and footer sections. Perfect for complex dropdown content that needs clear visual hierarchy.
 * @tags test-case
 */
export const Layout = {
  render: () => html`
    <nve-dropdown anchor="btn">
      <nve-dropdown-header>
        <h3 nve-text="heading semibold sm">heading</h3>
      </nve-dropdown-header>
      <p nve-text="body">some text content in a closable dropdown</p>
      <nve-dropdown-footer>
        <p nve-text="body">footer</p>
      </nve-dropdown-footer>
    </nve-dropdown>
    <nve-button id="btn">button</nve-button>
  `
};

/**
 * @summary Use the `popovertarget` attribute to connect more than one trigger to the same dropdown.
 * @tags test-case
 */
export const MultipleTriggers = {
  render: () => html`
    <div nve-layout="row gap:sm align:center">
      <nve-button popovertarget="dropdown">button</nve-button>
      <nve-button popovertarget="dropdown">button</nve-button>
      <nve-button popovertarget="dropdown">button</nve-button>
      <nve-dropdown id="dropdown">hello there</nve-dropdown>
    </div>
  `
};

/**
 * @summary Dropdown position, with the position attribute controlling placement when the trigger is not visible.
 * @tags test-case
 */
export const Position = {
  render: () => html`
    <nve-dropdown anchor="card" position="top" alignment="center">
      <h3 nve-text="label">Top</h3>
      <p nve-text="body">dropdown positioned top</p>
    </nve-dropdown>
    <nve-dropdown anchor="card" position="right" alignment="center">
      <h3 nve-text="label">Right</h3>
      <p nve-text="body">dropdown positioned right</p>
    </nve-dropdown>
    <nve-dropdown anchor="card" position="bottom" alignment="center">
      <h3 nve-text="label">Bottom</h3>
      <p nve-text="body">dropdown positioned bottom</p>
    </nve-dropdown>
    <nve-dropdown anchor="card" position="left" alignment="center">
      <h3 nve-text="label">Left</h3>
      <p nve-text="body">dropdown positioned left</p>
    </nve-dropdown>
    <nve-card id="card" style="width: 250px; height: 200px;"></nve-card>
  `
};

/**
 * @summary Dropdown alignment, with the alignment attribute controlling horizontal placement relative to the trigger.
 * @tags test-case
 */
export const Alignment = {
  render: () => html`
    <div nve-theme nve-layout="row align:center">
      <nve-dropdown open anchor="card" position="top" alignment="start">top start</nve-dropdown>
      <nve-dropdown open anchor="card" position="top" alignment="center">top center</nve-dropdown>
      <nve-dropdown open anchor="card" position="top" alignment="end">top end</nve-dropdown>

      <nve-dropdown open anchor="card" position="right" alignment="start">right start</nve-dropdown>
      <nve-dropdown open anchor="card" position="right" alignment="center">right center</nve-dropdown>
      <nve-dropdown open anchor="card" position="right" alignment="end">right end</nve-dropdown>

      <nve-dropdown open anchor="card" position="bottom" alignment="start">bottom start</nve-dropdown>
      <nve-dropdown open anchor="card" position="bottom" alignment="center">bottom center</nve-dropdown>
      <nve-dropdown open anchor="card" position="bottom" alignment="end">bottom end</nve-dropdown>

      <nve-dropdown open anchor="card" position="left" alignment="start">left start</nve-dropdown>
      <nve-dropdown open anchor="card" position="left" alignment="center">left center</nve-dropdown>
      <nve-dropdown open anchor="card" position="left" alignment="end">left end</nve-dropdown>

      <nve-card id="card" style="width: 450px; height: 300px; margin-top: 50px;"></nve-card>
    </div>
  `
};

/**
 * @summary Dropdown containing a radio group for single-selection options. Perfect for sort controls, filter selections, or preference settings.
 * @tags test-case
 */
export const RadioGroup = {
  render: () => html`
    <nve-dropdown anchor="btn">
      <nve-radio-group style="width: 250px">
        <label>Sort By</label>
        <nve-radio>
          <label>Completed</label>
          <input type="radio" checked />
          <nve-control-message>latest completed tasks</nve-control-message>
        </nve-radio>
        <nve-radio>
          <label>Failing</label>
          <input type="radio" />
          <nve-control-message>latest failing tasks</nve-control-message>
        </nve-radio>
        <nve-radio>
          <label>Status</label>
          <input type="radio" />
          <nve-control-message>task status priority</nve-control-message>
        </nve-radio>
      </nve-radio-group>
    </nve-dropdown>
    <nve-button id="btn" nve-control>completed <nve-icon name="caret" direction="down" size="sm"></nve-icon></nve-button>
  `
};

/**
 * @summary Dropdown containing a checkbox group for multi-selection options. Ideal for filter controls, feature toggles, or bulk action selections.
 * @tags test-case
 */
export const CheckboxGroup = {
  render: () => html`
    <nve-dropdown anchor="btn">
      <nve-checkbox-group style="width: 250px">
        <label>Test Suites</label>
        <nve-checkbox>
          <label>Local</label>
          <input type="checkbox" />
        </nve-checkbox>
        <nve-checkbox>
          <label>Nightly</label>
          <input type="checkbox" checked />
        </nve-checkbox>
        <nve-checkbox>
          <label>Remote</label>
          <input type="checkbox" />
        </nve-checkbox>
      </nve-checkbox-group>
    </nve-dropdown>
    <nve-button id="btn" nve-control>test suites <nve-icon name="caret" direction="down" size="sm"></nve-icon></nve-button>
  `
};

/* eslint-disable @nvidia-elements/lint/no-deprecated-popover-attributes */

/**
 * @deprecated
 * @summary Legacy behavior trigger for dropdown, using the behavior-trigger attribute to open the dropdown on button click.
 * @tags test-case
 */
export const LegacyBehaviorTrigger = {
  inline: false,
  render: () => html`
    <nve-button id="dropdown-btn">open</nve-button>
    <nve-dropdown anchor="dropdown-btn" trigger="dropdown-btn" behavior-trigger hidden>
      <p nve-text="body">hello there</p>
    </nve-dropdown>
  `
};

/**
 * @deprecated
 * @summary Dropdown hint, using the tooltip element to display a hint when the dropdown opens.
 * @tags test-case
 */
export const Hint = {
  render: () => html`
    <nve-dropdown id="dropdown"> dropdown content </nve-dropdown>

    <nve-tooltip id="tooltip" hidden behavior-trigger trigger="btn">dropdown content</nve-tooltip>

    <nve-icon-button id="btn" popovertarget="dropdown" icon-name="gear" aria-label="settings"></nve-icon-button>
  `
};

/**
 * @summary Dropdown position fallback, using the position and alignment attributes to reposition the dropdown when the trigger is not visible.
 * @tags test-case
 */
export const PositionFallback = {
  render: () => html`
    <style>
      body {
        align-items: start !important;
        margin: 0;
        padding: 0 !important;
      }
    </style>

    <nve-dropdown anchor="btn" position="bottom" alignment="center"> dropdown content </nve-dropdown>

    <nve-dropdown anchor="btn" position="right" alignment="center"> dropdown content </nve-dropdown>

    <nve-icon-button id="btn" icon-name="gear" aria-label="settings"></nve-icon-button>
  `
};
