// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

const clamp = value => Math.max(0, Math.min(1, value));

function pointInDemo(demo, element, x = 0.5, y = 0.5) {
  const bounds = demo.getBoundingClientRect();
  const scale = bounds.width / demo.offsetWidth;
  const box = element.getBoundingClientRect();
  return [(box.left + box.width * x - bounds.left) / scale, (box.top + box.height * y - bounds.top) / scale];
}

function movePointer(demo, [x, y], opacity, pressure) {
  const cursor = demo.querySelector('.cursor');
  cursor.hidden = !opacity;
  cursor.style.opacity = opacity;
  cursor.style.setProperty('--press', pressure * 0.45);
  cursor.style.transform = `translate(${x}px, ${y}px) scale(${1.08 - pressure * 0.22})`;
}

function showSelection(demo, choices) {
  const select = demo.querySelector('select');
  const options = [...select.options];
  const last = choices.length * 2;
  Object.defineProperty(demo, 'gesture', {
    set(step = 0) {
      const clicks = Math.floor((step + 0.5) / 2);
      const selected = new Set([0]);
      for (const index of choices.slice(0, clicks)) {
        if (!select.multiple) selected.clear();
        if (selected.has(index)) selected.delete(index);
        else selected.add(index);
      }
      options.forEach((option, i) => {
        option.selected = selected.has(i);
      });
      const i = Math.min(Math.floor(step / 2), choices.length - 1);
      const [x, y] = pointInDemo(demo, options[choices[i]], 0.81);
      const from = i ? pointInDemo(demo, options[choices[i - 1]])[1] : y + 45;
      const phase = step - i * 2;
      const exit = clamp(step - last);
      const press = Math.sin(Math.PI * clamp(phase - 1));
      movePointer(demo, [x + exit * 26, from + (y - from) * clamp(phase) + exit * 14], clamp(step * 3) - exit, press);
    }
  });
}

// The browser's drag image lives outside page screenshots. Crop the actual grid
// at the source bounds so the recording carries the same cells under the pointer.
function makeStrip(grid, parent, x, y, width, height) {
  const strip = document.createElement('div');
  strip.className = 'strip';
  strip.inert = true;
  const preview = document.createElement('div');
  preview.className = 'preview';
  const copy = grid.cloneNode(true);
  copy.removeAttribute('id');
  copy.removeAttribute('draggable-rows');
  copy.removeAttribute('draggable-columns');
  preview.style.cssText = `width:${grid.offsetWidth}px; left:${-x}px; top:${-y}px`;
  strip.style.cssText = `width:${width}px; height:${height}px`;
  preview.append(copy);
  strip.append(preview);
  parent.append(strip);
  return strip;
}

function makePreview(demo, grid, items, horizontal) {
  const [left, top] = pointInDemo(demo, grid, 0, 0);
  const [x, y] = pointInDemo(demo, items.at(-1), 0, 0);
  const [firstX, firstY] = pointInDemo(demo, items[0], 0, 0);
  const width = horizontal ? items.at(-1).offsetWidth : grid.offsetWidth;
  const height = horizontal ? grid.offsetHeight : items.at(-1).offsetHeight;
  const lift = makeStrip(grid, demo, x - left, y - top, width, height);
  lift.classList.add('lift');
  const slide = document.createElement('div');
  slide.className = 'slide';
  slide.style.cssText = `left:${firstX}px; top:${firstY}px; width:${x - firstX + width}px; height:${y - firstY + height}px`;
  demo.append(slide);
  const rest = makeStrip(
    grid,
    slide,
    firstX - left,
    firstY - top,
    horizontal ? x - firstX : width,
    horizontal ? height : y - firstY
  );
  return (step, dx, dy) => {
    const shift = clamp((step - 2.36) / 0.62);
    const settle = shift * shift * (3 - 2 * shift);
    const raised = clamp(step - 1) * (1 - clamp(step - 3));
    lift.hidden = step <= 1 || step >= 4;
    slide.hidden = step < 1.5 || step >= 4;
    lift.style.transform = `translate(${x + dx}px, ${y + dy}px)`;
    lift.style.opacity = clamp((step - 1) * 3);
    lift.style.setProperty('--raised', raised * 100 + '%');
    rest.style.transform = horizontal ? `translateX(${width * settle}px)` : `translateY(${height * settle}px)`;
  };
}

