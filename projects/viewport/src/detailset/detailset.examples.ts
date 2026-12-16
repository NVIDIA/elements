// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';

import '@nvidia-elements/core/badge/define.js';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/checkbox/define.js';
import '@nvidia-elements/core/dropdown/define.js';
import '@nvidia-elements/core/input/define.js';
import '@nvidia-elements/core/toggletip/define.js';
import '@nvidia-elements/core/toolbar/define.js';
import '@nvidia-elements/viewport/viewport/define.js';
import '@nvidia-elements/viewport/detailset/define.js';
import '@nvidia-elements/viewport/gridlines/define.js';
import '@nvidia-elements/viewport/minimap/define.js';
import '@nvidia-elements/viewport/zoom-range/define.js';

export default {
  title: 'Elements/Viewport/DetailSet',
  component: 'nve-viewport-detailset'
};

/**
 * @summary Provide overview and reduced alternatives in named slots, with primary content for full detail and fallback. The detailset chooses among them as users zoom, without application event handling.
 */
export const Default = {
  render: () => html`
    <nve-viewport id="detailset-default" autofit fit-inset="24" behavior-pan behavior-zoom style="height:420px">
      <nve-viewport-gridlines></nve-viewport-gridlines>

      <nve-viewport-detailset style="width:900px;height:600px">
        <svg slot="overview" width="900" height="600" role="img" aria-label="Three shapes at overview detail">
          <circle cx="200" cy="400" r="100" fill="var(--nve-ref-color-green-jade-600)"></circle>
          <rect x="350" y="100" width="200" height="200" rx="50" fill="var(--nve-ref-color-blue-cobalt-600)"></rect>
          <path d="M700 290L810 400L700 510L590 400Z" fill="var(--nve-ref-color-purple-lavender-600)"></path>
        </svg>

        <svg slot="reduced" width="900" height="600" role="img" aria-label="Three shapes at reduced detail">
          <circle cx="200" cy="400" r="100" fill="var(--nve-ref-color-green-jade-600)"></circle>
          <rect x="350" y="100" width="200" height="200" rx="50" fill="var(--nve-ref-color-blue-cobalt-600)"></rect>
          <path d="M700 290L810 400L700 510L590 400Z" fill="var(--nve-ref-color-purple-lavender-600)"></path>
          <g fill="none" stroke-width="4">
            <g stroke="var(--nve-ref-color-green-jade-800)">
              <circle cx="200" cy="400" r="72"></circle>
            </g>
            <g stroke="var(--nve-ref-color-blue-cobalt-800)">
              <rect x="374" y="124" width="152" height="152" rx="28"></rect>
            </g>
            <g stroke="var(--nve-ref-color-purple-lavender-800)">
              <path d="M700 320L780 400L700 480L620 400Z"></path>
            </g>
          </g>
        </svg>

        <svg width="900" height="600" role="img" aria-label="Three shapes at full detail">
          <circle cx="200" cy="400" r="100" fill="var(--nve-ref-color-green-jade-600)"></circle>
          <rect x="350" y="100" width="200" height="200" rx="50" fill="var(--nve-ref-color-blue-cobalt-600)"></rect>
          <path d="M700 290L810 400L700 510L590 400Z" fill="var(--nve-ref-color-purple-lavender-600)"></path>
          <g fill="none" stroke-width="4">
            <g stroke="var(--nve-ref-color-green-jade-800)">
              <circle cx="200" cy="400" r="72"></circle>
              <circle cx="200" cy="400" r="36"></circle>
              <path d="M200 328V472M128 400H272"></path>
            </g>
            <g stroke="var(--nve-ref-color-blue-cobalt-800)">
              <rect x="374" y="124" width="152" height="152" rx="28"></rect>
              <path d="M424 124V276M474 124V276M374 174H526M374 224H526"></path>
            </g>
            <g stroke="var(--nve-ref-color-purple-lavender-800)">
              <path d="M700 320L780 400L700 480L620 400ZM700 320V480M620 400H780"></path>
            </g>
          </g>
        </svg>
      </nve-viewport-detailset>

      <nve-toolbar
        slot="overlay"
        orientation="vertical"
        aria-label="Viewport zoom controls"
        style="position:absolute;inset-block-start:var(--nve-ref-space-md);inset-inline-start:var(--nve-ref-space-md);width:fit-content">
        <nve-viewport-zoom-range commandfor="detailset-default" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
      </nve-toolbar>
      <nve-viewport-minimap></nve-viewport-minimap>
    </nve-viewport>
  `
};

