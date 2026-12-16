// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';

import '@nvidia-elements/core/tabs/define.js';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/card/define.js';
import '@nvidia-elements/core/dot/define.js';
import '@nvidia-elements/core/icon/define.js';
import '@nvidia-elements/core/icon-button/define.js';
import '@nvidia-elements/core/dropdown/define.js';
import '@nvidia-elements/core/menu/define.js';

export default {
  title: 'Elements/Tabs',
  component: 'nve-tabs'
};

/**
 * @summary Tabs group component for organizing content into selectable sections with disabled state support.
 */
export const Default = {
  render: () =>
    html` <nve-tabs-group id="tab-group-default">
      <nve-tabs>
        <nve-tabs-item command="--toggle" commandfor="tab-group-default" value="overview">Overview</nve-tabs-item>
        <nve-tabs-item selected command="--toggle" commandfor="tab-group-default" value="details">Details</nve-tabs-item>
        <nve-tabs-item command="--toggle" commandfor="tab-group-default" value="settings">Settings</nve-tabs-item>
      </nve-tabs>
      <div slot="overview"> overview content </div>
      <div slot="details"> details content </div>
      <div slot="settings"> settings content </div>
    </nve-tabs-group>`
};

/**
 * @summary Borderless tabs variant for minimal visual styling without border emphasis.
 * @tags test-case
 */
export const BorderlessTabs = {
  render: () =>
    html` <nve-tabs borderless behavior-select>
      <nve-tabs-item selected>Tab 1</nve-tabs-item>
      <nve-tabs-item>Tab 2</nve-tabs-item>
      <nve-tabs-item>Tab 3 </nve-tabs-item>
      <nve-tabs-item disabled>Disabled</nve-tabs-item>
      <nve-tabs-item>Tab 5</nve-tabs-item>
    </nve-tabs>`
};

/**
 * @summary Tabs with custom border background styling for brand-specific visual customization.
 * @tags test-case
 */
export const BorderBackground = {
  render: () =>
    html` <nve-tabs behavior-select style="--indicator-background: var(--nve-ref-color-brand-green-900); --indicator-border-radius: none;">
      <nve-tabs-item selected> Tab 1 </nve-tabs-item>
      <nve-tabs-item> Tab 2 </nve-tabs-item>
      <nve-tabs-item> Tab 3 </nve-tabs-item>
    </nve-tabs>`
};

/**
 * @summary Add icons and notification indicators around tab labels.
 * @description Add Icons before tab labels and Dots after them using the `prefix` and `suffix` slots.
 */
export const PrefixAndSuffix = {
  render: () =>
    html` <nve-tabs behavior-select>
      <nve-tabs-item selected>
        <nve-icon slot="prefix" name="home" aria-hidden="true"></nve-icon>
        Overview
        <nve-dot slot="suffix" aria-label="10 notifications">10</nve-dot>
      </nve-tabs-item>
      <nve-tabs-item>
        <nve-icon slot="prefix" name="beaker" aria-hidden="true"></nve-icon>
        Experiments
      </nve-tabs-item>
      <nve-tabs-item>
        <nve-icon slot="prefix" name="gear" aria-hidden="true"></nve-icon>
        Settings
        <nve-dot slot="suffix" status="accent" size="sm" aria-hidden="true"></nve-dot>
      </nve-tabs-item>
    </nve-tabs>`
};

/**
 * @summary Vertical tabs layout for sidebar navigation and vertical content organization patterns.
 */
export const VerticalTabs = {
  render: () =>
    html` <nve-tabs vertical behavior-select style="width: 250px">
      <nve-tabs-item selected>Tab 1</nve-tabs-item>
      <nve-tabs-item>Tab 2</nve-tabs-item>
      <nve-tabs-item>Tab 3</nve-tabs-item>
      <nve-tabs-item disabled>Disabled</nve-tabs-item>
      <nve-tabs-item>Tab 5</nve-tabs-item>
    </nve-tabs>`
};

/**
 * @summary Borderless vertical tabs with icons for enhanced visual navigation and minimal styling.
 * @tags test-case
 */
