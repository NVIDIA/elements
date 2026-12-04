// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import '@nvidia-elements/core/badge/define.js';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/input/define.js';
import '@nvidia-elements/core/toolbar/define.js';
import '@nvidia-elements/viewport/viewport/define.js';
import '@nvidia-elements/viewport/detailset/define.js';
import '@nvidia-elements/viewport/gridlines/define.js';
import '@nvidia-elements/viewport/minimap/define.js';
import '@nvidia-elements/viewport/zoom-range/define.js';

export default {
  title: 'Elements/Viewport/Detailset',
  component: 'nve-viewport-detailset'
};

/**
 * @summary Keep topology landmarks in place while replacing coarse geometry with labels and detailed worker connections as users zoom.
 */
export const Default = {
  render: () => html`
    <nve-viewport id="detailset-default" behavior-pan behavior-zoom scale="0.18" style="height:420px">
      <nve-viewport-gridlines></nve-viewport-gridlines>
      <svg slot="overlay" width="0" height="0" aria-hidden="true">
        <defs>
          <radialGradient id="ad-core"><stop stop-color="var(--nve-ref-color-green-jade-400)"></stop><stop offset="1" stop-color="var(--nve-ref-color-green-jade-800)"></stop></radialGradient>
          <g id="ad-base">
            <path d="M110 200H530" fill="none" stroke="var(--nve-ref-border-color-emphasis)" stroke-width="3"></path>
            <g fill="none"><circle cx="110" cy="200" r="70"></circle><circle cx="320" cy="200" r="70"></circle><circle cx="530" cy="200" r="70"></circle></g>
            <g stroke="none"><circle cx="110" cy="200" r="15"></circle><circle cx="320" cy="200" r="15"></circle><circle cx="530" cy="200" r="15"></circle></g>
          </g>
          <g id="ad-labels" text-anchor="middle"><text x="110" y="344">Ingest</text><text x="320" y="344">Train</text><text x="530" y="344">Evaluate</text></g>
          <g id="ad-fine" fill="none">
            <path d="M0-18V-60M9-15.6L30-52M15.6-9L52-30M18 0H60M15.6 9L52 30M9 15.6L30 52M0 18V60M-9 15.6L-30 52M-15.6 9L-52 30M-18 0H-60M-15.6-9L-52-30M-9-15.6L-30-52" stroke="var(--nve-ref-border-color-emphasis)" stroke-width="1"></path>
            <g stroke-linecap="round"><circle r="60" stroke-width="7" stroke-dasharray="0 31.416"></circle><circle r="39" stroke-width="5" stroke-dasharray="0 20.420"></circle></g>
          </g>
        </defs>
      </svg>
      <nve-viewport-detailset style="position:absolute;left:0;top:0;width:640px;height:400px">
        <svg slot="overview" width="640" height="400" text-anchor="middle"
          role="img" aria-label="Topology overview" font-size="36" fill="var(--nve-sys-text-color)" color="var(--nve-ref-color-green-jade-800)">
          <text x="320" y="64">Training Topology</text>
          <use href="#ad-base" fill="var(--nve-ref-color-green-jade-600)" stroke="currentColor" stroke-width="8"></use>
        </svg>

        <svg slot="reduced" width="640" height="400" text-anchor="middle"
          role="img" aria-label="Topology reduced" font-size="36" fill="var(--nve-sys-text-color)" color="var(--nve-ref-color-green-jade-800)">
          <text x="320" y="64">Training Topology</text>
          <use href="#ad-base" fill="var(--nve-ref-color-green-jade-600)" stroke="currentColor" stroke-width="4"></use>
          <use href="#ad-labels" font-size="24"></use>
        </svg>

        <svg width="640" height="400" text-anchor="middle"
          role="img" aria-label="Topology full" font-size="36" fill="var(--nve-sys-text-color)" color="var(--nve-ref-color-green-jade-800)">
          <text x="320" y="64">Training Topology</text>
          <use href="#ad-base" fill="url(#ad-core)" stroke="currentColor" stroke-width="4"></use>
          <g stroke="currentColor"><use href="#ad-fine" transform="translate(110 200)"></use><use href="#ad-fine" transform="translate(320 200)"></use><use href="#ad-fine" transform="translate(530 200)"></use></g>
          <use href="#ad-labels" font-size="24"></use>
        </svg>
      </nve-viewport-detailset>

      <nve-toolbar slot="overlay" orientation="vertical" aria-label="Viewport zoom controls"
        style="position:absolute;inset-block-start:var(--nve-ref-space-md);inset-inline-start:var(--nve-ref-space-md);width:fit-content">
        <nve-viewport-zoom-range commandfor="detailset-default" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
      </nve-toolbar>
      <nve-viewport-minimap></nve-viewport-minimap>
    </nve-viewport>
    <script type="module">
      await customElements.whenDefined('nve-viewport');
      const viewport = document.querySelector('#detailset-default');
      await viewport.updateComplete;
      viewport.reveal({x:0,y:0,width:640,height:400}, {scale:0.18});
    </script>
  `
};