/**
 * @summary Slot `overview` and `reduced` alternatives alongside primary content. Set their detail-level boundaries with `overview-threshold` and `reduced-threshold`.
 */
export const Thresholds = {
  render: () => html`
    <nve-viewport id="detailset-thresholds" autofit fit-inset="24" behavior-pan behavior-zoom style="height:420px">
      <nve-viewport-gridlines></nve-viewport-gridlines>

      <nve-viewport-detailset overview-threshold="0.4" reduced-threshold="0.6" style="width:900px;height:680px">
        <svg slot="overview" width="900" height="680" role="img" aria-label="Three shapes at overview detail">
          <text x="450" y="100" text-anchor="middle" fill="currentColor" font-size="48">Overview</text>
          <g transform="translate(0 80)">
            <circle cx="200" cy="400" r="100" fill="var(--nve-ref-color-green-jade-600)"></circle>
            <rect x="350" y="100" width="200" height="200" rx="50" fill="var(--nve-ref-color-blue-cobalt-600)"></rect>
            <path d="M700 290L810 400L700 510L590 400Z" fill="var(--nve-ref-color-purple-lavender-600)"></path>
          </g>
        </svg>

        <svg slot="reduced" width="900" height="680" role="img" aria-label="Three shapes at reduced detail">
          <text x="450" y="100" text-anchor="middle" fill="currentColor" font-size="48">Reduced</text>
          <g transform="translate(0 80)">
            <circle cx="200" cy="400" r="100" fill="var(--nve-ref-color-green-jade-600)"></circle>
            <rect x="350" y="100" width="200" height="200" rx="50" fill="var(--nve-ref-color-blue-cobalt-600)"></rect>
            <path d="M700 290L810 400L700 510L590 400Z" fill="var(--nve-ref-color-purple-lavender-600)"></path>
            <g fill="none" stroke-width="4">
              <g stroke="var(--nve-ref-color-green-jade-800)">
                <circle cx="200" cy="400" r="72"></circle>
              </g>
              <g stroke="var(--nve-ref-color-blue-cobalt-800)">
                <rect x="374" y="124" width="152" height="152" rx="28"></rect>
              </g>
              <g stroke="var(--nve-ref-color-purple-lavender-800)">
                <path d="M700 320L780 400L700 480L620 400Z"></path>
              </g>
            </g>
          </g>
        </svg>

        <svg width="900" height="680" role="img" aria-label="Three shapes at full detail">
          <text x="450" y="100" text-anchor="middle" fill="currentColor" font-size="48">Full</text>
          <g transform="translate(0 80)">
            <circle cx="200" cy="400" r="100" fill="var(--nve-ref-color-green-jade-600)"></circle>
            <rect x="350" y="100" width="200" height="200" rx="50" fill="var(--nve-ref-color-blue-cobalt-600)"></rect>
            <path d="M700 290L810 400L700 510L590 400Z" fill="var(--nve-ref-color-purple-lavender-600)"></path>
            <g fill="none" stroke-width="4">
              <g stroke="var(--nve-ref-color-green-jade-800)">
                <circle cx="200" cy="400" r="72"></circle>
                <circle cx="200" cy="400" r="36"></circle>
                <path d="M200 328V472M128 400H272"></path>
              </g>
              <g stroke="var(--nve-ref-color-blue-cobalt-800)">
                <rect x="374" y="124" width="152" height="152" rx="28"></rect>
                <path d="M424 124V276M474 124V276M374 174H526M374 224H526"></path>
              </g>
              <g stroke="var(--nve-ref-color-purple-lavender-800)">
                <path d="M700 320L780 400L700 480L620 400ZM700 320V480M620 400H780"></path>
              </g>
            </g>
          </g>
        </svg>
      </nve-viewport-detailset>

      <nve-toolbar
        slot="overlay"
        orientation="vertical"
        aria-label="Viewport zoom controls"
        style="position:absolute;inset-block-start:var(--nve-ref-space-md);inset-inline-start:var(--nve-ref-space-md);width:fit-content">
        <nve-viewport-zoom-range commandfor="detailset-thresholds" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
      </nve-toolbar>
      <nve-viewport-minimap></nve-viewport-minimap>
    </nve-viewport>
  `
};