export const BorderlessVerticalTabs = {
  render: () =>
    html` <nve-tabs vertical borderless behavior-select style="width: 250px">
      <nve-tabs-item> <nve-icon name="gear"></nve-icon> Tab 1 </nve-tabs-item>
      <nve-tabs-item> <nve-icon name="person"></nve-icon> Tab 2 </nve-tabs-item>
      <nve-tabs-item selected> <nve-icon name="beaker"></nve-icon> Tab 3 </nve-tabs-item>
      <nve-tabs-item> <nve-icon name="add-grid"></nve-icon> Tab 4 </nve-tabs-item>
    </nve-tabs>`
};

/**
 * @summary Stateless tabs for external state management without built-in selection behavior.
 */
export const StatelessTabs = {
  render: () =>
    html` <nve-tabs>
      <nve-tabs-item selected>Tab 1</nve-tabs-item>
      <nve-tabs-item>Tab 2</nve-tabs-item>
      <nve-tabs-item>Tab 3</nve-tabs-item>
      <nve-tabs-item>Tab 4</nve-tabs-item>
      <nve-tabs-item disabled>Disabled</nve-tabs-item>
    </nve-tabs>`
};

/**
 * @summary Tabs with link navigation for routing-based tab switching and page navigation.
 */
export const Links = {
  render: () =>
    html` <nve-tabs>
      <nve-tabs-item selected>
        <a href="#links">Tab 1</a>
      </nve-tabs-item>
      <nve-tabs-item>
        <a href="#links">Tab 2</a>
      </nve-tabs-item>
      <nve-tabs-item>
        <a href="#links">Tab 3</a>
      </nve-tabs-item>
    </nve-tabs>`
};

/**
 * @summary Tabs with overflow handling for managing large numbers of tabs with scrolling behavior.
 * @tags test-case
 */
export const OverflowTabs = {
  render: () =>
    html` <nve-tabs behavior-select>
      <nve-tabs-item selected>Tab 1</nve-tabs-item>
      <nve-tabs-item>Tab 2</nve-tabs-item>
      <nve-tabs-item>Tab 3</nve-tabs-item>
      <nve-tabs-item>Tab 4</nve-tabs-item>
      <nve-tabs-item>Tab 5</nve-tabs-item>
      <nve-tabs-item>Tab 6</nve-tabs-item>
      <nve-tabs-item>Tab 7</nve-tabs-item>
      <nve-tabs-item>Tab 8</nve-tabs-item>
      <nve-tabs-item>Tab 9</nve-tabs-item>
      <nve-tabs-item>Tab 10</nve-tabs-item>
      <nve-tabs-item>Tab 11</nve-tabs-item>
      <nve-tabs-item>Tab 12</nve-tabs-item>
      <nve-tabs-item>Tab 13</nve-tabs-item>
      <nve-tabs-item>Tab 14</nve-tabs-item>
      <nve-tabs-item>Tab 15</nve-tabs-item>
      <nve-tabs-item>Tab 16</nve-tabs-item>
      <nve-tabs-item>Tab 17</nve-tabs-item>
      <nve-tabs-item>Tab 18</nve-tabs-item>
      <nve-tabs-item>Tab 19</nve-tabs-item>
      <nve-tabs-item>Tab 20</nve-tabs-item>
    </nve-tabs>`
};

/**
 * @summary Tabs selection state and a popover working together without any CSS Anchor Positioning collisions.
 * @tags test-case
 */
export const WithTooltips = {
  render: () =>
    html` <nve-tooltip id="tab1">Tooltip for tab 1</nve-tooltip>
      <nve-tooltip id="tab2">Tooltip for tab 2</nve-tooltip>
      <nve-tooltip id="tab3">Tooltip for tab 3</nve-tooltip>
      <nve-tabs behavior-select>
        <nve-tabs-item selected popovertarget="tab1">Tab 1</nve-tabs-item>
        <nve-tabs-item popovertarget="tab2">Tab 2</nve-tabs-item>
        <nve-tabs-item id="tab-item-3" popovertarget="tab3">Tab 3</nve-tabs-item>
      </nve-tabs>`
};