/**
 * @summary Change the camera-scale boundaries for the same topology when a content class needs different detail thresholds.
 */
export const Thresholds = {
  render: () => html`
    <nve-viewport id="detailset-thresholds" behavior-pan behavior-zoom scale="0.18" style="height:420px">
      <nve-viewport-gridlines></nve-viewport-gridlines>
      <svg slot="overlay" width="0" height="0" aria-hidden="true">
        <defs>
          <radialGradient id="at-core"><stop stop-color="var(--nve-ref-color-green-jade-400)"></stop><stop offset="1" stop-color="var(--nve-ref-color-green-jade-800)"></stop></radialGradient>
          <g id="at-base">
            <path d="M110 200H530" fill="none" stroke="var(--nve-ref-border-color-emphasis)" stroke-width="3"></path>
            <g fill="none"><circle cx="110" cy="200" r="70"></circle><circle cx="320" cy="200" r="70"></circle><circle cx="530" cy="200" r="70"></circle></g>
            <g stroke="none"><circle cx="110" cy="200" r="15"></circle><circle cx="320" cy="200" r="15"></circle><circle cx="530" cy="200" r="15"></circle></g>
          </g>
          <g id="at-labels" text-anchor="middle"><text x="110" y="344">Ingest</text><text x="320" y="344">Train</text><text x="530" y="344">Evaluate</text></g>
          <g id="at-fine" fill="none">
            <path d="M0-18V-60M9-15.6L30-52M15.6-9L52-30M18 0H60M15.6 9L52 30M9 15.6L30 52M0 18V60M-9 15.6L-30 52M-15.6 9L-52 30M-18 0H-60M-15.6-9L-52-30M-9-15.6L-30-52" stroke="var(--nve-ref-border-color-emphasis)" stroke-width="1"></path>
            <g stroke-linecap="round"><circle r="60" stroke-width="7" stroke-dasharray="0 31.416"></circle><circle r="39" stroke-width="5" stroke-dasharray="0 20.420"></circle></g>
          </g>
        </defs>
      </svg>
      <nve-viewport-detailset thresholds="0.4 0.8" style="position:absolute;left:0;top:0;width:640px;height:400px">
        <svg slot="overview" width="640" height="400" text-anchor="middle"
          role="img" aria-label="Topology overview" font-size="36" fill="var(--nve-sys-text-color)" color="var(--nve-ref-color-green-jade-800)">
          <text x="320" y="64">Training Topology</text>
          <use href="#at-base" fill="var(--nve-ref-color-green-jade-600)" stroke="currentColor" stroke-width="8"></use>
        </svg>

        <svg slot="reduced" width="640" height="400" text-anchor="middle"
          role="img" aria-label="Topology reduced" font-size="36" fill="var(--nve-sys-text-color)" color="var(--nve-ref-color-green-jade-800)">
          <text x="320" y="64">Training Topology</text>
          <use href="#at-base" fill="var(--nve-ref-color-green-jade-600)" stroke="currentColor" stroke-width="4"></use>
          <use href="#at-labels" font-size="24"></use>
        </svg>

        <svg width="640" height="400" text-anchor="middle"
          role="img" aria-label="Topology full" font-size="36" fill="var(--nve-sys-text-color)" color="var(--nve-ref-color-green-jade-800)">
          <text x="320" y="64">Training Topology</text>
          <use href="#at-base" fill="url(#at-core)" stroke="currentColor" stroke-width="4"></use>
          <g stroke="currentColor"><use href="#at-fine" transform="translate(110 200)"></use><use href="#at-fine" transform="translate(320 200)"></use><use href="#at-fine" transform="translate(530 200)"></use></g>
          <use href="#at-labels" font-size="24"></use>
        </svg>
      </nve-viewport-detailset>

      <nve-toolbar slot="overlay" orientation="vertical" aria-label="Viewport zoom controls"
        style="position:absolute;inset-block-start:var(--nve-ref-space-md);inset-inline-start:var(--nve-ref-space-md);width:fit-content">
        <nve-viewport-zoom-range commandfor="detailset-thresholds" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
      </nve-toolbar>
      <nve-viewport-minimap></nve-viewport-minimap>
    </nve-viewport>
    <script type="module">
      await customElements.whenDefined('nve-viewport');
      const viewport = document.querySelector('#detailset-thresholds');
      await viewport.updateComplete;
      viewport.reveal({x:0,y:0,width:640,height:400}, {scale:0.18});
    </script>
  `
};

/**
 * @summary Match the surrounding layout with inset, flat, or full container framing while keeping the content and dimensions unchanged.
 */
