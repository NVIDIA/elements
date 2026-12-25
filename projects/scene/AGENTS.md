# Scene performance verification

For changes to rendering, buffer publication, scheduling, camera updates, or picking, run the following
from `projects/scene`. See [Development](DEVELOPMENT.md#verify-playback-performance) for the workload and exit codes.

1. Before changing Scene, run `mise exec -- pnpm run webgpu:perf -- capture`. Keep this baseline through all iterations.
2. Run `mise exec -- pnpm run test:node` and `mise exec -- pnpm run test:webgpu`. Keep timing checks out of hosted CI.
3. On an idle machine connected to AC power with native WebGPU, set `WEBGPU_TEST_POWER_STATE=AC`. Use
   `mise exec -- pnpm run webgpu:perf -- quick` while iterating and `mise exec -- pnpm run webgpu:perf -- verify`
   before claiming a performance improvement. If an approved reference exists, run `reference` to check cumulative drift.
4. Report the build hashes, hardware, workload sizes, paired results, missed targets, and report paths.
   Explain any missing baseline, unavailable hardware, or inconclusive measurement. Preserve failed runs.
   Only promote a reference with explicit approval.

Keep instrumentation in the test harness. Check both output correctness and performance when changing the workload.
When changing interaction timing or investigating conflicting camera, pick, seek, or scrub results, run
`mise exec -- pnpm run webgpu:perf -- calibrate` on AC power. Report both
[identical-build results and synthetic slowdowns](DEVELOPMENT.md#calibrate-interaction-measurements) for each interaction.
Keep the original capture for `verify`. Calibration uses the current build on both sides.
Use `mise exec -- pnpm run webgpu:perf -- diagnose` to investigate slow point cloud updates on AC power.
Keep the instrumented results separate from paired timing comparisons.
For changes to point cloud preparation, also run `quick --prepared` and `verify --prepared`.
For active count changes, use [variable point counts](DEVELOPMENT.md#compare-variable-point-counts).
Use `--variable` for changing scans and `--alternating` to isolate the capacity boundary.
Compare each scenario with and without `--prepared` and keep the fixed-size results separate.
Report the preparation cost, snapshot size, and number of synchronous fallbacks alongside release latency.
For label changes, also [compare label text updates](DEVELOPMENT.md#compare-label-text-updates) with
`mise exec -- pnpm run webgpu:perf -- labels`. Report missed updates and latency alongside storage writes and submissions.
For marker publication or upload changes, also [compare scattered updates](DEVELOPMENT.md#publish-scattered-marker-updates)
with `mise exec -- pnpm run webgpu:perf -- scattered`. Report CPU time, submission intervals, missed updates,
and upload traffic for each distribution. Keep the contiguous case as a control.
For arrows and repeated mesh instances, also [compare detection marker updates](DEVELOPMENT.md#compare-detection-marker-updates)
with `mise exec -- pnpm run webgpu:perf -- markers`. Check each edited field and confirm static geometry stays unchanged.
For line publication or storage changes, [compare trajectory updates](DEVELOPMENT.md#compare-trajectory-updates)
with `mise exec -- pnpm run webgpu:perf -- trajectories`. Report preparation and publication separately.
Check upload offsets, buffer reuse, and segment picks across count changes with `test:webgpu`.
