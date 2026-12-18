Build a runnable browser demo using the public `@nvidia-elements/scene` APIs from this checkout for all 3D rendering. Put the demo code and fixtures in a new directory under `projects/scene/demos/`. Use deterministic generated data or local assets so evaluators can run the demo offline after installing the workspace dependencies. Make the opening view show the full scene, with controls that make the test cases easy to reproduce.

Include the launch command, the browser and viewport used for verification, and the observed result for each check. Capture a screenshot of the running demo if WebGPU is available.

Look up the APIs in the [Scene README](projects/scene/README.md), [Scene API docs](projects/site/src/docs/scene/), and [package exports](projects/scene/package.json).

Use the `nve` CLI and Elements skill for other non-scene APIs and pattern examples.

## Cold-storage rover telemetry

Build a cold-storage aisle with shelving, loading bays, a moving survey rover, and a live 65,536-point scan. Compose the rover, its offset sensor, and their annotations with named frames. Keep the scan's points in sensor-local coordinates while the rover and sensor turn. Show a world-space breadcrumb trail and provide both a rover-follow view and a fixed overhead view.

Generate telemetry at 10 Hz. Each accepted snapshot includes the rover pose, sensor pose, scan edits, and the next trail sample. Use a reusable packed point buffer and publish only the ranges changed by that tick. Bound the trail to the latest 300 samples. Provide controls to pause, advance one snapshot, and replay a short out-of-order delivery sequence.

- In a 10-second run after initialization, keep 65,536 active points and publish at most 256 changed point records per accepted tick. Report the observed point count and the largest publication total for one tick. After 350 accepted ticks, verify that the trail contains the latest 300 samples.
- Deliver sequence numbers 20, 22, and 21 in that order. The rover, sensor, scan, and trail must finish at the state for 22 together. Make all three snapshots visually distinct so a stale update is easy to spot.
- Pause and switch camera modes. Verify that the world trail stays fixed, the scan remains anchored to the sensor, and resuming continues from the paused state.
