// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import '@nvidia-elements/core/drag-handle/define.js';
import { Grid } from '../grid.js';
import { DraggableGridRowController } from './controller.js';

Grid.controllers.register('draggable-rows', {
  isEnabled: host => host.draggableRows,
  attach: host => {
    new DraggableGridRowController(host);
  }
});
