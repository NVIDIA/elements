// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import type { ReactiveElement } from 'lit';

interface ControllerRegistration<Host> {
  readonly isEnabled: (host: Host) => boolean;
  readonly attach: (host: Host) => void;
}

/** Creates a component-owned registry that installs optional Lit controllers on connected hosts. */
export function createControllerRegistry<Host extends ReactiveElement, Key extends string>() {
  const registrations = new Map<Key, ControllerRegistration<Host>>();
  const observedHosts = new WeakSet<Host>();
  const connectedHosts = new Set<Host>();

  return {
    register(key: Key, registration: ControllerRegistration<Host>) {
      if (registrations.has(key)) return;
      registrations.set(key, registration);
      for (const host of connectedHosts) host.requestUpdate();
    },

    observe(host: Host) {
      if (observedHosts.has(host)) return;
      observedHosts.add(host);
      let attached: Set<Key> | undefined;

      host.addController({
        hostConnected() {
          connectedHosts.add(host);
          if (registrations.size) host.requestUpdate();
        },
        hostDisconnected() {
          connectedHosts.delete(host);
        },
        hostUpdate() {
          if (!connectedHosts.has(host)) return;

          // Lit calls hostConnected immediately for controllers added to a connected element.
          // Attach during an update so Lit's connection loop doesn't call it again.
          for (const [key, registration] of registrations) {
            if (attached?.has(key) || !registration.isEnabled(host)) continue;
            registration.attach(host);
            (attached ??= new Set()).add(key);
          }
        }
      });
    }
  };
}