/**
 * @summary Group tabs with slot-matched panels and structured card content when one selected value should control both the tab state and revealed details.
 */
export const GroupPanels = {
  render: () =>
    html` <nve-tabs-group id="tab-group">
      <nve-tabs>
        <nve-tabs-item selected command="--toggle" commandfor="tab-group" value="overview">Overview</nve-tabs-item>
        <nve-tabs-item command="--toggle" commandfor="tab-group" value="details">Details</nve-tabs-item>
        <nve-tabs-item command="--toggle" commandfor="tab-group" value="settings">Settings</nve-tabs-item>
      </nve-tabs>
      <div slot="overview">
        <nve-card style="width: 100%; min-width: 320px;">
          <nve-card-header>
            <div nve-layout="column gap:xs">
              <h2 nve-text="heading sm bold">Overview</h2>
              <p nve-text="body sm muted">High-level release status and current priorities.</p>
            </div>
          </nve-card-header>
          <nve-card-content>
            <dl nve-layout="grid gap:sm">
              <dt nve-layout="span:4" nve-text="body muted medium">Status</dt>
              <dd nve-layout="span:8" nve-text="body">Ready for review</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Audience</dt>
              <dd nve-layout="span:8" nve-text="body">Design and product owners</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Next step</dt>
              <dd nve-layout="span:8" nve-text="body">Validate the tab labels and panel order</dd>
            </dl>
          </nve-card-content>
        </nve-card>
      </div>
      <div slot="details">
        <nve-card style="width: 100%; min-width: 320px;">
          <nve-card-header>
            <div nve-layout="column gap:xs">
              <h2 nve-text="heading sm bold">Details</h2>
              <p nve-text="body sm muted">Supporting context for teams that need implementation specifics.</p>
            </div>
          </nve-card-header>
          <nve-card-content>
            <dl nve-layout="grid gap:sm">
              <dt nve-layout="span:4" nve-text="body muted medium">Owner</dt>
              <dd nve-layout="span:8" nve-text="body">Elements design system</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Coverage</dt>
              <dd nve-layout="span:8" nve-text="body">Unit, SSR, and accessibility checks</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Focus</dt>
              <dd nve-layout="span:8" nve-text="body">Selection sync and panel wiring</dd>
            </dl>
          </nve-card-content>
        </nve-card>
      </div>
      <div slot="settings">
        <nve-card style="width: 100%; min-width: 320px;">
          <nve-card-header>
            <div nve-layout="column gap:xs">
              <h2 nve-text="heading sm bold">Settings</h2>
              <p nve-text="body sm muted">Configuration notes for authors and downstream consumers.</p>
            </div>
          </nve-card-header>
          <nve-card-content>
            <dl nve-layout="grid gap:sm">
              <dt nve-layout="span:4" nve-text="body muted medium">Selection</dt>
              <dd nve-layout="span:8" nve-text="body">Controlled by the active tab value</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Panels</dt>
              <dd nve-layout="span:8" nve-text="body">Matched by slot name</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Actions</dt>
              <dd nve-layout="span:8" nve-text="body">External buttons can drive the same group</dd>
            </dl>
          </nve-card-content>
        </nve-card>
      </div>
    </nve-tabs-group>`
};

/**
 * @summary Tab group with vertical tab strip at inline-start beside slot-matched panels for sidebar-style settings and details layouts in LTR.
 */