/**
 * @summary Render a single primary representation with application logic. On `detail-level-change`, render its content at the requested `detailLevel`.
 */
export const ApplicationRendering = {
  render: () => html`
    <nve-viewport id="detailset-application" autofit fit-inset="24" behavior-pan behavior-zoom style="height:420px">
      <nve-viewport-gridlines></nve-viewport-gridlines>
      <nve-viewport-detailset style="width:640px;height:400px">
        <nve-viewport-detail id="topology-detail">
          <svg id="topology" data-detail="overview" width="640" height="400" role="img" aria-label="Training topology" fill="var(--nve-sys-text-color)">
            <style>
              #topology {
                &[data-detail='overview'] {
                  .clusters {
                    stroke-width: 8;
                  }
                  .labels {
                    display: none;
                  }
                }
                &[data-detail='full'] .clusters {
                  fill: url(#ct-core);
                }
                &:not([data-detail='full']) .workers {
                  display: none;
                }
              }
            </style>
            <defs>
              <radialGradient id="ct-core">
                <stop stop-color="var(--nve-ref-color-green-jade-400)"></stop>
                <stop offset="1" stop-color="var(--nve-ref-color-green-jade-800)"></stop>
              </radialGradient>
              <g id="ct-cluster">
                <circle r="70" fill="none" stroke="var(--nve-ref-color-green-jade-800)"></circle>
                <circle r="15"></circle>
              </g>
              <g id="ct-workers" fill="none" stroke="var(--nve-ref-border-color-emphasis)">
                <path d="M0-60V60M-30-52L30 52M-52-30L52 30M-60 0H60M-52 30L52-30M-30 52L30-52" stroke-width="1"></path>
                <g stroke="var(--nve-ref-color-green-jade-800)" stroke-linecap="round">
                  <circle r="60" stroke-width="7" stroke-dasharray="0 31.416"></circle>
                  <circle r="39" stroke-width="5" stroke-dasharray="0 20.420"></circle>
                </g>
              </g>
            </defs>
            <text x="320" y="64" text-anchor="middle" font-size="36">Training Topology</text>
            <path d="M110 200H530" stroke="var(--nve-ref-border-color-emphasis)" stroke-width="3"></path>
            <g class="workers">
              <use href="#ct-workers" x="110" y="200"></use>
              <use href="#ct-workers" x="320" y="200"></use>
              <use href="#ct-workers" x="530" y="200"></use>
            </g>
            <g class="clusters" fill="var(--nve-ref-color-green-jade-600)" stroke-width="4">
              <use href="#ct-cluster" x="110" y="200"></use>
              <use href="#ct-cluster" x="320" y="200"></use>
              <use href="#ct-cluster" x="530" y="200"></use>
            </g>
            <g text-anchor="middle" class="labels" font-size="24">
              <text x="110" y="344">Ingest</text>
              <text x="320" y="344">Train</text>
              <text x="530" y="344">Evaluate</text>
            </g>
          </svg>
        </nve-viewport-detail>
      </nve-viewport-detailset>
      <nve-toolbar
        slot="overlay"
        orientation="vertical"
        aria-label="Viewport zoom controls"
        style="position:absolute;inset-block-start:var(--nve-ref-space-md);inset-inline-start:var(--nve-ref-space-md);width:fit-content">
        <nve-viewport-zoom-range commandfor="detailset-application" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
      </nve-toolbar>
      <nve-viewport-minimap></nve-viewport-minimap>
    </nve-viewport>
    <script type="module">
      await customElements.whenDefined('nve-viewport-detail');
      const detail = document.querySelector('#topology-detail');
      const diagram = detail.querySelector('svg');

      function renderDetail() {
        diagram.dataset.detail = detail.detailLevel;
      }

      detail.addEventListener('detail-level-change', renderDetail);
      renderDetail();
    </script>
  `
};

