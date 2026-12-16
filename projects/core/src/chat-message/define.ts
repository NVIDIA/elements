// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import { ChatMessage } from '@nvidia-elements/core/chat-message';
import { define } from '@nvidia-elements/foundations/internal/define';

define(ChatMessage);

declare global {
  interface HTMLElementTagNameMap {
    'nve-chat-message': ChatMessage;
  }
}
