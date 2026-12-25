# Development

| Command                      | Description                                 |
| ---------------------------- | ------------------------------------------- |
| `pnpm run build`             | Build the library                           |
| `pnpm run build:watch`       | Build the library in watch mode             |
| `pnpm run dev`               | Start development mode with file watching   |
| `pnpm run lint`              | Lint source files                           |
| `pnpm run lint:fix`          | Fix supported source lint errors            |
| `pnpm run lint:style`        | Lint component styles                       |
| `pnpm run typecheck`         | Check TypeScript source and type fixtures   |
| `pnpm run test`              | Run unit tests                              |
| `pnpm run test:watch`        | Run unit tests in watch mode                |
| `pnpm run test:axe`          | Run accessibility tests                     |
| `pnpm run test:bench`        | Run local benchmarks once                   |
| `pnpm run test:performance`  | Run sustained workloads on a native adapter |
| `pnpm run test:coverage`     | Run unit tests with coverage                |
| `pnpm run test:ssr`          | Run server-side rendering tests             |
| `pnpm run test:types`        | Type-check source, tests, and examples      |
| `pnpm run test:visual`       | Run visual regression tests                 |
| `pnpm run test:lighthouse`   | Run Lighthouse performance tests            |
| `pnpm run test:node`         | Check playback scoring and saved builds     |
| `pnpm run test:webgpu`       | Check external WebGPU call/resource budgets |
| `pnpm run webgpu:perf`       | Compare or diagnose native GPU playback     |
| `pnpm run webgpu:measure`    | Run three native timing passes per profile  |
| `pnpm run webgpu:diagnostic` | Capture an external DevTools trace          |
| `pnpm run webgpu:lifecycle`  | Check lifecycle memory and cleanup          |
| `pnpm run ci`                | Run the full CI pipeline                    |