/**
 * @summary Run application work only for content in view and chosen at the current zoom level. Read `eligible` initially and after `eligibility-change`.
 */
export const Eligibility = {
  render: () => html`
    <div id="signal-example" nve-layout="column gap:md align:horizontal-stretch" style="height:520px;--signal-color:var(--nve-ref-color-blue-cobalt-1000)">
      <nve-toolbar aria-label="Signal navigation">
        <nve-button data-show>Show signal</nve-button><nve-button data-away>Move away</nve-button>
        <output slot="suffix" aria-live="off" style="white-space:nowrap">Paused · 0 frames</output>
      </nve-toolbar>
      <nve-viewport id="signal-viewport" autofit fit-inset="24" behavior-pan behavior-zoom style="flex:1;--min-height:0">
        <nve-viewport-gridlines></nve-viewport-gridlines>
        <nve-viewport-detailset style="width:640px;height:400px">
          <svg slot="reduced" width="640" height="400" role="img" aria-label="Signal preview" fill="currentColor">
            <text x="320" y="64" text-anchor="middle" font-size="36">Signal Monitor</text>
            <path d="M32 200q36-66 72 0t72 0 72 0 72 0 72 0 72 0 72 0 72 0" fill="none" stroke="var(--signal-color)" stroke-width="4"></path>
          </svg>

          <nve-viewport-detail>
            <canvas width="640" height="400" role="img" aria-label="Training throughput"></canvas>
          </nve-viewport-detail>
        </nve-viewport-detailset>
        <nve-toolbar
          slot="overlay"
          orientation="vertical"
          aria-label="Zoom controls"
          style="position:absolute;inset:var(--nve-ref-space-md) auto auto var(--nve-ref-space-md);width:fit-content">
          <nve-viewport-zoom-range commandfor="signal-viewport" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
        </nve-toolbar>
      </nve-viewport>
    </div>
    <script type="module">
      await customElements.whenDefined('nve-viewport-detail');
      const example = document.querySelector('#signal-example');
      const viewport = example.querySelector('nve-viewport');
      const detail = example.querySelector('nve-viewport-detail');
      const canvas = detail.querySelector('canvas');
      const context = canvas.getContext('2d');
      const output = example.querySelector('output');
      const style = getComputedStyle(canvas);
      const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      let animationFrame = 0;
      let drawnFrames = 0;

      function drawFrame() {
        animationFrame = 0;
        if (!detail.eligible || !context) return;
        const phase = drawnFrames++ / 20;
        context.clearRect(0, 0, 640, 400);
        context.fillStyle = style.color;
        context.font = '36px ' + style.fontFamily;
        context.textAlign = 'center';
        context.fillText('Signal Monitor', 320, 64);
        context.strokeStyle = style.getPropertyValue('--signal-color');
        context.lineWidth = 2;
        context.beginPath();
        for (let x = 0; x <= 576; x += 4) {
          const y = 200 - Math.sin((x / 144) * Math.PI * 2 + phase) * 33;
          context.lineTo(x + 32, y);
        }
        context.stroke();
        output.textContent = (reducedMotion ? 'Static · reduced motion · ' : 'Drawing · ') + drawnFrames + ' frames';
        if (!reducedMotion) {
          animationFrame = requestAnimationFrame(drawFrame);
        }
      }

      function updateDrawing() {
        if (detail.eligible) {
          if (!animationFrame) {
            animationFrame = requestAnimationFrame(drawFrame);
          }
        } else {
          cancelAnimationFrame(animationFrame);
          animationFrame = 0;
          output.textContent = 'Paused · ' + drawnFrames + ' frames';
        }
      }

      detail.addEventListener('eligibility-change', updateDrawing);
      updateDrawing();

      example.querySelector('[data-show]').onclick = () => {
        viewport.fitContents({ animated: true });
      };
      example.querySelector('[data-away]').onclick = () => {
        viewport.animateTo({ x: 2400, y: 1600 }, { duration: 400 });
      };
    </script>
  `
};

