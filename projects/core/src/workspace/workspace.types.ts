// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { WorkspacePanel } from './panel/panel.js';

export type WorkspaceNode = WorkspaceGroup | WorkspaceSplit;

export interface WorkspaceGroup {
  type: 'group';
  panels: string[];
  active: string;
}

export interface WorkspaceSplit {
  type: 'split';
  axis: 'horizontal' | 'vertical';
  weights: number[];
  children: WorkspaceNode[];
}

export interface WorkspaceLayout {
  version: 1;
  root: WorkspaceNode | null;
  closed: string[];
}

export type WorkspaceSide = 'left' | 'right' | 'top' | 'bottom';

/** A placement supplied on the invoker's `placement` property for `--place`.
 * Source defaults to one panel; `group` carries its entire current group, including closed members.
 * An arrangement target identifies the enclosing split of the target panel, before source removal.
 */
export type WorkspacePlacement = { source?: 'panel' | 'group' } & (
  | { operation: 'split'; target: string; position: WorkspaceSide }
  | { operation: 'join'; target: string; index?: number }
  | { operation: 'reorder'; target: string; position: 'before' | 'after' }
  | { operation: 'insert'; scope: 'arrangement'; target: string; position: WorkspaceSide }
  | { operation: 'insert'; scope: 'workspace'; position: WorkspaceSide }
);

export interface WorkspaceAnimationOptions {
  readonly duration?: number;
}

/** Identifies the supplied panel for a Workspace `close-request` or `close` event. */
export interface WorkspaceCloseDetail {
  readonly panel: WorkspacePanel;
}

/** Inputs shared by panel command queries and command sources. */
export interface WorkspacePanelCommandContext {
  /** Accepts the command source's value. Panel queries use their own identity instead. */
  readonly value?: string | null;
  readonly placement?: WorkspacePlacement;
}

/** Command source inputs when addressing a workspace rather than a panel. */
export interface WorkspaceCommandContext extends WorkspacePanelCommandContext {
  /** ID of a supplied panel, matching the invoking control's value. */
  readonly value?: string | null;
}

export interface WorkspaceCommandSource extends HTMLElement, WorkspaceCommandContext {
  disabled?: boolean;
  readOnly?: boolean;
}

export type WorkspaceCommandEvent = Event & { command?: string; source?: WorkspaceCommandSource | null };