export const GroupVerticalPanels = {
  render: () =>
    html` <nve-tabs-group id="tab-group-vertical-start" alignment="start">
      <nve-tabs vertical style="width: 250px">
        <nve-tabs-item selected command="--toggle" commandfor="tab-group-vertical-start" value="overview">Overview</nve-tabs-item>
        <nve-tabs-item command="--toggle" commandfor="tab-group-vertical-start" value="details">Details</nve-tabs-item>
        <nve-tabs-item command="--toggle" commandfor="tab-group-vertical-start" value="settings">Settings</nve-tabs-item>
      </nve-tabs>
      <div slot="overview" style="width: 100%; min-width: 320px;">
        <nve-card style="width: 100%">
          <nve-card-header>
            <div nve-layout="column gap:xs">
              <h2 nve-text="heading sm bold">Overview</h2>
              <p nve-text="body sm muted">High-level release status and current priorities.</p>
            </div>
          </nve-card-header>
          <nve-card-content>
            <dl nve-layout="grid gap:sm">
              <dt nve-layout="span:4" nve-text="body muted medium">Status</dt>
              <dd nve-layout="span:8" nve-text="body">Ready for review</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Audience</dt>
              <dd nve-layout="span:8" nve-text="body">Design and product owners</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Next step</dt>
              <dd nve-layout="span:8" nve-text="body">Validate the tab labels and panel order</dd>
            </dl>
          </nve-card-content>
        </nve-card>
      </div>
      <div slot="details" style="width: 100%; min-width: 320px;">
        <nve-card style="width: 100%">
          <nve-card-header>
            <div nve-layout="column gap:xs">
              <h2 nve-text="heading sm bold">Details</h2>
              <p nve-text="body sm muted">Supporting context for teams that need implementation specifics.</p>
            </div>
          </nve-card-header>
          <nve-card-content>
            <dl nve-layout="grid gap:sm">
              <dt nve-layout="span:4" nve-text="body muted medium">Owner</dt>
              <dd nve-layout="span:8" nve-text="body">Elements design system</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Coverage</dt>
              <dd nve-layout="span:8" nve-text="body">Unit, SSR, and accessibility checks</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Focus</dt>
              <dd nve-layout="span:8" nve-text="body">Selection sync and panel wiring</dd>
            </dl>
          </nve-card-content>
        </nve-card>
      </div>
      <div slot="settings" style="width: 100%; min-width: 320px;">
        <nve-card style="width: 100%">
          <nve-card-header>
            <div nve-layout="column gap:xs">
              <h2 nve-text="heading sm bold">Settings</h2>
              <p nve-text="body sm muted">Configuration notes for authors and downstream consumers.</p>
            </div>
          </nve-card-header>
          <nve-card-content>
            <dl nve-layout="grid gap:sm">
              <dt nve-layout="span:4" nve-text="body muted medium">Selection</dt>
              <dd nve-layout="span:8" nve-text="body">Controlled by the active tab value</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Panels</dt>
              <dd nve-layout="span:8" nve-text="body">Matched by slot name</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Actions</dt>
              <dd nve-layout="span:8" nve-text="body">External buttons can drive the same group</dd>
            </dl>
          </nve-card-content>
        </nve-card>
      </div>
    </nve-tabs-group>`
};

/**
 * @summary Tab group with vertical tab strip at inline-end beside slot-matched panels when the tab rail should sit on the opposite side from inline-start sidebars.
 */