/**
 * @summary Runs live signals only when their full-detail content is eligible. Zoom and pan through 196 monitors to compare eligible content with the full grid.
 * @description The eligible count tracks detail sets whose primary live content is eligible, rather than every visible static preview.
 * @tags test-case
 */
export const EligibilityGrid = {
  render: () => html`
    <div id="signal-grid-example" nve-layout="column gap:md align:horizontal-stretch" style="--signal-color:var(--nve-ref-color-blue-cobalt-1000)">
      <nve-toolbar content="wrap" aria-label="Signal grid navigation">
        <nve-button data-show-all>Show all</nve-button>
        <nve-button data-focus-center>Focus center</nve-button>
        <span slot="suffix" nve-text="body sm">Eligible Full Detail Sets: <output data-eligible-count aria-live="off">0 / 196</output></span>
        <span slot="suffix" data-motion-status nve-text="body sm muted"></span>
      </nve-toolbar>
      <nve-viewport id="signal-grid-viewport" fit-inset="24" behavior-pan behavior-zoom style="height:520px">
        <nve-viewport-gridlines></nve-viewport-gridlines>
        <nve-toolbar
          slot="overlay"
          orientation="vertical"
          aria-label="Zoom controls"
          style="position:absolute;inset:var(--nve-ref-space-md) auto auto var(--nve-ref-space-md);width:fit-content">
          <nve-viewport-zoom-range commandfor="signal-grid-viewport" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
        </nve-toolbar>
        <nve-viewport-minimap></nve-viewport-minimap>
      </nve-viewport>
    </div>
    <script type="module">
      await Promise.all(['nve-viewport', 'nve-viewport-detail'].map(tag => customElements.whenDefined(tag)));
      const example = document.querySelector('#signal-grid-example');
      const viewport = example.querySelector('nve-viewport');
      const eligibleCount = example.querySelector('[data-eligible-count]');
      const style = getComputedStyle(example);
      const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const gridSize = 14;
      const monitorCount = gridSize * gridSize;
      const monitors = [];
      const eligibleMonitors = new Set();
      let animationFrame = 0;

      example.querySelector('[data-motion-status]').textContent = reducedMotion ? 'Reduced motion · static' : '';

      function drawMonitor(monitor, time, color, signalColor) {
        const { context, index } = monitor;
        context.clearRect(0, 0, 240, 160);
        context.fillStyle = color;
        context.fillText('Signal ' + (index + 1), 120, 30);
        context.strokeStyle = signalColor;
        context.beginPath();
        for (let x = 0; x <= 208; x += 4) {
          const y = 98 - Math.sin((x / 208) * Math.PI * 6 + time / 500 + index / 5) * 24;
          context.lineTo(x + 16, y);
        }
        context.stroke();
      }

      function drawFrame(time) {
        animationFrame = 0;
        if (!example.isConnected) return;

        const color = style.color;
        const signalColor = style.getPropertyValue('--signal-color');
        if (!reducedMotion) {
          for (const monitor of eligibleMonitors) {
            drawMonitor(monitor, time, color, signalColor);
          }
        }
        if (!reducedMotion && eligibleMonitors.size) {
          animationFrame = requestAnimationFrame(drawFrame);
        }
      }

      for (let index = 0; index < monitorCount; index++) {
        const x = (index % gridSize) * 264;
        const y = Math.floor(index / gridSize) * 184;
        const detailSet = document.createElement('nve-viewport-detailset');
        detailSet.overviewThreshold = 0.4;
        detailSet.reducedThreshold = 0.6;
        detailSet.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:240px;height:160px';
        detailSet.innerHTML = \`
          <svg slot="overview" width="240" height="160" role="img" aria-label="Signal overview" fill="var(--signal-color)">
            <text x="120" y="80" dy="0.35em" text-anchor="middle" font-size="72" font-weight="400"></text>
          </svg>

          <svg slot="reduced" width="240" height="160" role="img" aria-label="Signal preview" fill="currentColor">
            <text x="120" y="30" text-anchor="middle" font-size="18"></text>
            <path d="M16 98q17.33-48 34.67 0t34.67 0 34.67 0 34.67 0 34.67 0 34.65 0" fill="none" stroke="var(--signal-color)" stroke-width="3"></path>
          </svg>

          <nve-viewport-detail>
            <canvas width="240" height="160" role="img" aria-label="Signal"></canvas>
          </nve-viewport-detail>
        \`;

        const label = 'Signal ' + (index + 1);
        const overview = detailSet.querySelector('[slot=overview]');
        overview.setAttribute('aria-label', label + ' overview');
        overview.querySelector('text').textContent = index + 1;

        const preview = detailSet.querySelector('[slot=reduced]');
        preview.setAttribute('aria-label', label + ' preview');
        preview.querySelector('text').textContent = label;

        const detail = detailSet.querySelector('nve-viewport-detail');
        const canvas = detail.querySelector('canvas');
        canvas.setAttribute('aria-label', label);
        const context = canvas.getContext('2d');
        context.font = '18px ' + style.fontFamily;
        context.textAlign = 'center';
        context.lineWidth = 3;

        const monitor = { detail, context, index, x, y };
        monitors.push(monitor);

        function updateEligibility() {
          if (detail.eligible === eligibleMonitors.has(monitor)) return;

          if (detail.eligible) {
            eligibleMonitors.add(monitor);
            if (reducedMotion) {
              drawMonitor(monitor, 0, style.color, style.getPropertyValue('--signal-color'));
            }
          } else {
            eligibleMonitors.delete(monitor);
          }
          eligibleCount.textContent = eligibleMonitors.size + ' / ' + monitorCount;

          if (!animationFrame) {
            animationFrame = requestAnimationFrame(drawFrame);
          }
        }

        detail.addEventListener('eligibility-change', updateEligibility);
        updateEligibility();

        viewport.append(detailSet);
      }

      example.querySelector('[data-show-all]').onclick = () => {
        viewport.fitContents({ animated: true });
      };
      example.querySelector('[data-focus-center]').onclick = () => {
        const centerIndex = Math.floor(gridSize / 2);
        const center = monitors[centerIndex * gridSize + centerIndex];
        viewport.reveal({ x: center.x, y: center.y, width: 240, height: 160 }, { scale: 1, animated: true });
      };

      await viewport.updateComplete;
      await Promise.all(monitors.map(monitor => monitor.detail.parentElement.updateComplete));
      viewport.fitContents();
    </script>
  `
};

