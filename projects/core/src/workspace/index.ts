// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

export * from './workspace.js';

export * from './panel/panel.js';

export * from './panel-header/panel-header.js';
export * from './panel-content/panel-content.js';
export * from './panel-footer/panel-footer.js';

/** @public */
export type {
  WorkspaceAnimationOptions,
  WorkspaceCloseDetail,
  WorkspacePanelCommandContext,
  WorkspaceCommandContext,
  WorkspaceCommandSource,
  WorkspaceGroup,
  WorkspaceLayout,
  WorkspaceNode,
  WorkspacePlacement,
  WorkspaceSide,
  WorkspaceSplit
} from './workspace.types.js';
