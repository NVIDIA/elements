// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { html } from 'lit';
import '@nvidia-elements/core/button/define.js';
import '@nvidia-elements/core/toolbar/define.js';
import '@nvidia-elements/viewport/viewport/define.js';
import '@nvidia-elements/viewport/detailset/define.js';
import '@nvidia-elements/viewport/gridlines/define.js';
import '@nvidia-elements/viewport/minimap/define.js';
import '@nvidia-elements/viewport/zoom-range/define.js';

export default {
  title: 'Elements/Viewport/Detail',
  component: 'nve-viewport-detail'
};

/**
 * @summary Render the training topology from detail-level notifications when an application owns its presentation.
 */
export const Default = {
  render: () => html`
  <nve-viewport id="content-detail" behavior-pan behavior-zoom scale="0.18" style="height:420px">
    <nve-viewport-gridlines></nve-viewport-gridlines>
    <nve-viewport-detailset style="position:absolute;left:0;top:0;width:640px;height:400px">
      <nve-viewport-detail>
        <svg width="640" height="400" role="img" aria-label="Training topology" fill="currentColor">
          <defs>
            <radialGradient id="ct-core">
              <stop stop-color="var(--nve-ref-color-green-jade-400)"></stop>
              <stop offset="1" stop-color="var(--nve-ref-color-green-jade-800)"></stop>
            </radialGradient>
            <g id="ct-cluster">
              <circle r="70" fill="none" stroke="var(--nve-ref-color-green-jade-800)" data-ring stroke-width="8"></circle>
              <g data-workers display="none" fill="none" stroke="var(--nve-ref-border-color-emphasis)">
                <path d="M0 -60V60M-30 -52L30 52M-52 -30L52 30M-60 0H60M-52 30L52 -30M-30 52L30 -52"></path>
                <g stroke="var(--nve-ref-color-green-jade-800)" stroke-linecap="round">
                  <circle r="60" stroke-width="7" stroke-dasharray="0 31.416"></circle>
                  <circle r="39" stroke-width="5" stroke-dasharray="0 20.42"></circle>
                </g>
              </g>
              <circle r="15" data-core fill="var(--nve-ref-color-green-jade-600)"></circle>
            </g>
          </defs>
          <text x="320" y="64" text-anchor="middle" font-size="36">Training Topology</text>
          <path d="M110 200H530" stroke="var(--nve-ref-border-color-emphasis)" stroke-width="3"></path>
          <use href="#ct-cluster" x="110" y="200"></use>
          <use href="#ct-cluster" x="320" y="200"></use>
          <use href="#ct-cluster" x="530" y="200"></use>
          <g text-anchor="middle" data-labels display="none" font-size="24">
            <text x="110" y="344">Ingest</text><text x="320" y="344">Train</text><text x="530" y="344">Evaluate</text>
          </g>
        </svg>
      </nve-viewport-detail>
    </nve-viewport-detailset>
    <nve-toolbar slot="overlay" orientation="vertical" aria-label="Zoom controls" style="position:absolute;inset:var(--nve-ref-space-md) auto auto var(--nve-ref-space-md);width:fit-content">
      <nve-viewport-zoom-range commandfor="content-detail" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
    </nve-toolbar>
    <nve-viewport-minimap></nve-viewport-minimap>
  </nve-viewport>
  <script type="module">
    await Promise.all(['nve-viewport','nve-viewport-detail'].map(tag => customElements.whenDefined(tag)));
    const viewport = document.querySelector('#content-detail');
    const content = viewport.querySelector('nve-viewport-detail');
    function synchronize(event) {
      if (event && event.target !== content) return;
      if (!content.eligible) return;
      const overview = content.detailLevel === 'overview';
      const full = content.detailLevel === 'full';
      content.querySelector('[data-ring]').setAttribute('stroke-width', overview ? '8' : '4');
      content.querySelector('[data-core]').setAttribute('fill', full ? 'url(#ct-core)' : 'var(--nve-ref-color-green-jade-600)');
      content.querySelector('[data-workers]').setAttribute('display', full ? 'inline' : 'none');
      const labels = content.querySelector('[data-labels]');
      labels.setAttribute('display', overview ? 'none' : 'inline');
    }
    content.addEventListener('detail-level-change', synchronize);
    content.addEventListener('eligibility-change', synchronize);
    synchronize();
    await viewport.updateComplete;
    viewport.reveal({x:0,y:0,width:640,height:400}, {scale:0.18});
  </script>
  `
};

