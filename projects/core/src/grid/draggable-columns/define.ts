// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/drag-handle/define.js';
import { Grid } from '../grid.js';
import { DraggableGridColumnController } from './controller.js';

Grid.controllers.register('draggable-columns', {
  isEnabled: host => host.draggableColumns,
  attach: host => {
    new DraggableGridColumnController(host);
  }
});