Save a Vitest JSON report for the [shared benchmark comparison](../internals/vite/README.md#compare-benchmark-reports).

```shell
NODE_ENV=production mise exec -- pnpm run test:bench -- --reporter=json --outputFile=../../.metrics/scene.json
```

The shared `vitest.webgpu.ts` configuration runs the package-owned `*.test.webgpu.ts` suite against the production build. The native performance commands require a native Chromium WebGPU adapter. The native profile matrix uses headed Chromium. Each of its three runs warms up for five seconds and measures for 30 seconds. The mesh comparison warms up with three updates and records 15 updates per edit fraction. Record the host power state with `WEBGPU_TEST_POWER_STATE`. `WEBGPU_TEST_HEADLESS=1` is available on hosts whose headless Chromium exposes a native adapter; the runner rejects software adapters. The deterministic `test:webgpu` command uses software WebGPU because it checks API call and resource invariants rather than timing. Set `WEBGPU_TEST_EXECUTABLE_PATH` when the native Chrome or Chromium executable is outside a standard installation path.

Use `WEBGPU_TEST_WARMUP_MS`, `WEBGPU_TEST_DURATION_MS`, and `WEBGPU_TEST_RUNS` to adjust the native profile matrix. Other workloads define their own sampling schedules. Use `WEBGPU_TEST_TRACE_MS` for diagnostic capture and `WEBGPU_TEST_LIFECYCLE_LOOPS` for lifecycle testing.

## Performance test layout

Use `*.test.bench.ts` for individual operations and `*.test.performance.ts` for sustained workloads. For example, the [label benchmark](src/labels/labels.test.bench.ts) times text changes. The [label performance test](src/labels/labels.test.performance.ts) measures latency and missed edits across 10,000 labels. Run it on AC power with a native adapter.

```shell
WEBGPU_TEST_POWER_STATE=AC mise exec -- pnpm run test:performance -- src/labels/labels.test.performance.ts
```

Omit the file path for the full local suite. The [shared runner](../internals/vite/README.md#sustained-performance) saves raw samples and separate upload observations under `coverage/performance/runs/`. The native profile matrix and mesh comparison write their workload reports directly to `.webgpu/`. The `webgpu:measure` shortcut selects those two files. Use `webgpu:diagnostic` for tracing and `webgpu:lifecycle` for resource checks.

- [Browser fixtures](test/fixtures/playback/) export TypeScript operations. Vite collects their imports. [Snapshot comparisons](test/playback/builds.ts) load the same compiled fixtures against both saved builds. Use `webgpu:perf` for capture, paired comparisons, calibration, and explicit reference promotion. Keep captures, approved references, and paired reports under `.webgpu/perf/`.
- [WebGPU fixtures](test/fixtures/webgpu/) exercise production modules. The [workload](test/fixtures/webgpu/workload.ts) schedules updates. The [collector](test/fixtures/webgpu/measurements.ts) records the results. Use `test:webgpu` for deterministic correctness checks.
- Run `test` for browser unit tests, including the [profile registry](test/fixtures/webgpu/profiles.test.ts). Run `test:node` for the [Node.js tools](test/playback/). Hosted CI runs these checks and excludes native timing.

## WebGPU workload profiles

Define each workload once in [the profile registry](test/fixtures/webgpu/profiles.ts). Streaming profiles publish points and markers and request picks. Matrix profiles exercise specific features such as mesh updates or camera composition. The browser and the test suite use the same profile names, categories, device pixel ratios, and operation lists.

Omit the `profile` option to run `required`. An empty or unknown name fails during page initialization. Run `mise exec -- pnpm run test:webgpu` to confirm that each declared operation runs. This check verifies activity without enforcing native timing budgets.

## Publication benchmarks

Run the publication cases from the Scene project directory with the standard Chromium runner.

```shell
mise exec -- pnpm run test:bench -- src/points/points.test.bench.ts src/lines/lines.test.bench.ts src/labels/labels.test.bench.ts src/internal/layers/markers/publication.test.bench.ts src/internal/layers/mesh/processing.test.bench.ts --reporter=json --outputFile=.webgpu/cleanup-bench.json
```

These benchmarks measure CPU work on detached layers. Point preparation excludes the call to publish the prepared handle. Line benchmarks separate coordinate writes from publication. Marker benchmarks separate packed edits from the range publication strategies. Labels include text mutation and publication. Mesh updates include generated normals.

For short operations, Chromium can round individual samples to zero. Compare means and relative margins of error, then divide batch means by the number of operations in the batch. Check native playback for submission latency, frame pacing, upload traffic, and visible results.

The isolated workload and the Node.js scorer import `summarizeSamples` from `@internals/testing/performance`. It returns a sample count, nearest-rank p50, p95, p99, and maximum. Empty input returns zero for the count and `null` for the other values. Use `waitForAnimationFrames` from the same entry point to observe a specific number of browser callbacks. Use `await scene.renderComplete` to check a finished color frame.

## Verify playback performance

Run these commands from `projects/scene`. Capture the starting build **before editing**. A capture includes uncommitted changes. Capturing again changes the baseline for future comparisons. Each snapshot keeps its production JavaScript chunks under a SHA-256 hash in `.webgpu/perf/builds/`.

```shell
mise exec -- pnpm run webgpu:perf -- capture
```

After making a change, run both deterministic checks. CI runs these checks on every relevant change. The Node tests exercise scheduling, workload execution, saved builds, and scoring. The software WebGPU suite checks the upload budget, buffer reuse, camera movement, paused playback, and the final rendered state after two publications.

```shell
mise exec -- pnpm run test:node
mise exec -- pnpm run test:webgpu
```

For timing measurements, connect to AC power, close other workloads and keep the browser visible on one display. Set the power state to record the conditions you verified. The runner checks the native adapter, browser, host, viewport, and display refresh rate across each comparison. It rejects refresh changes above 5%.

```shell
export WEBGPU_TEST_POWER_STATE=AC
mise exec -- pnpm run webgpu:perf -- quick
mise exec -- pnpm run webgpu:perf -- verify
```

The runner loads both builds with the same current workload. Each size uses a seeded recording at 1280 × 720 and a device pixel ratio of 1. A player replaces one million or two million points at 10 Hz and changes 100
of 10,000 boxes at 30 Hz. It skips obsolete updates when behind. Each scheduled update has one period to reach a color submission. Skipped updates and late submissions both count as misses. Timing ends at CPU submission.
GPU completion and display presentation can occur later. Network access and decoding are outside the workload.

At one million points, the player also changes camera position and picks a known cube during playback. Picking includes the wait for the hit. After playback, it alternates between resident snapshots and measures recovery from the last request in each burst of four seeks. Screenshots, projected positions, and pick results check the rendered state. The two-million-point workload isolates playback.

| Mode                     | Pairs per size | Warmup | Playback | Camera moves | Picks | Seeks | Scrub bursts |
| ------------------------ | -------------: | -----: | -------: | -----------: | ----: | ----: | -----------: |
| `quick`                  |              1 |    2 s |      8 s |            5 |     5 |     4 |            2 |
| `verify` and `reference` |              3 |    5 s |     30 s |          300 |   300 |   200 |          200 |
| `calibrate` (1M only)    |          5 × 3 |    5 s |     30 s |          300 |   300 |   200 |          200 |

The table gives durations and sample counts per build in each pair. Quick interaction samples check correctness. Run a full comparison to assess a change.

During full playback the player schedules one camera move and one pick in each 100 ms window. The camera targets 25 ms into the window. The player starts waiting two refresh intervals before that target. From the second animation callback, it delays the move by 0%, 20%, 40%, 60%, or 80% of a refresh interval. Each direction visits all five offsets. Each window uses the original playback clock, so a late callback cannot shift later deadlines. Camera timing starts at the position change and ends at color submission.

The pick targets 75 ms into the window with offsets from −6.67 to +6.67 ms in steps of 3.33 ms. Pick timing runs from the call to the hit result. Before playback, the runner estimates refresh rate from the median of 121 frame intervals.

After the previous picks finish, the player lets the first animation frame pass. By the time that callback runs, the early offsets in its frame can already have passed. The player schedules each seek or scrub burst from the start of the next callback, using one of five offsets across the measured refresh interval. Both snapshots visit each offset equally often in full runs.

The wait precedes the timer. Seek timing starts at publication. Scrub timing starts immediately before the fourth publication. The player checks the new targets and the absence of stale targets after every submission. Compare builds within the same run. A change in request timing can shift the measured latency even on identical builds.

For each round's p95, the scorer keeps all samples, including stalls. It sorts latencies in ascending order and uses rank 285 of 300 for camera and pick, and rank 190 of 200 for seek and scrub. Older reports with fewer samples remain available for inspection. Run a new `verify` before promoting a build measured with the older workload.

### Prepare recorded point clouds ahead of playback

When the player already has the next decoded cloud, call `preparePlanar` between scheduled updates. The call validates and copies the data synchronously. It leaves the current frame visible and schedules no GPU work. The player controls when to publish, so Scene needs no second clock or frame queue.

Use a `PointBuffer` with enough capacity for the largest scan. Call `scheduleCloud` when the next frame arrives. Pass a deadline on the `performance.now()` clock. Call the returned function before seeking, rescheduling, or stopping.

```js
function scheduleCloud(layer, positions, colors, deadline) {
  layer.source.setCount(positions.length / 3);
  const prepared = layer.preparePlanar(positions, colors);
  const timer = setTimeout(() => {
    if (prepared) prepared.publish();
    else layer.publishPlanar(positions, colors);
  }, Math.max(0, deadline - performance.now()));
  return () => {
    clearTimeout(timer);
    prepared?.cancel();
  };
}
```

Pass three position floats and four color bytes per active point. Use typed array views for the active prefix when the decoder reuses larger arrays. Changing the source count leaves the last published scan visible. Canceling preparation leaves the source count as set by the player. Set it again for the next scan.

After successful preparation, the decoder can immediately reuse its arrays. If preparation returns `undefined`, retain the arrays until synchronous publication or cancellation. Preparation requires a nonempty active prefix, finite coordinates, and ordinary array buffers. All alpha values must equal 255 or all must be below 255. Use synchronous publication for other data and for sources with exposed record handles or mutable bytes.

Each new preparation with valid argument types, lengths, and storage supersedes the previous one, even if the new data needs synchronous publication. Changing the source, editing geometry, exposing mutable data, changing the count limit, or publishing through any layer sharing the source invalidates the handle. A stale or canceled handle returns `false` from `publish()`. Discard that frame. Feature IDs follow the existing publication rules and use the source mapping at publication time.

Each layer can keep one extra snapshot of 16 bytes per point of capacity, or 32 MB for two million points. Canceling a frame leaves that allocation available for reuse. Replacing the source releases it.

Run the following comparisons with the same power and display settings as the synchronous workload.

```shell
mise exec -- pnpm run webgpu:perf -- quick --prepared
mise exec -- pnpm run webgpu:perf -- verify --prepared
```

The player schedules preparation 50 ms before each cloud deadline on the playback clock. Older baselines use synchronous publication. The candidate must exercise preparation. Reports list both modes, preparation duration, canceled frames, fallback counts, and the extra snapshot size. Submission latency still starts at the scheduled release. The runner checks cancellation during a seek separately from timed seeks and scrubs. Omit `--prepared` to compare synchronous playback. Use `reference --prepared` to compare against an approved reference.

### Compare variable point counts

The [playback plan](PERFORMANCE.md#1-publish-variable-size-point-clouds) tracks variable counts separately from fixed playback. Both scenarios retain a capacity of two million points and the same box stream. Use one count option per run.

| Option          | Repeating active counts                       |
| --------------- | --------------------------------------------- |
| `--variable`    | 2,000,000 → 1,600,000 → 1,900,000 → 1,800,000 |
| `--alternating` | 2,000,000 → 1,999,999                         |

```shell
mise exec -- pnpm run webgpu:perf -- quick --variable
mise exec -- pnpm run webgpu:perf -- quick --variable --prepared
mise exec -- pnpm run webgpu:perf -- quick --alternating
mise exec -- pnpm run webgpu:perf -- quick --alternating --prepared
```

Replace `quick` with `verify` for three pairs or `reference` to check an approved build. Only a passing fixed-size verification can become a reference. The runner checks each scan's color, last active point, and absence of stale points before timing. An older build can fall back to synchronous publication when it cannot prepare a short scan. Check the preparation attempts, successes, shorter publications, cancellations, and fallbacks alongside release latency. The candidate must accept each preparation attempt and publish shorter prepared scans in each round.

### Run paired diagnostics

The label, cube, marker, and trajectory comparisons use the same [measurement loop](test/playback/profile-measure.ts). Each build runs first in a clean browser session for timing. A separate session repeats the warmup, resets the WebGPU observer, and records traffic before the final picking checks. Each workload defines its own sample counts and output checks. Only labels reset their text between warmup and measurement.

The [shared WebGPU runner](../internals/vite/README.md#compare-visible-webgpu-sessions) checks visibility and the environment in each session. Scene saves a row after both sessions succeed. Each round needs one baseline and one candidate with samples from both sessions for every profile. If a session fails, inspect the error and the completed rows in `results.json`. An interrupted write leaves the last complete JSON file in place.

### Compare label text updates

Use the same capture and native GPU setup as playback. Run this comparison after changing label publication, glyph generation, or label uploads.

```shell
WEBGPU_TEST_POWER_STATE=AC mise exec -- pnpm run webgpu:perf -- labels
```

Each of three pairs compares the saved build with the current build using 10,000 labels. One workload changes a digit in `car 123` at 10 Hz. Two others change 100 adjacent labels with vehicle numbers, speeds, and confidence values at 10 Hz and 30 Hz. Each workload warms up for one second.

The runner timestamps color submissions and checks the first changed label against independently rendered text. After each measurement and upload observation, it compares the final frame with a fresh render of all 10,000 expected records. A frame that still shows the previous text cannot complete an edit. The reported latency starts with the edit and ends at the matching submission. Pixel checks can affect later frames. The measurement excludes display presentation. Check the number of missed updates alongside p95 since only completed edits contribute to the percentile.

The report includes separate runs with WebGPU observation enabled. Compare storage bytes, writes, and submissions per completed edit. Use `test:webgpu` for the deterministic upload and picking checks. The label comparison is diagnostic. Keep using `verify` for the playback regression check.

### Publish scattered marker updates

When a tracker changes disjoint groups of boxes, pass their record ranges to one `publish()` call on each consuming marker layer. For example, with at least 82 active cubes in `source`, update three positions together.

```js
source.at(4).position.x = 12;
source.at(80).position.x = 18;
source.at(81).position.x = 20;
cubes.publish({
  ranges: [
    { start: 4, count: 1 },
    { start: 80, count: 2 }
  ]
});
```

Use `publish({ start, count })` for a single contiguous edit. For a batch, supply both fields on each range and omit them at the top level. Each value must be a nonnegative integer and each range must fit within capacity. Scene merges adjacent and overlapping ranges in any order. Geometry in the gaps keeps its previous values. Feature IDs still publish as one mapping for the source.

The optional top-level `activeCount` defaults to the source count. Growing the active prefix also captures every newly active record. Use `publish({ ranges: [], activeCount })` for a count change alone. Invalid range arguments throw before capture. Invalid geometry in the active records leaves the previous snapshot intact and suppresses the layer until a valid publication.

Use the saved baseline and native GPU setup from [Verify playback performance](#verify-playback-performance).

```shell
WEBGPU_TEST_POWER_STATE=AC mise exec -- pnpm run webgpu:perf -- scattered
```

The comparison changes 100 or 1,000 of 10,000 boxes at 30 Hz. Both builds use one range for adjacent changes. For evenly spaced and seeded random changes, an older baseline uses individual calls. The candidate must support batches. Compare p95 CPU time for edits and publication with the intervals between color submissions and the number of missed updates. A separate pass measures storage writes and bytes. One box occupies 48 bytes. Use `test:webgpu` to check the changed offsets, gaps, picking, and resource budgets. Run `verify` to check full playback.

### Compare detection marker updates

Use the same baseline and native GPU setup for arrows and repeated mesh instances.

```shell
WEBGPU_TEST_POWER_STATE=AC mise exec -- pnpm run webgpu:perf -- markers
```

The comparison changes 100 of 10,000 instances at 30 Hz. It tests position, orientation, and color independently on `SceneArrows` and `SceneMesh`. Each field uses one contiguous range, evenly spaced slots, and seeded random slots. The player writes the packed quaternion to change an arrow's heading without changing its length. Mesh instances share static geometry.

Each of three pairs uses eight warmup updates and 60 timed updates per case. CPU timing covers the packed edits and `publish()` with the ranges ready. The report lists submission intervals and skipped, dropped, and late updates separately. Picking checks two changed records and one unchanged record. Color checks read pixels from the final submission after taking its timestamp.

A separate observation checks the 4,800 changed bytes, one submission, zero geometry allocations, and zero vertex or index uploads. Use `test:webgpu` to check geometry isolation between layers sharing a source, picking, draw counts, and uploads when instances disappear and return. Use `scattered` for the cube comparison and `verify` for playback regressions.

### Compare trajectory updates

Use the captured build and native GPU setup for a fixed-capacity `LineVertexBuffer`.

```shell
WEBGPU_TEST_POWER_STATE=AC mise exec -- pnpm run webgpu:perf -- trajectories
```

Each strip starts timing at 1,000 or 10,000 vertices. The three cases append one vertex per update, edit eight adjacent vertices near the end, or replace the active path. Each case runs eight warmup updates and 60 timed updates per build in three alternating pairs. Every update waits for a color submission before the next edit.

Compare coordinate calculation and packing with the synchronous cost of `SceneLines.publish()`. These CPU times exclude rendering and presentation. A separate pass observes the first update after warmup. Check the byte ranges and geometry allocations in `results.json`. An append should write 40 bytes, an eight-vertex edit 320 bytes, and a full replacement 40 bytes per active vertex.

Run `test:webgpu` to check strips, loops, and independent segments during edits, backward seeks, and regrowth. Run `mise exec -- pnpm run test:visual -- src/model/kinematics.test.visual.ts` to check both tool paths against all 962 samples in the local SO-100 recording.

### Measure bounds and camera fitting

Run the CPU benchmarks from `projects/scene` to measure the cost of framing a recording.

```shell
mise exec -- pnpm run test:bench -- src/internal/composition/scene/bounds.test.bench.ts
```

The unchanged cases time 64 calls to `scene.getBounds()` per sample. The camera case times 64 calls to `scene.fitCamera()` with bounds computed before timing. The two changing cases time one query after publishing 100 box edits or rotating the parent frame. They exclude the edit itself. These benchmarks use a detached scene and exclude rendering.

Fit the recording on load and refit when the desired framing changes. For continuous tracking, use a [follow camera](src/camera/camera.examples.ts) on the vehicle frame. It tracks motion without scanning the geometry. A bounds query reuses exact point and marker bounds while the published data, world transform, and world radius stay the same.

### Measure sensor and tool coordinates

Run the CPU benchmarks on connected models with 6, 32, and 64 joints.

```shell
mise exec -- pnpm run test:bench -- src/internal/composition/frame/points.test.bench.ts
```

Each sample calls `getWorldPoint()` or `getLocalPoint()` once per link or 100 times on the same tip. Compare a fixed parent with a translation and rotation immediately before each batch. Timing excludes the pose edit and rendering. The benchmark checks both directions against known coordinates before timing.

Convert points for the same pose synchronously to reuse ancestor transforms. The first read after a pose change uses the new transform. Each successful call returns its own frozen coordinates. Scene uses `queueMicrotask()` to release the shared evaluation.

### Diagnose a point cloud update

When box updates slow down during cloud replacement, run the following command on the same idle machine. It measures the current production build without requiring a capture or changing the saved baseline or reference.

```shell
WEBGPU_TEST_POWER_STATE=AC mise exec -- pnpm run webgpu:perf -- diagnose
```

The diagnostic plays 100,000, 500,000, one million, and two million points at 10 Hz alongside the 30 Hz box stream. At each size, it skips five warmup cloud updates and records the next 30 updates where both streams change. Open `report.md` in the printed directory for median and p95 times. Use `results.json` to inspect individual updates.

Scene validates coordinates and classifies opacity before the first snapshot copy. The report separates this interval from the two copies totaling 16 bytes per point and the bookkeeping between and after them. Storage uploads include the cloud and 4,800 bytes for 100 changed boxes. WebGPU call times measure CPU work through submission. GPU execution and display presentation happen separately.

Use these measurements to locate expensive stages. Each percentile describes one stage independently. Instrumentation affects timing, so confirm improvements with `verify`.

### Interpret results

Read `report.md` or parse `results.json` in `.webgpu/perf/runs/<run-id>/`. The JSON retains raw timestamps, interaction samples, the environment, and the browser workload hash. Each build records its bundle hash, Git revision, local changes, and capture time.

Quick results are provisional. Confirm a change with `verify`. Each round runs the two builds consecutively at each size. The baseline runs first in rounds 1 and 3. The candidate runs first in round 2. Match rows by point count, round, and build. Calibration also records the comparison number.

The runner saves each complete row before starting the next measurement. If a measurement fails, the report identifies the workload and build and retains the completed rows. The runner removes temporary build copies after success or failure. An interrupted process can leave temporary files. Rerun the comparison to collect a complete result.

To check playback repeatability on a machine, capture the build and run five quick comparisons without changing the code. Run a full verification to check repeatability over longer playback. When the two hashes match, any measured change reflects noise.

A latency change must exceed both 5% and 1 ms in at least two pairs and in the median paired result. Each stream must maintain its previous capacity of at least 99% on time in every round. The scorer also checks for an increase of at least 0.1 percentage points in the combined miss rate for each stream across rounds. Individual goals such as 99.9% on time and a 38 ms p95 box interval appear separately in the report. A faster metric cannot offset a regression in another metric.

| Exit | Meaning                                           | Action                                                                                                               |
| ---: | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
|    0 | No confirmed regression or a clean quick screen   | Check the verdict and individual metrics before claiming an improvement.                                             |
|    1 | Confirmed regression or loss of capacity          | Inspect the affected workload and repeat after fixing the change.                                                    |
|    2 | Potential regression or inconclusive measurements | Confirm quick results with `verify`. Repeat a noisy confirmation once under stable conditions and keep both reports. |
|    3 | Invalid measurement or setup                      | Correct the reported problem and rerun.                                                                              |

### Calibrate interaction measurements

Run this check after changing interaction timing or when camera, pick, seek, or scrub results conflict. Use the same native GPU and AC power conditions as `verify`.

```shell
mise exec -- pnpm run webgpu:perf -- calibrate
```

Both sides use the current production build. The command leaves the capture and approved reference unchanged. Each of five comparisons uses three fresh pairs. The starting side alternates across all 15 pairs. The runner uses the same one-million-point playback, warmup, interaction counts, and correctness checks as `verify`. Allow about 25 minutes on a 120 Hz display.

For each comparison, the scorer checks each of the four interactions twice. It first compares the observed samples. It then adds 1.5 ms to each candidate interaction latency in memory and scores the synthetic slowdown with the same paired thresholds. This checks whether the scorer can detect a known latency shift in the measured noise. The browser runs without an injected delay. The JSON keeps the original timings.

Check the interaction table in `report.md` or `summary` in `results.json`. Judge camera, pick, seek, and scrub separately. Each needs five stable comparisons out of five on identical builds and five detected slowdowns out of five. A false improvement also counts as noise. Treat an inconclusive interaction as diagnostic until a fresh calibration meets both criteria under the same conditions. Keep both reports.

Exit 0 requires all four interactions to pass. Exit 2 identifies noise or a missed slowdown. Exit 3 indicates an invalid run. Calibration runs locally on native hardware. It leaves the `verify` thresholds and exit codes unchanged. Use `verify` to assess playback deadlines and compare two different builds.

### Check cumulative changes

After reviewing a successful `verify` report, explicitly promote that run's candidate to set the local long-term reference. Replace `<verify-run-id>` with the directory name printed by the command. Only promotion changes the reference. The `reference` command measures that build against the current build using the same procedure as `verify`.

Promotion checks both build records and the format of the workload hash. It scores the saved rows again and requires the same passing verdict for the fixed-size workload. It also verifies the candidate's saved JavaScript against its bundle hash. If any check fails, the previous reference stays in place.

```shell
mise exec -- pnpm run webgpu:perf -- promote "<verify-run-id>"
mise exec -- pnpm run webgpu:perf -- reference
```
