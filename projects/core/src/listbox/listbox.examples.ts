// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';

import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/icon/define.js';
import '@nvidia-elements/core/listbox/define.js';

export default {
  title: 'Elements/Listbox',
  component: 'nve-listbox'
};

/**
 * @summary Choose an autonomous vehicle simulation profile by comparing scenario coverage and estimated run time.
 */
export const Default = {
  render: () => html`
    <nve-listbox style="max-width: 460px">
      <label for="simulation-profile">Simulation profile</label>
      <select id="simulation-profile" name="simulation-profile" size="3">
        <option value="intersection-smoke">
          <span nve-text="label semibold">Intersection smoke test</span>
          <span nve-text="body muted">Check unprotected turns and pedestrian yielding in daylight.</span>
          <span nve-text="body muted">12 scenarios · Est. 4 min</span>
        </option>
        <option value="urban-regression" selected>
          <span nve-text="label semibold">Urban regression</span>
          <span nve-text="body muted">Cover occluded crosswalks, late merges, and stopped traffic.</span>
          <span nve-text="body muted">96 scenarios · Est. 35 min</span>
        </option>
        <option value="low-visibility">
          <span nve-text="label semibold">Low-visibility sweep</span>
          <span nve-text="body muted">Vary rain, fog, and headlight glare across the same routes.</span>
          <span nve-text="body muted">144 scenarios · Est. 70 min</span>
        </option>
      </select>
    </nve-listbox>
  `
};

/**
 * @summary Choose camera views to review a warehouse robot's approach and fork alignment during a pallet pickup.
 */
export const Multiple = {
  render: () => html`
    <nve-listbox style="max-width: 460px">
      <label for="replay-cameras">Replay camera views</label>
      <select id="replay-cameras" name="replay-cameras" multiple>
        <option value="front" selected>
          <span nve-text="label semibold">Front stereo cameras</span>
          <span nve-text="body muted">Review the approach to the pallet and crossings ahead.</span>
          <span nve-text="body muted">1280 × 720 per camera · 30 fps</span>
        </option>
        <option value="rear">
          <span nve-text="label semibold">Rear camera</span>
          <span nve-text="body muted">Check aisle clearance as the robot backs away from the rack.</span>
          <span nve-text="body muted">1920 × 1080 · 30 fps</span>
        </option>
        <option value="fork" selected>
          <span nve-text="label semibold">Fork camera</span>
          <span nve-text="body muted">Inspect tine alignment as the forks enter the pallet openings.</span>
          <span nve-text="body muted">640 × 480 · 60 fps</span>
        </option>
      </select>
    </nve-listbox>
  `
};

/**
 * @summary Choose sensor streams and navigation logs to review together when replaying a warehouse robot run.
 * @tags test-case
 */
export const Optgroup = {
  render: () => html`
    <nve-listbox style="max-width: 460px">
      <label for="replay-streams">Robot replay streams</label>
      <select id="replay-streams" name="replay-streams" multiple>
        <optgroup label="Sensor streams">
          <option value="stereo-video" selected>
            <span nve-text="label semibold">Front stereo cameras</span>
            <span nve-text="body muted">Review what the robot saw near pallets and pedestrian crossings.</span>
            <span nve-text="body muted">1280 × 720 per camera · 30 fps</span>
          </option>
          <option value="lidar">
            <span nve-text="label semibold">LiDAR point clouds</span>
            <span nve-text="body muted">Check aisle clearance and obstacle detections.</span>
            <span nve-text="body muted">128 beams · 10 Hz</span>
          </option>
        </optgroup>
        <optgroup label="Navigation logs">
          <option value="localization">
            <span nve-text="label semibold">Localization trace</span>
            <span nve-text="body muted">Inspect position and heading uncertainty near rows of storage racks.</span>
            <span nve-text="body muted">Map-relative pose · 20 Hz</span>
          </option>
          <option value="planner" selected>
            <span nve-text="label semibold">Local planner trace</span>
            <span nve-text="body muted">Review candidate paths and stop reasons near blocked aisles.</span>
            <span nve-text="body muted">Planned paths at 10 Hz · Stop reasons on change</span>
          </option>
        </optgroup>
      </select>
    </nve-listbox>
  `
};

/**
 * @summary Compare segments of a forklift replay side by side to find the moment to inspect.
 * @tags test-case
 */