function setupGrid(demo, horizontal) {
  const grid = demo.querySelector('nve-grid');
  const items = [...grid.querySelectorAll(horizontal ? 'nve-grid-column' : 'nve-grid-row')];
  const groups = horizontal
    ? [...grid.querySelectorAll('nve-grid-header, nve-grid-row')].map(row => [...row.children])
    : [items];
  const handle = items.at(-1).querySelector('nve-drag-handle');
  const result = demo.querySelector('.result');
  const initial = result.textContent;
  const transfer = new DataTransfer();
  let moved = false;
  let preview;
  let dragging = false;
  // The virtual clock drives the settling motion instead of a scoped view transition.
  grid.startViewTransition = undefined;
  grid.addEventListener('draggable-drop', ({ detail }) => {
    for (const group of groups) group[detail.targetIndex].before(group[detail.sourceIndex]);
    moved = true;
    result.textContent = horizontal ? 'GPU counts moved with the header' : 'Camera replay runs next';
  });

  function drag(target, type, x, y) {
    const box = demo.getBoundingClientRect();
    const scale = box.width / demo.offsetWidth;
    target.dispatchEvent(
      new DragEvent(type, {
        dataTransfer: transfer,
        bubbles: true,
        composed: true,
        cancelable: true,
        clientX: box.left + x * scale,
        clientY: box.top + y * scale
      })
    );
  }

  function updateDrag(step, x, y, px, py) {
    if (step >= 1.5 && !dragging && !moved) {
      drag(handle, 'dragstart', x, y);
      dragging = true;
    }
    if (!dragging) return;
    if (step >= 2) {
      const index = Math.round((items.length - 1) * (1 - clamp(step - 2)));
      drag(handle, 'drag', px, py);
      // Aim the drop with the leading edge of the lifted column. Its handle is on the trailing side.
      const targetX = horizontal ? px - (x - pointInDemo(demo, items.at(-1), 0)[0]) : px;
      drag(items[index], 'dragover', targetX, py);
      if (step >= 3) drag(items[index], 'drop', targetX, py - 2);
    }
    if (step < 1.5 || step >= 3) {
      drag(handle, 'dragend', px, py);
      dragging = false;
    }
  }

  function play(step = 0) {
    if (step < 3 && moved) {
      for (const group of groups) group.at(-2).after(group.at(-1));
      result.textContent = initial;
      moved = false;
    }
    if (!step && !preview) return;
    preview ??= makePreview(demo, grid, items, horizontal);
    const handles = grid.querySelectorAll('nve-drag-handle');
    const [x, y] = pointInDemo(demo, handles[handles.length - 1]);
    const [endX, endY] = pointInDemo(demo, handles[0]);
    const travel = clamp(step - 2);
    const lift = clamp(step - 1) * (1 - clamp(step - 3));
    const arc = Math.sin(Math.PI * travel);
    const dx = (endX - x) * travel + (horizontal ? 0 : 8 * lift + 5 * arc);
    const dy = (endY - y) * travel - (horizontal ? 10 * lift + 5 * arc : 6 * lift);
    const exit = clamp(step - 4);
    movePointer(
      demo,
      [x + dx + (horizontal ? -55 : 55) * (1 - clamp(step)) + 24 * exit, y + dy + 24 * (1 - clamp(step)) + 24 * exit],
      clamp(step * 3) - exit,
      lift
    );
    preview(step, dx, dy);
    updateDrag(step, x, y, x + dx, y + dy);
  }
  Object.defineProperty(demo, 'gesture', { set: play });
}

function showPreviews(demo) {
  const group = demo.querySelector('nve-dropdown-group');
  const cursor = demo.querySelector('.cursor');
  const path = [...demo.querySelectorAll('[interestfor], #png')];
  let hovered;

  // Native popovers sit above the page. Keep the pointer above each new submenu.
  group.addEventListener('open', () => {
    cursor.hidePopover();
    cursor.showPopover();
  });

  function hover(target) {
    if (hovered === target) return;
    // Dispatching pointer events opens the actual menu but doesn't set CSS :hover.
    cursor.style.setProperty('--item-width', target.offsetWidth + 'px');
    cursor.style.setProperty('--item-height', target.offsetHeight + 'px');
    const mouse = { pointerType: 'mouse' };
    hovered?.dispatchEvent(new PointerEvent('pointerleave', mouse));
    target.dispatchEvent(new PointerEvent('pointerover', { ...mouse, bubbles: true }));
    target.dispatchEvent(new PointerEvent('pointerenter', mouse));
    hovered = target;
  }

  function location(item) {
    const box = item.getBoundingClientRect();
    return [box.left + box.width * 0.7, box.top + box.height * 0.55];
  }

  function play(step = 0) {
    if (!step || step >= 5) {
      group.close();
      cursor.hidePopover();
      hovered = undefined;
      return;
    }
    if (!cursor.matches(':popover-open')) cursor.showPopover();
    const index = Math.min(Math.ceil(step) - 1, path.length - 1);
    const target = path[index];
    const [x, y] = location(target);
    const [startX, startY] = index ? location(path[index - 1]) : [x + 90, y + 64];
    const t = clamp(step - index);
    const scale = cursor.currentCSSZoom;
    const px = (startX + (x - startX) * t) / scale;
    const py = (startY + (y - startY) * t) / scale;
    movePointer(demo, [px, py], clamp(step * 3) - clamp(step - 4), 0);
    cursor.style.setProperty('--hover', t === 1 ? '0.23' : '0');
    if (t === 1) hover(target);
  }
  Object.defineProperty(demo, 'gesture', { set: play });
}

setupGrid(document.querySelector('#rows'), false);
setupGrid(document.querySelector('#columns'), true);
showSelection(document.querySelector('#single'), [1, 2]);
showSelection(document.querySelector('#multi'), [1, 2, 1]);
showPreviews(document.querySelector('#export'));