/**
 * @summary Preserve input values as users zoom between representations. Place forms and controls in the primary slot.
 */
export const InteractiveContent = {
  render: () => html`
    <nve-viewport id="detailset-interactive" autofit fit-inset="32" behavior-pan behavior-zoom style="height:420px">
      <nve-viewport-gridlines></nve-viewport-gridlines>

      <nve-viewport-detailset overview-threshold="0.35" style="width:640px;height:400px">
        <svg slot="overview" width="640" height="400" role="img" aria-label="Inference service icon">
          <text x="32" y="58" font-size="36" fill="currentColor">Inference Service</text>
          <rect x="232" y="128" width="176" height="176" rx="32" fill="none" stroke="var(--nve-ref-color-green-jade-800)" stroke-width="8"></rect>
          <path d="M176 216H264L292 168L332 264L360 216H464" fill="none" stroke="var(--nve-ref-color-green-jade-600)" stroke-width="10"></path>
        </svg>

        <svg slot="reduced" width="640" height="400" role="img" aria-label="Healthy inference service summary" fill="currentColor">
          <text x="32" y="58" font-size="36">Inference Service</text>
          <g font-size="14" fill="var(--nve-sys-text-muted-color)">
            <text x="32" y="96">p95 latency</text>
            <text x="232" y="96">Replicas</text>
            <text x="432" y="96">Requests / sec</text>
          </g>
          <g font-size="24">
            <text x="32" y="122">42 ms</text>
            <text x="232" y="122">3</text>
            <text x="432" y="122">864</text>
          </g>
          <path
            d="M0 52L72 40L144 46L216 20L288 30L360 16L432 26L504 8L576 18"
            transform="translate(32 149)"
            fill="none"
            stroke="var(--nve-ref-color-green-jade-800)"
            stroke-width="3"></path>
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
            <path
              d="M0 52L72 40L144 46L216 20L288 30L360 16L432 26L504 8L576 18"
              fill="none"
              stroke="var(--nve-ref-color-green-jade-800)"
              stroke-width="3"></path>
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
            <p nve-text="body sm muted">Edit a value, then zoom out and back.</p>
          </div>
        </form>
      </nve-viewport-detailset>

      <nve-toolbar
        slot="overlay"
        orientation="vertical"
        aria-label="Viewport zoom controls"
        style="position:absolute;inset-block-start:var(--nve-ref-space-md);inset-inline-start:var(--nve-ref-space-md);width:fit-content">
        <nve-viewport-zoom-range commandfor="detailset-interactive" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
      </nve-toolbar>
      <nve-viewport-minimap></nve-viewport-minimap>
    </nve-viewport>
  `
};