export const GroupVerticalEnd = {
  render: () =>
    html` <nve-tabs-group id="tab-group-vertical-end" alignment="end">
      <nve-tabs vertical style="width: 250px">
        <nve-tabs-item selected command="--toggle" commandfor="tab-group-vertical-end" value="overview">Overview</nve-tabs-item>
        <nve-tabs-item command="--toggle" commandfor="tab-group-vertical-end" value="details">Details</nve-tabs-item>
        <nve-tabs-item command="--toggle" commandfor="tab-group-vertical-end" value="settings">Settings</nve-tabs-item>
      </nve-tabs>
      <div slot="overview" style="width: 100%; min-width: 320px;">
        <nve-card style="width: 100%">
          <nve-card-header>
            <div nve-layout="column gap:xs">
              <h2 nve-text="heading sm bold">Overview</h2>
              <p nve-text="body sm muted">High-level release status and current priorities.</p>
            </div>
          </nve-card-header>
          <nve-card-content>
            <dl nve-layout="grid gap:sm">
              <dt nve-layout="span:4" nve-text="body muted medium">Status</dt>
              <dd nve-layout="span:8" nve-text="body">Ready for review</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Audience</dt>
              <dd nve-layout="span:8" nve-text="body">Design and product owners</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Next step</dt>
              <dd nve-layout="span:8" nve-text="body">Validate the tab labels and panel order</dd>
            </dl>
          </nve-card-content>
        </nve-card>
      </div>
      <div slot="details" style="width: 100%; min-width: 320px;">
        <nve-card style="width: 100%">
          <nve-card-header>
            <div nve-layout="column gap:xs">
              <h2 nve-text="heading sm bold">Details</h2>
              <p nve-text="body sm muted">Supporting context for teams that need implementation specifics.</p>
            </div>
          </nve-card-header>
          <nve-card-content>
            <dl nve-layout="grid gap:sm">
              <dt nve-layout="span:4" nve-text="body muted medium">Owner</dt>
              <dd nve-layout="span:8" nve-text="body">Elements design system</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Coverage</dt>
              <dd nve-layout="span:8" nve-text="body">Unit, SSR, and accessibility checks</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Focus</dt>
              <dd nve-layout="span:8" nve-text="body">Selection sync and panel wiring</dd>
            </dl>
          </nve-card-content>
        </nve-card>
      </div>
      <div slot="settings" style="width: 100%; min-width: 320px;">
        <nve-card style="width: 100%">
          <nve-card-header>
            <div nve-layout="column gap:xs">
              <h2 nve-text="heading sm bold">Settings</h2>
              <p nve-text="body sm muted">Configuration notes for authors and downstream consumers.</p>
            </div>
          </nve-card-header>
          <nve-card-content>
            <dl nve-layout="grid gap:sm">
              <dt nve-layout="span:4" nve-text="body muted medium">Selection</dt>
              <dd nve-layout="span:8" nve-text="body">Controlled by the active tab value</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Panels</dt>
              <dd nve-layout="span:8" nve-text="body">Matched by slot name</dd>
              <dt nve-layout="span:4" nve-text="body muted medium">Actions</dt>
              <dd nve-layout="span:8" nve-text="body">External buttons can drive the same group</dd>
            </dl>
          </nve-card-content>
        </nve-card>
      </div>
    </nve-tabs-group>`
};

/**
 * @summary Drive the same tabs group from external buttons when layouts need tabs and secondary actions to stay in sync with structured panel content.
 */
