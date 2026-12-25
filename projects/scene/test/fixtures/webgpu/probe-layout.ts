// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export function installProbeLayout() {
  const style = new CSSStyleSheet();
  style.replaceSync(`
    html, body { margin: 0; background: black; }
    nve-scene { display: block; width: 640px; height: 480px; background: black; }
  `);
  document.adoptedStyleSheets.push(style);
}