/**
 * @summary Pause signal drawing while its presentation is ineligible and resume the same canvas when it returns. Static previews serve lower detail levels.
 */
export const CooperativeActivity = {
  render: () => html`
  <div id="signal-example" nve-layout="column gap:md align:horizontal-stretch">
    <nve-toolbar aria-label="Signal navigation">
      <nve-button data-show>Show signal</nve-button><nve-button data-away>Move away</nve-button>
      <output slot="suffix" aria-live="off" style="white-space:nowrap">Paused · 0 frames</output>
    </nve-toolbar>
    <nve-viewport id="signal-viewport" behavior-pan behavior-zoom scale="0.18" style="height:420px">
      <nve-viewport-gridlines></nve-viewport-gridlines>
      <svg slot="overlay" width="0" height="0" aria-hidden="true">
        <defs><path id="signal-wave" d="M32 200q36-66 72 0t72 0 72 0 72 0 72 0 72 0 72 0 72 0" fill="none" stroke="currentColor"></path></defs>
      </svg>
      <nve-viewport-detailset style="position:absolute;left:0;top:0;width:640px;height:400px">
        <svg slot="overview" width="640" height="400" role="img" aria-label="Signal overview" fill="currentColor" stroke-width="8">
          <text x="320" y="64" text-anchor="middle" font-size="36">Signal Monitor</text>
          <use href="#signal-wave"></use>
        </svg>
        <svg slot="reduced" width="640" height="400" role="img" aria-label="Signal preview" fill="currentColor">
          <text x="320" y="64" text-anchor="middle" font-size="36">Signal Monitor</text>
          <use href="#signal-wave" stroke-width="4"></use>
        </svg>
        <nve-viewport-detail>
          <canvas width="640" height="400" role="img" aria-label="Training throughput"></canvas>
        </nve-viewport-detail>
      </nve-viewport-detailset>
      <nve-toolbar slot="overlay" orientation="vertical" aria-label="Zoom controls" style="position:absolute;inset:var(--nve-ref-space-md) auto auto var(--nve-ref-space-md);width:fit-content">
        <nve-viewport-zoom-range commandfor="signal-viewport" orientation="vertical" aria-label="Viewport zoom"></nve-viewport-zoom-range>
      </nve-toolbar>
    </nve-viewport>
  </div>
  <script type="module">
    await Promise.all(['nve-viewport','nve-viewport-detail'].map(tag => customElements.whenDefined(tag)));
    const example = document.querySelector('#signal-example');
    const viewport = example.querySelector('nve-viewport');
    const content = example.querySelector('nve-viewport-detail');
    const canvas = content.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const output = example.querySelector('output');
    const style = getComputedStyle(canvas);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0, frames = 0;
    function draw() {
      frame = 0;
      if (!content.eligible || !ctx) return;
      const phase = frames++ / 20;
      ctx.clearRect(0, 0, 640, 400);
      ctx.fillStyle = style.color;
      ctx.font = '36px ' + style.fontFamily;
      ctx.textAlign = 'center';
      ctx.fillText('Signal Monitor', 320, 64);
      ctx.strokeStyle = style.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= 576; x += 4) {
        const y = 200 - Math.sin(x / 144 * Math.PI * 2 + phase) * 33;
        ctx.lineTo(x + 32, y);
      }
      ctx.stroke();
      output.textContent = (still ? 'Static · reduced motion · ' : 'Drawing · ') + frames + ' frames';
      if (!still) frame = requestAnimationFrame(draw);
    }
    function sync() {
      if (content.eligible) { if (!frame) frame = requestAnimationFrame(draw); }
      else {
        cancelAnimationFrame(frame); frame = 0;
        output.textContent = 'Paused · ' + frames + ' frames';
      }
    }
    content.addEventListener('eligibility-change', sync);
    sync();
    example.querySelector('[data-show]').onclick = () => viewport.reveal({x:0,y:0,width:640,height:400}, {scale:1,animated:true});
    example.querySelector('[data-away]').onclick = () => viewport.animateTo({x:2400,y:1600}, {duration:400});
    await viewport.updateComplete;
    viewport.reveal({x:0,y:0,width:640,height:400}, {scale:0.18});
  </script>
  `
};