export const Container = {
  render: () => html`
    <nve-viewport id="detailset-container" autofit fit-inset="48" behavior-pan behavior-zoom style="height:420px">
      <nve-viewport-gridlines></nve-viewport-gridlines>

      <nve-viewport-detailset container="inset" style="left:0;top:0;width:280px;height:240px">
        <div nve-layout="row align:center full">
          <p nve-text="heading lg">Inset</p>
        </div>
      </nve-viewport-detailset>

      <nve-viewport-detailset container="flat" style="left:320px;top:0;width:280px;height:240px">
        <div nve-layout="row align:center full">
          <p nve-text="heading lg">Flat</p>
        </div>
      </nve-viewport-detailset>

      <nve-viewport-detailset container="full" style="left:640px;top:0;width:280px;height:240px">
        <div nve-layout="row align:center full">
          <p nve-text="heading lg">Full</p>
        </div>
      </nve-viewport-detailset>
    </nve-viewport>
  `
};

/**
 * @summary Keep a service editor available while a field has focus. Zoom out after editing to switch representations without losing input values.
 */
export const InteractiveContent = {
  render: () => html`
    <nve-viewport id="detailset-interactive" behavior-pan behavior-zoom scale="0.18" style="height:420px">
      <nve-viewport-gridlines></nve-viewport-gridlines>

      <nve-viewport-detailset thresholds="0.35 0.5" style="position:absolute;left:0;top:0;width:640px;height:400px">
        <svg slot="overview" width="640" height="400" role="img" aria-label="Inference service icon">
          <text x="32" y="58" font-size="36" fill="currentColor">Inference Service</text>
          <rect x="232" y="128" width="176" height="176" rx="32" fill="none"
            stroke="var(--nve-ref-color-green-jade-800)" stroke-width="8"></rect>
          <path d="M176 216H264L292 168L332 264L360 216H464" fill="none"
            stroke="var(--nve-ref-color-green-jade-600)" stroke-width="10"></path>
        </svg>

        <svg slot="reduced" width="640" height="400" role="img" aria-label="Healthy inference service summary" fill="currentColor">
          <text x="32" y="58" font-size="36">Inference Service</text>
          <g font-size="14" fill="var(--nve-sys-text-muted-color)">
            <text x="32" y="96">p95 latency</text><text x="232" y="96">Replicas</text><text x="432" y="96">Requests / sec</text>
          </g>
          <g font-size="24">
            <text x="32" y="122">42 ms</text><text x="232" y="122">3</text><text x="432" y="122">864</text>
          </g>
          <path d="M0 52L72 40L144 46L216 20L288 30L360 16L432 26L504 8L576 18"
            transform="translate(32 149)" fill="none" stroke="var(--nve-ref-color-green-jade-800)" stroke-width="3"></path>
        </svg>

        <form nve-layout="column full pad:xl align:space-between">
          <div nve-layout="row align:space-between align:vertical-center">
            <h2 nve-text="display sm">Inference Service</h2>
            <nve-badge status="running">Healthy</nve-badge>
          </div>
          <dl nve-text="body" nve-layout="grid gap:lg span-items:4">
            <div nve-layout="column gap:xs"><dt nve-text="label muted">p95 latency</dt><dd nve-text="heading xl">42 ms</dd></div>
            <div nve-layout="column gap:xs"><dt nve-text="label muted">Replicas</dt><dd nve-text="heading xl">3</dd></div>
            <div nve-layout="column gap:xs"><dt nve-text="label muted">Requests / sec</dt><dd nve-text="heading xl">864</dd></div>
          </dl>
          <svg width="576" height="80" role="img" aria-label="Service latency">
            <path d="M0 52L72 40L144 46L216 20L288 30L360 16L432 26L504 8L576 18"
              fill="none" stroke="var(--nve-ref-color-green-jade-800)" stroke-width="3"></path>
          </svg>
          <div nve-layout="row gap:md">
            <nve-input style="flex:1">
              <label>Deployment alias</label>
              <input value="research-model" />
            </nve-input>
            <nve-input style="width:144px">
              <label>Replicas</label>
              <input type="number" min="1" max="12" value="3" />
            </nve-input>
          </div>
          <div nve-layout="row gap:md align:vertical-center">
            <nve-button type="reset">Reset</nve-button>
            <p nve-text="body sm muted">Zoom with the wheel while editing.</p>
          </div>
        </form>
      </nve-viewport-detailset>

      <nve-toolbar slot="overlay" orientation="vertical" aria-label="Viewport zoom controls"
        style="position:absolute;inset-block-start:var(--nve-ref-space-md);inset-inline-start:var(--nve-ref-space-md);width:fit-content">
        <nve-viewport-zoom-range commandfor="detailset-interactive" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
      </nve-toolbar>
      <nve-viewport-minimap></nve-viewport-minimap>
    </nve-viewport>
    <script type="module">
      await customElements.whenDefined('nve-viewport');
      const viewport = document.querySelector('#detailset-interactive');
      await viewport.updateComplete;
      viewport.fitContents({scale:0.18});
    </script>
  `
};