/**
 * @summary Explore how interactive content behaves as detail levels change. Edit service settings and open popovers while navigating the viewport.
 * @tags test-case
 */
export const InteractiveServices = {
  render: () => html`
    <nve-viewport id="interactive-services" autofit fit-inset="24" behavior-pan behavior-zoom style="height:500px">
      <nve-viewport-gridlines></nve-viewport-gridlines>

      <nve-viewport-detailset style="left:0;top:0;width:300px;height:280px">
        <div slot="overview" nve-layout="column full gap:md align:center">
          <p nve-text="heading lg">Inference</p>
          <nve-badge status="running">Healthy</nve-badge>
        </div>
        <div slot="reduced" nve-layout="column gap:md pad:lg">
          <h3 nve-text="heading sm">Inference service</h3>
          <nve-badge status="running">Healthy</nve-badge>
        </div>
        <div nve-layout="column full gap:md pad:lg">
          <h3 nve-text="heading sm">Inference service</h3>
          <nve-badge status="running">Healthy</nve-badge>
          <nve-input>
            <label>Deployment alias</label>
            <input name="alias" value="research-model" />
          </nve-input>
          <nve-button type="button" popovertarget="interactive-services-settings">Service settings</nve-button>
        </div>
      </nve-viewport-detailset>

      <nve-viewport-detailset style="left:324px;top:0;width:300px;height:280px">
        <div slot="overview" nve-layout="column full gap:md align:center">
          <p nve-text="heading lg">Vision</p>
          <nve-badge status="running">Healthy</nve-badge>
        </div>
        <div slot="reduced" nve-layout="column gap:md pad:lg">
          <h3 nve-text="heading sm">Vision service</h3>
          <nve-badge status="running">Healthy</nve-badge>
        </div>
        <div nve-layout="column full gap:md pad:lg">
          <h3 nve-text="heading sm">Vision service</h3>
          <nve-badge status="running">Healthy</nve-badge>
          <nve-input>
            <label>Replicas</label>
            <input type="number" name="replicas" min="1" max="12" value="3" />
          </nve-input>
          <nve-button type="button" popovertarget="interactive-services-timeout">Timeout settings</nve-button>
        </div>
      </nve-viewport-detailset>

      <nve-toolbar
        slot="overlay"
        orientation="vertical"
        aria-label="Viewport zoom controls"
        style="position:absolute;inset-block-start:var(--nve-ref-space-md);inset-inline-start:var(--nve-ref-space-md);width:fit-content">
        <nve-viewport-zoom-range commandfor="interactive-services" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
      </nve-toolbar>
      <nve-viewport-minimap></nve-viewport-minimap>
    </nve-viewport>

    <nve-dropdown id="interactive-services-settings" aria-label="Inference service settings">
      <nve-checkbox>
        <label>Request logging</label>
        <input type="checkbox" name="request-logging" checked />
      </nve-checkbox>
    </nve-dropdown>
    <nve-toggletip id="interactive-services-timeout" closable aria-label="Vision service timeout">
      <nve-input>
        <label>Timeout (seconds)</label>
        <input type="number" name="timeout" min="1" value="30" />
      </nve-input>
    </nve-toggletip>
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