export const ExternalControls = {
  render: () =>
    html` <div nve-layout="column gap:lg">
      <nve-tabs-group id="tab-group-controls">
        <nve-tabs>
          <nve-tabs-item selected command="--toggle" commandfor="tab-group-controls" value="overview">Overview</nve-tabs-item>
          <nve-tabs-item command="--toggle" commandfor="tab-group-controls" value="details">Details</nve-tabs-item>
          <nve-tabs-item command="--toggle" commandfor="tab-group-controls" value="settings">Settings</nve-tabs-item>
        </nve-tabs>
        <div slot="overview">
          <nve-card style="width: 100%; min-width: 320px;">
            <nve-card-header>
              <div nve-layout="column gap:xs">
                <h2 nve-text="heading sm bold">Overview</h2>
                <p nve-text="body sm muted">Quick status for the current tab group.</p>
              </div>
            </nve-card-header>
            <nve-card-content>
              <dl nve-layout="grid gap:sm">
                <dt nve-layout="span:4" nve-text="body muted medium">State</dt>
                <dd nve-layout="span:8" nve-text="body">Overview is active</dd>
                <dt nve-layout="span:4" nve-text="body muted medium">Signal</dt>
                <dd nve-layout="span:8" nve-text="body">Use this tab for a summary of the current workflow</dd>
                <dt nve-layout="span:4" nve-text="body muted medium">Tip</dt>
                <dd nve-layout="span:8" nve-text="body">Pair it with external controls for quick switching</dd>
              </dl>
            </nve-card-content>
          </nve-card>
        </div>
        <div slot="details">
          <nve-card style="width: 100%; min-width: 320px;">
            <nve-card-header>
              <div nve-layout="column gap:xs">
                <h2 nve-text="heading sm bold">Details</h2>
                <p nve-text="body sm muted">Deeper context for follow-up tasks and implementation notes.</p>
              </div>
            </nve-card-header>
            <nve-card-content>
              <dl nve-layout="grid gap:sm">
                <dt nve-layout="span:4" nve-text="body muted medium">State</dt>
                <dd nve-layout="span:8" nve-text="body">Details are available on demand</dd>
                <dt nve-layout="span:4" nve-text="body muted medium">Signal</dt>
                <dd nve-layout="span:8" nve-text="body">Use this tab when readers need extra context</dd>
                <dt nve-layout="span:4" nve-text="body muted medium">Tip</dt>
                <dd nve-layout="span:8" nve-text="body">Keep the content specific to the selected tab</dd>
              </dl>
            </nve-card-content>
          </nve-card>
        </div>
        <div slot="settings">
          <nve-card style="width: 100%; min-width: 320px;">
            <nve-card-header>
              <div nve-layout="column gap:xs">
                <h2 nve-text="heading sm bold">Settings</h2>
                <p nve-text="body sm muted">Preferences and coordination notes for the shared tab group.</p>
              </div>
            </nve-card-header>
            <nve-card-content>
              <dl nve-layout="grid gap:sm">
                <dt nve-layout="span:4" nve-text="body muted medium">State</dt>
                <dd nve-layout="span:8" nve-text="body">Settings remain in sync with the selected value</dd>
                <dt nve-layout="span:4" nve-text="body muted medium">Signal</dt>
                <dd nve-layout="span:8" nve-text="body">Useful for configuration and admin actions</dd>
                <dt nve-layout="span:4" nve-text="body muted medium">Tip</dt>
                <dd nve-layout="span:8" nve-text="body">Use external buttons when the layout needs extra actions</dd>
              </dl>
            </nve-card-content>
          </nve-card>
        </div>
      </nve-tabs-group>

      <div nve-layout="row gap:xs">
        <nve-button command="--toggle" commandfor="tab-group-controls" value="overview">overview</nve-button>
        <nve-button command="--toggle" commandfor="tab-group-controls" value="details">details</nve-button>
        <nve-button command="--toggle" commandfor="tab-group-controls" value="settings">settings</nve-button>
      </div>
    </div>`
};

/**
 * @summary Close a tab with an application-owned button.
 * @description Add a labeled Icon Button to the `suffix` slot of a Tabs Item Group and handle its click to close the tab. Use arrow keys to focus a tab, then Tab to reach its actions.
 */
export const ItemGroupAction = {
  render: () =>
    html` <nve-tabs behavior-select>
        <nve-tabs-item id="workspace-overview" selected>Overview</nve-tabs-item>
        <nve-tabs-item-group id="workspace-experiment">
          <nve-tabs-item>Experiment</nve-tabs-item>
          <nve-icon-button id="close-experiment" slot="suffix" icon-name="cancel" size="sm" container="flat" aria-label="Close experiment"></nve-icon-button>
        </nve-tabs-item-group>
      </nve-tabs>
      <script type="module">
        const overview = document.querySelector('#workspace-overview');
        document.querySelector('#close-experiment').addEventListener('click', () => {
          document.querySelector('#workspace-experiment').remove();
          overview.selected = true;
          overview.focus();
        });
      </script>`
};

/**
 * @summary Open a tab's actions menu from a suffix button without selecting the tab.
 * @description Add an Icon Button to open a Dropdown beside the tab strip.
 */
export const ItemGroupMenu = {
  render: () =>
    html` <nve-tabs behavior-select>
        <nve-tabs-item selected>Overview</nve-tabs-item>
        <nve-tabs-item-group>
          <nve-tabs-item>Experiment</nve-tabs-item>
          <nve-icon-button
            slot="suffix"
            icon-name="more-actions"
            size="sm"
            container="flat"
            aria-label="Experiment actions"
            aria-haspopup="menu"
            popovertarget="experiment-actions"></nve-icon-button>
        </nve-tabs-item-group>
      </nve-tabs>
      <nve-dropdown id="experiment-actions">
        <nve-menu>
          <nve-menu-item>Rename</nve-menu-item>
          <nve-menu-item>Duplicate</nve-menu-item>
        </nve-menu>
      </nve-dropdown>`
};
