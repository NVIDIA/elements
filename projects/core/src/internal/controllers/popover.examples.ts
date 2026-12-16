// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';

import '@nvidia-elements/core/forms/define.js';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/icon-button/define.js';
import '@nvidia-elements/core/search/define.js';
import '@nvidia-elements/core/dialog/define.js';
import '@nvidia-elements/core/tooltip/define.js';
import '@nvidia-elements/core/toast/define.js';
import '@nvidia-elements/core/drawer/define.js';
import '@nvidia-elements/core/dropdown/define.js';
import '@nvidia-elements/core/notification/define.js';
import '@nvidia-elements/core/toggletip/define.js';

export default {
  title: 'Elements/Popovers',
  parameters: {
    layout: 'centered'
  }
};

/* eslint-disable @nvidia-elements/lint/no-missing-popover-trigger */

/**
 * @summary Anchor-based positioning where popovers anchor to specific elements rather than their triggers.
 * @tags test-case
 */
export const Anchor = {
  render: () => html`
    <nve-tooltip id="popover-1" anchor="btn-2">tooltip 1</nve-tooltip>
    <nve-tooltip id="popover-2" anchor="btn-1">tooltip 2</nve-tooltip>
    <div nve-layout="row gap:xs align:center">
      <nve-button id="btn-1" popovertarget="popover-1">button 1</nve-button>
      <nve-button id="btn-2" popovertarget="popover-2">button 2</nve-button>
    </div>
  `
};

/**
 * @summary Nested popovers within dialogs and notifications, with proper layering and stacking order.
 * @tags test-case
 */
export const Nested = {
  render: () => html`
    <style>
      #root-inner {
        height: 2000px;
      }
    </style>
    <nve-dialog closable modal>
      <h3 nve-text="heading">Dialog</h3>
      <p nve-text="body" style="margin-bottom: 48px">hello there</p>

      <nve-button id="dropdown-btn">search</nve-button>
      <nve-dropdown anchor="dropdown-btn" closable position="bottom" alignment="start">
        <nve-search rounded>
          <label>search dataset</label>
          <nve-icon-button id="tooltip-btn" icon-name="information-circle" container="flat" aria-label="more details" slot="label"></nve-icon-button>
          <input type="search" placeholder="search" />
        </nve-search>
        <nve-tooltip anchor="tooltip-btn" position="top">hello there</nve-tooltip>
      </nve-dropdown>
    </nve-dialog>

    <nve-notification closable position="bottom" alignment="end">
      <h3 nve-text="label">notification</h3>
      <p nve-text="body">some text content in a notification</p>
    </nve-notification>
  `
};

/**
 * @summary Programmatic popover control with async operations before showing the popover.
 * @tags test-case
 */
export const ProgrammaticTrigger = {
  render: () =>
    html` <nve-toast hidden close-timeout="3000">hello there</nve-toast>
      <nve-button>open after 2s</nve-button>

      <script type="module">
        const toast = document.querySelector('nve-toast');
        const button = document.querySelector('nve-button');

        button.addEventListener('click', async () => {
          await new Promise(r => setTimeout(r, 2000)); // do an async task then open the popover
          toast.showPopover();
        });
      </script>`
};

/**
 * @summary Interactive showcase of all popover types (tooltip, toast, drawer, dropdown, dialog, notification) using modern popovertarget API.
 */
export const Interactive = {
  render: () => html`
    <div nve-layout="row align:center gap:xl" style="height: 300px">
      <nve-tooltip id="tooltip">hello there</nve-tooltip>
      <nve-button popovertarget="tooltip">tooltip</nve-button>

      <nve-toast id="toast" close-timeout="1500">copied!</nve-toast>
      <nve-button popovertarget="toast">toast</nve-button>

      <nve-drawer id="drawer" closable modal>
        <nve-drawer-header>
          <h3 nve-text="heading semibold sm">Title</h3>
        </nve-drawer-header>
        <p nve-text="body">some text content in a drawer</p>
      </nve-drawer>
      <nve-button popovertarget="drawer">drawer</nve-button>

      <nve-dropdown id="dropdown" closable>
        <h3 nve-text="heading">Title</h3>
        <p nve-text="body">some text content in a dropdown</p>
      </nve-dropdown>
      <nve-button popovertarget="dropdown">dropdown</nve-button>

      <nve-dialog id="dialog" closable modal>
        <h3 nve-text="heading">Title</h3>
        <p nve-text="body">some text content in a closable dialog</p>
      </nve-dialog>
      <nve-button popovertarget="dialog">dialog</nve-button>

      <nve-notification id="notification" closable position="bottom" alignment="end" close-timeout="2000">
        <h3 nve-text="label">notification</h3>
        <p nve-text="body">some text content in a notification</p>
      </nve-notification>
      <nve-button popovertarget="notification">notification snackbar</nve-button>
    </div>
  `
};