export const VerticalInline = {
  render: () => html`
    <nve-listbox layout="vertical-inline">
      <label for="replay-segment">Replay segment</label>
      <select id="replay-segment" name="replay-segment" size="3">
        <option value="approach">
          <span nve-text="label semibold">Rack approach</span>
          <span nve-text="body muted">Check alignment as the forklift enters the bay.</span>
          <span nve-text="body muted">00:00–00:18</span>
        </option>
        <option value="pickup" selected>
          <span nve-text="label semibold">Pallet pickup</span>
          <span nve-text="body muted">Inspect tine entry and lift clearance.</span>
          <span nve-text="body muted">00:18–00:41</span>
        </option>
        <option value="exit">
          <span nve-text="label semibold">Aisle exit</span>
          <span nve-text="body muted">Review clearance as the load moves away.</span>
          <span nve-text="body muted">00:41–01:12</span>
        </option>
      </select>
    </nve-listbox>
  `
};

/**
 * @summary Listbox options can accept complex visual elements such as SVGs or images.
 */
export const Images = {
  render: () => html`
    <nve-listbox layout="vertical-inline" no-indicator style="max-width: 600px">
      <label for="shape">Shape</label>
      <select id="shape" name="shape" size="3" multiple>
        <option value="triangle" selected>
          <span nve-layout="column gap:md align:center">
            <svg aria-hidden="true" width="48" height="48" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="12 3 22 21 2 21"></polygon>
            </svg>
            <span nve-text="label">Triangle</span>
          </span>
        </option>
        <option value="square">
          <span nve-layout="column gap:md align:center">
            <svg aria-hidden="true" width="48" height="48" viewBox="0 0 24 24" fill="currentColor">
              <rect x="3" y="3" width="18" height="18"></rect>
            </svg>
            <span nve-text="label">Square</span>
          </span>
        </option>
        <option value="circle">
          <span nve-layout="column gap:md align:center">
            <svg aria-hidden="true" width="48" height="48" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="12" r="9"></circle>
            </svg>
            <span nve-text="label">Circle</span>
          </span>
        </option>
      </select>
    </nve-listbox>
  `
};

/**
 * @summary Choose a map view from compact cards. Set `no-indicator` to give the labels more space and show selection with an accent border.
 * @tags test-case
 */
export const NoIndicator = {
  render: () => html`
    <nve-listbox no-indicator layout="vertical-inline" style="max-inline-size: 600px">
      <label for="map-view">Map view</label>
      <select id="map-view" name="map-view" size="3">
        <option value="street" selected>
          <span nve-layout="column gap:md align:center">
            <nve-icon name="map" size="lg" aria-hidden="true"></nve-icon>
            <span nve-text="label">Street map</span>
          </span>
        </option>
        <option value="satellite">
          <span nve-layout="column gap:md align:center">
            <nve-icon name="globe-alt" size="lg" aria-hidden="true"></nve-icon>
            <span nve-text="label">Satellite</span>
          </span>
        </option>
        <option value="terrain">
          <span nve-layout="column gap:md align:center">
            <nve-icon name="layers" size="lg" aria-hidden="true"></nve-icon>
            <span nve-text="label">Terrain</span>
          </span>
        </option>
      </select>
    </nve-listbox>
  `
};

/**
 * @summary Submit the selected camera views to see the form data on the page and in the console. Use Reset to restore the initial selection.
 * @tags test-case
 */
export const Form = {
  render: () => html`
    <form id="listbox-demo-form" nve-layout="column gap:md align:horizontal-stretch" style="max-width: 600px">
      <nve-listbox layout="vertical-inline">
        <label for="listbox-demo-cameras">Camera views</label>
        <select id="listbox-demo-cameras" name="camera" multiple>
          <option value="front">
            <span nve-text="label">Front camera</span>
          </option>
          <option value="rear">
            <span nve-text="label">Rear camera</span>
          </option>
          <option value="fork">
            <span nve-text="label">Fork camera</span>
          </option>
        </select>
      </nve-listbox>
      <div nve-layout="row gap:xs">
        <nve-button type="reset">Reset</nve-button>
        <nve-button type="submit">Submit</nve-button>
      </div>
      <output for="listbox-demo-cameras" nve-text="body"></output>
    </form>
    <script type="module">
      const form = document.querySelector('#listbox-demo-form');
      const output = form.querySelector('output');

      form.addEventListener('submit', event => {
        event.preventDefault();
        const entries = Array.from(new FormData(form));
        console.log('Form data:', entries);
        output.value = JSON.stringify(entries);
      });
    </script>
  `
};