/* eslint-disable @nvidia-elements/lint/no-deprecated-popover-attributes */

/**
 * @deprecated
 * @summary Legacy implementation showing all popover types using the older trigger/behavior-trigger API for backward compatibility.
 * @tags test-case
 */
export const LegacyInteractive = {
  render: () => html`
    <div nve-layout="row align:center gap:xl" style="height: 300px">
      <nve-tooltip trigger="tooltip-btn" behavior-trigger position="top" hidden>hello there</nve-tooltip>
      <nve-button id="tooltip-btn">tooltip</nve-button>

      <nve-button id="toast-btn">toast</nve-button>
      <nve-toast trigger="toast-btn" behavior-trigger position="top" close-timeout="1500" hidden>copied!</nve-toast>

      <nve-button id="drawer-btn" size="sm">drawer</nve-button>
      <nve-drawer trigger="drawer-btn" behavior-trigger hidden closable modal>
        <nve-drawer-header>
          <h3 nve-text="heading semibold sm">Title</h3>
        </nve-drawer-header>
        <p nve-text="body">some text content in a drawer</p>
      </nve-drawer>

      <nve-button id="dropdown-btn">dropdown</nve-button>
      <nve-dropdown trigger="dropdown-btn" behavior-trigger closable hidden>
        <h3 nve-text="heading">Title</h3>
        <p nve-text="body">some text content in a dropdown</p>
      </nve-dropdown>

      <nve-button id="dialog-btn">dialog</nve-button>
      <nve-dialog trigger="dialog-btn" behavior-trigger closable modal hidden>
        <h3 nve-text="heading">Title</h3>
        <p nve-text="body">some text content in a closable dialog</p>
      </nve-dialog>

      <nve-button id="notification-btn">notification snackbar</nve-button>
      <nve-notification trigger="notification-btn" behavior-trigger hidden closable position="bottom" alignment="end" close-timeout="2000">
        <h3 nve-text="label">notification</h3>
        <p nve-text="body">some text content in a notification</p>
      </nve-notification>
    </div>
  `
};

/**
 * @summary Simple modal dialog with keyboard accessibility, including escape key to close functionality.
 * @tags test-case
 */
export const Closable = {
  render: () => html`
    <nve-button popovertarget="popover">open dialog</nve-button>
    <nve-dialog id="popover" modal>
      <p nve-text="body">Press "escape" key to close.</p>
    </nve-dialog>
  `
};

/**
 * @summary example of declarative popovers using the Invoker Commands API
 */
export const InvokerCommand = {
  render: () => html`
    <nve-button commandfor="popover" command="toggle-popover">toggle-popover</nve-button>
    <nve-button commandfor="popover" command="show-popover">show-popover</nve-button>
    <nve-toggletip id="popover">
      toggletip
      <nve-button commandfor="popover" command="hide-popover">hide-popover</nve-button>
    </nve-toggletip>
  `
};

/**
 * @summary Dialog `open` and `close` events bubble through the DOM. In a parent listener, check which element dispatched the event.
 */
export const EventBubbling = {
  render: () => html`
    <div style="width: 100vw; height: 100vh;">
      <p nve-text="body" id="event-example">event:</p>
      <nve-button popovertarget="event-example-dialog">open</nve-button>

      <nve-dialog id="event-example-dialog" closable modal (close)="close($event)" (open)="open($event)">
        <nve-dialog-header>Header</nve-dialog-header>
        <div>
          <nve-button popovertarget="event-example-dropdown">show dropdown</nve-button>
        </div>
        <nve-dropdown id="event-example-dropdown"> dropdown content </nve-dropdown>
      </nve-dialog>
    </div>

    <script type="module">
      const dialog = document.querySelector('#event-example-dialog');
      const eventLabel = document.querySelector('#event-example');

      // Check the event target to distinguish the dialog from a descendant.
      dialog.addEventListener('open', e => {
        eventLabel.innerText = 'open: ' + e.target.localName;
      });

      dialog.addEventListener('close', e => {
        eventLabel.innerText = 'close: ' + e.target.localName;
      });
    </script>
  `
};
