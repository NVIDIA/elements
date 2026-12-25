---
title: Scene playback performance plan
layout: docs.11ty.js
---

# Scene playback performance plan

Start with the first unchecked step. Complete its checklist and add a dated entry to the
[completion log](#completion-log) before checking the step and moving on. Keep failed or
inconclusive attempts in the log and leave the step open. If a regression reopens a step,
clear its checkbox and retain the earlier entries.

Use the [verification workflow](#verification-workflow) throughout. The first three steps
address measured costs. Later steps include workloads that still need profiling. For those,
record a decision to keep the current implementation when the checks pass and the measurements
show no material bottleneck. Keep recording schedules, history, and decoding of sensor frames
in the application, following the [architecture](ARCHITECTURE.md).

## Priority queue

### P0—Keep sensor playback on time

- [x] [1. Publish variable-size point clouds](#1-publish-variable-size-point-clouds)—`PointBuffer.setCount()`, `ScenePoints.publishPlanar()`, and `ScenePoints.preparePlanar()`

### P1—Limit work to changed annotations and geometry

- [x] [2. Update changed label text](#2-update-changed-label-text)—`LabelBuffer.at(i).text` and `SceneLabels.publish()`
- [x] [3. Publish scattered record changes](#3-publish-scattered-record-changes)—`SceneCubes.publish()`
- [x] [4. Update detection markers](#4-update-detection-markers)—`SceneArrows.publish()` and `SceneMesh.publish()`
- [x] [5. Append and edit trajectories](#5-append-and-edit-trajectories)—`LineVertexBuffer` and `SceneLines.publish()`

### P2—Check robotics, interaction, and sustained playback

- [x] [6. Measure bounds and camera fitting](#6-measure-bounds-and-camera-fitting)—`Scene.getBounds()` and `Scene.fitCamera()`
- [x] [7. Transform sensor and tool coordinates](#7-transform-sensor-and-tool-coordinates)—`SceneFrame.getWorldPoint()`
- [ ] [8. Update articulated robots](#8-update-articulated-robots)—`SceneModel.joints.set()`
- [ ] [9. Seek to a recorded frame](#9-seek-to-a-recorded-frame)—resident snapshots and prepared handles
- [ ] [10. Scrub through a recording](#10-scrub-through-a-recording)—superseded updates and recovery
- [ ] [11. Pick objects during playback](#11-pick-objects-during-playback)—`Scene.pick()` and pointer events
- [ ] [12. Run long recordings](#12-run-long-recordings)—memory, GPU resources, and cleanup

### P3—Protect camera, projection, and loading performance

- [ ] [13. Follow a moving vehicle](#13-follow-a-moving-vehicle)—`SceneCamera` and `Scene.cameraState`
- [ ] [14. Project overlays](#14-project-overlays)—`Scene.getClientPoint()`
- [ ] [15. Load and reuse static geometry](#15-load-and-reuse-static-geometry)—`loadGeometry()`, `decodeGeometry()`, and `compileShapes()`

## Starting measurements

On December 14, 2026, the review used synthetic recordings in Chromium 158 on an Apple M5 Pro
with AC power and a display near 120 Hz. The player published clouds at 10 Hz and changed
100 of 10,000 boxes at 30 Hz. The table shows p95 times through CPU
submission. Display presentation can occur later.

| Active points in a two-million-point buffer | Mode        | Cloud update | Box update | Box interval |
| ------------------------------------------- | ----------- | -----------: | ---------: | -----------: |
| 2,000,000                                   | Prepared    |      4.87 ms |    4.79 ms |     36.55 ms |
| 2,000,000                                   | Synchronous |     12.43 ms |   10.84 ms |     42.82 ms |
| 1,999,999                                   | Synchronous |     17.73 ms |   15.87 ms |     47.68 ms |
| Alternating between those counts            | Synchronous |     27.10 ms |   25.55 ms |     57.44 ms |
| Varying from 1.6 million to 2 million       | Synchronous |     21.87 ms |   15.00 ms |     47.07 ms |
| Playback goal                               | Both        |       ≤12 ms |     ≤12 ms |       ≤38 ms |

The prepared row comes from three paired rounds in run `2026-12-14T18-22-48.686Z`
(build `55b80b84a96b`). The player started preparation 50 ms before each release. Preparation
took 8.92 ms p95 and used 32 MB of extra storage. All 900 publications used preparation.

The synchronous rows come from short exploratory runs. Use those rows to reproduce the
count sensitivity. Compare each mode against its own baseline before claiming an improvement.
The original local reports live under `.webgpu/` and Git ignores them.

## 1. Publish variable-size point clouds

`PointBuffer.setCount()` changes the number of active points. The
[record buffer](src/internal/records/packed-record-buffer.ts) and
[vertex stream](src/internal/layers/streaming/vertex-stream.ts) originally required a full
buffer for the fast path. Dropping one point forced packing and delayed unrelated box updates.
See the [step 1 results](#completion-log) and the
[playback verification](#recheck-of-steps-1-and-2).

The review also isolated the synchronous CPU cost of [point publication](src/points/points.ts).
Use these measurements to distinguish packing work from scheduling and submission delays.

| Two-million-point capacity                    | `publishPlanar()` CPU p95 |
| --------------------------------------------- | ------------------------: |
| Full, opaque                                  |                   3.92 ms |
| Full after accessing `at(0)`                  |                   5.09 ms |
| One point below capacity                      |                   7.30 ms |
| Mixed opacity                                 |                   7.84 ms |
| Alternating full and one point below capacity |                  16.03 ms |

- [x] Extend the [playback workload](test/fixtures/playback/workload.ts) with a repeatable sequence
      of 1.6 million to 2 million points. Include a separate case that alternates between
      2,000,000 and 1,999,999 points. Reproduce the slowdown on the starting build.
- [x] Exercise `PointBuffer.setCount()` on a fixed allocation. Reuse CPU and GPU storage
      when filtering a scan. Verify count reductions alone leave unchanged records on the GPU.
- [x] Measure `ScenePoints.publishPlanar()` separately. Avoid packing the previous cloud
      when replacing active records. Preserve inactive records that later edits can expose.
      Check how accessing `at(0)` or `mutableBytes` affects the next publication.
- [x] Exercise `ScenePoints.preparePlanar()` with the next active count. Count preparation
      attempts, successes, cancellations, and synchronous fallbacks. Verify the current cloud
      stays visible until release and the player can reuse its input arrays after preparation.
- [x] Test shrinking, emptying, refilling, partial edits, and regrowth. Check retained records,
      bounds, feature IDs, and picking. Verify invalid coordinates, mixed opacity, exposed
      record handles, and stale or canceled preparations preserve the public contracts.
- [x] Record both modes against the timing goals above and the 99.9% on-time goal for each
      stream. Verify eligible variable-size clouds use preparation. Report preparation cost
      and extra storage. Confirm fixed-size playback retains its performance.

## 2. Update changed label text

On the starting build, changing one digit in one of 10,000 labels through `LabelBuffer.at(i).text` and
`SceneLabels.publish({ start: i, count: 1 })` wrote 2,160,024 bytes in two submissions.
The [label renderer](src/internal/layers/labels/renderer.ts) uploaded the entire glyph buffer.
Moving one label after warmup wrote 24 bytes. At 30 completed text updates per second,
the same full glyph upload would cost 64.8 MB/s for a single changing value.
See the [label measurements](#label-measurements) and the
[playback verification](#recheck-of-steps-1-and-2).

- [x] Reproduce the single-digit edit with 10,000 labels containing `car 123`. Measure
      storage writes, bytes, submissions, and time until the latest text appears. Repeat
      with 100 changing labels at 10 Hz and 30 Hz. Include speed and confidence values.
- [x] Use existing glyph offsets to update affected runs when the glyph count stays the
      same. Keep a full rebuild for edits that change the layout.
- [x] Assert that one equal-size edit uploads only the changed record and affected glyphs.
      Confirm position and color edits leave glyph storage alone.
- [x] Verify current text, unchanged neighbors, and picking after rapid edits, including
      longer and shorter replacements. Check the rendered text after preparation completes.

## 3. Publish scattered record changes

The [box fixture](test/fixtures/playback/fixtures.ts) changes the first 100 records. Tracking
systems can change records throughout the buffer. The review measured these costs for
100 and 1,000 changes among 10,000 boxes. CPU time covers the edits and publication calls.

| Distribution and publication             | CPU p95 | GPU writes |   Bytes |
| ---------------------------------------- | ------: | ---------: | ------: |
| Contiguous, one range                    | 0.07 ms |          1 |   4,800 |
| Every hundredth box, individual ranges   | 0.56 ms |        100 |   4,800 |
| Every hundredth box, one covering range  | 1.17 ms |          1 | 475,248 |
| Every tenth box, 1,000 individual ranges | 3.36 ms |      1,000 |  48,000 |

One covering range uploaded about 99 times the changed bytes for 100 scattered boxes.
Measure upload volume alongside the cost of validating ranges and scheduling work.

**API decision, December 14, 2026.** A tracker knows which slots changed, but a single
range cannot describe those edits without also publishing unrelated geometry in the gaps.
Separate calls repeat validation and scene notification and cannot reject a bad batch
atomically. Add `publish({ ranges: [{ start, count }, …], activeCount })` on marker layers,
which share one instance buffer implementation. Keep the existing single range for
contiguous edits. Reuse the internal publication and upload paths for both forms.

- [x] Benchmark contiguous, evenly spaced, and seeded random changes through
      `SceneCubes.publish()`. Include 100 and 1,000 changed records. Track CPU cost,
      GPU write count, uploaded bytes, and box intervals separately.
- [x] Test batching with the existing [publication logic](src/internal/records/packed-record-source.ts)
      and [upload planner](src/internal/gpu/buffer-upload-plan.ts). Document any need for
      a public API change before adding one. Try validating changes once, merging adjacent
      ranges, and scheduling one render for the batch.
- [x] Test adjacent, overlapping, and invalid ranges. Confirm edits in unpublished gaps
      stay invisible. Verify picking and feature IDs after shrinking and regrowing.
- [x] Show lower publication cost or fewer writes for scattered changes while
      keeping uploads within budget and preserving contiguous performance.

## 4. Update detection markers

Vehicle headings, detections, and sensor markers often change in scattered slots.
Shape layers inherit [marker publication](src/internal/layers/markers/layer-element.ts).
The box results motivate this check. The review did not time the other shapes.

- [x] Repeat step 3 with `SceneArrows.publish()` for headings and a `MarkerBuffer` on
      `SceneMesh` for repeated objects. Compare position-only, orientation, and color edits.
- [x] Compare 100 contiguous and scattered edits among 10,000 instances. Measure CPU time,
      GPU writes, and uploaded bytes. Check whether the shared upload plan covers both cases.
- [x] Verify feature IDs, opaque and translucent passes, and draw counts after an object
      disappears or returns. Publish one of two layers sharing a source and verify the
      other keeps its previous snapshot.
- [x] Confirm instance changes leave static mesh geometry intact and stay within the
      upload budget. Fix any shared issue in one place and rerun the box cases.

## 5. Append and edit trajectories

Robot tool paths and vehicle trails usually change at one end. A seek can replace the
visible path or expose earlier samples. Measure how [line layers](src/lines/lines.ts)
handle those operations as the history grows.

- [x] Use a fixed-capacity `LineVertexBuffer` and `SceneLines.publish()`. Compare appending
      one sample, editing a short range, and replacing a path of 1,000 or 10,000 vertices.
      Include the path construction in the [robot replay example](src/scene/replay.examples.ts).
- [x] Measure CPU publication time, bytes, and allocations for the same edit at each length.
      Separate time spent computing coordinates from time spent publishing vertices.
- [x] Seek backward, shrink the active prefix, and grow it again. Test strip, loop, and
      segment connectivity. Check the two ends of each edit for missing or stale segments.
- [x] Confirm small edits avoid full history uploads and steady-state geometry allocations.
      Record any work that must grow with path length and explain why.

## 6. Measure bounds and camera fitting

[Bounds evaluation](src/internal/composition/scene/bounds.ts) visits active geometry.
Repeated `scene.getBounds()` calls on unchanged content cost 5.47 ms p95 for one million
points, 7.80 ms for two million points, and 3.40 ms for 10,000 boxes.

- [x] Compare a one-time fit on recording load with repeated queries during playback.
      Time `scene.getBounds()` separately from `scene.fitCamera()` using the same selection.
- [x] Measure unchanged snapshots, a single changed layer, and a moving parent frame.
      For continuous vehicle tracking, compare the existing camera follow behavior.
- [x] If repeated scans matter, test reuse of exact bounds. Verify edits, count changes,
      transforms, and exclusions invalidate the right results. Include empty content
      and rotated geometry where a transformed local box can overestimate the extent.
- [x] Confirm fitted content stays in view and bounds match the original exact results.
      Record whether repeated fitting justifies caching or on-demand queries suffice.

The [playback recheck](#step-6-playback-recheck) passed after calibration of camera and pick timing.

## 7. Transform sensor and tool coordinates

[Frame queries](src/internal/composition/frame/state.ts) resolve the current transform
chain. Applications can repeat that work for every point on the same sensor. In the
review, 100 calls to `getWorldPoint()` at the tip of a 64-joint chain took 3.62 ms p95.

- [x] Compare one point per link with 100 points on the same frame for chains of 6, 32,
      and 64 joints. Run each case before and after changing a parent pose.
- [x] Measure repeated evaluation separately from joint assignment. Explore sharing
      calculations within one pose only if the repeated queries affect playback.
- [x] Check that assignments to `position` and `orientation` affect the next read immediately.
      Verify `getLocalPoint()` round trips, large world origins, invalid chains, and reconnection.
- [x] Record p95 by chain depth and query count. Preserve precise CPU coordinates and
      independent results. Keep the existing pose API when it meets the workload.

See the [point conversion results](#step-7-point-conversions) and
[playback verification](#step-7-playback-verification).

## 8. Update articulated robots

The [model joint setter](src/model/model.ts) resolves membership once per call. A single
record can update every joint in one sample. The review measured CPU p95 on connected chains.

| Operation                  | 6 joints | 32 joints | 64 joints |
| -------------------------- | -------: | --------: | --------: |
| `model.joints.set(record)` |  0.10 ms |   0.26 ms |   0.36 ms |
| One call per joint         |  0.14 ms |   1.10 ms |   1.90 ms |
| Batch and one tool point   |  0.13 ms |   0.32 ms |   0.55 ms |
| 100 tool point queries     |  1.22 ms |   3.36 ms |   3.62 ms |

- [ ] Replay joint samples at 60 Hz alongside sensor playback. Compare both setter forms
      with identical poses. Record assignment time, time to submission, and box pacing.
- [ ] Check the tool position immediately after each batch. Exercise mimic joints, nested
      models, renamed joints, and recovery from an unknown name.
- [ ] Verify moving links reuse static geometry. Check the batch results against individual
      assignments and a known pose. Prefer the existing batch setter if it sustains playback.

## 9. Seek to a recorded frame

The paired one-million-point workload measured 9.07 ms p95 for a seek between resident
snapshots. The [seek check](test/fixtures/playback/workload.ts) verifies the target after submission.
Keep loading and decoding times separate from Scene's cost.

- [ ] Alternate forward and backward seeks at one million and two million points. Add
      variable counts and a seek while the next cloud awaits release.
- [ ] Cancel the pending handle. Verify a later publication attempt returns `false`.
      Check the destination cloud, boxes, and feature IDs by picking known positions.
      Confirm the old targets disappear.
- [ ] Report request-to-submission p95 against 33 ms. Resume playback and record the first
      on-time cloud and box updates. Reject any result that displays an obsolete snapshot.

## 10. Scrub through a recording

The current scrub timer starts before the final publication in a burst of four. It excludes
work on earlier requests. The paired one-million-point result was 2.66 ms p95 for that metric.
Separate exploratory runs timed four synchronous cloud publications from both starting points.

| Cloud size  | First request to submission p95 | Final request to submission p95 |
| ----------- | ------------------------------: | ------------------------------: |
| One million |                         9.59 ms |                         4.48 ms |
| Two million |                        14.11 ms |                         4.51 ms |

- [ ] Keep the final-request timer and add a first-request timer to the same burst. Record
      CPU time spent on obsolete publications, canceled preparations, and stale submissions.
- [ ] Compare a burst of four with a player that discards obsolete requests before publishing.
      Include changes of direction and a return to normal playback.
- [ ] Check both the final image and picks. Verify an older preparation cannot overwrite
      the latest target. Verify playback resumes without draining obsolete frames.
- [ ] Report both timings and recovery time. Use the 33 ms goal for the existing final-request
      metric. Establish a baseline for the full burst before setting a separate threshold.

## 11. Pick objects during playback

`scene.pick()` took 6.72 ms p95 during the paired one-million-point workload. A separate
two-million-point probe took 12.06 ms p95 after a cloud submission. The latter measured
a known box with a stationary camera.

- [ ] Pick known boxes, points, and empty space while clouds change size and the camera
      moves. Time each request through promise resolution, including GPU readback.
- [ ] Test rapid pointer movement over interactive layers separately from explicit picks.
      Check the [picking coordinator](src/internal/interaction/picking/coordinator.ts)
      for duplicate work, stale hover events, and cleanup after disconnection.
- [ ] Validate the submitted layer, target index, and feature ID as slots change. Check
      misses and verify explicit picks dispatch no automatic pointer events.
- [ ] Report p95 against 33 ms alongside cloud and box deadlines. Keep the current picking
      implementation if interaction stays responsive and results match the submitted frame.

## 12. Run long recordings

Short comparisons cannot establish whether repeated seeks and source replacements retain
memory. The [WebGPU lifecycle tests](src/index.test.webgpu.ts) cover reconnection and
device recovery. Add sustained playback measurements separately.

- [ ] Run `mise exec -- pnpm run webgpu:lifecycle`. Record the loop count and resource
      totals. Then repeat a fixed sequence of playback, pause, seek, and resume operations
      with variable clouds, boxes, labels, and trails.
- [ ] Record duration, peak and retained memory where available, live GPU buffers and
      textures, and allocation counts at the same point in each cycle after warmup. Account for the
      reusable preparation snapshot. Identify unavailable counters explicitly.
- [ ] Compare early and late playback intervals and missed deadlines. During a settled
      pause, verify zero submissions and zero unchanged geometry uploads.
- [ ] Replace sources, disconnect, and reconnect. Confirm resources return to a stable
      level across repeated cycles and the scene renders correctly after recovery.
      Investigate persistent growth before closing this step.

## 13. Follow a moving vehicle

Camera response took 1.27 ms p95 at one million points. The original workload changed
camera position. A [follow camera](src/camera/camera.ts) also tracks a moving frame.

- [ ] Repeat the position test at both cloud sizes. Add follow and orbit navigation
      during variable playback. Compare position-only tracking with full pose tracking.
- [ ] Measure from camera input or target movement to color submission. Check
      `scene.cameraState` and the projected position of a known landmark after each move.
- [ ] Target 16.7 ms p95. Verify camera-only motion leaves geometry uploads at zero and
      that motion stops generating submissions once the scene settles.

## 14. Project overlays

The review measured 1.42 ms p95 for a batch of 1,000 `scene.getClientPoint()` calls.
The [projection API](src/scene/scene.ts) uses the camera and frame transforms from the
same color submission. This matters when an overlay follows a moving robot.

- [ ] Compare 1,000 world points with 1,000 frame-local points. Measure projection CPU
      time separately from application work to position overlay elements.
- [ ] Move a frame and camera together. Query before and after submission and compare
      against known screen coordinates. Check clipping, hidden frames, and points behind
      a perspective camera.
- [ ] Report p95 per batch and any effect on camera response. Preserve the submitted
      snapshot contract. Keep the existing API if projection fits the interaction budget.

## 15. Load and reuse static geometry

Static environments and robot links incur startup costs. The playback review did not
measure asset loading. Avoid charging network variability to geometry compilation.

- [ ] Use fixed local assets for `loadGeometry()` and `decodeGeometry()`. Record asset
      sizes, triangle counts, and time to first valid submission. Separate loading,
      decoding, compilation, and initial GPU uploads where possible.
- [ ] Run `mise exec -- pnpm run test:bench` and inspect the existing
      [shape compilation benchmarks](src/internal/layers/body/compile.test.bench.ts).
      Compare first use with repeated use of the same geometry.
- [ ] Replay moving robot links and camera changes. Verify correct placement, appearance,
      and picking. Check that pose changes avoid recompiling and uploading static geometry.
- [ ] Record startup time separately from steady playback. Pursue changes only if the
      measurements identify a loading bottleneck or repeated work during playback.

## Verification workflow

Follow [Scene agent instructions](AGENTS.md) and the
[performance commands and scoring rules](DEVELOPMENT.md#verify-playback-performance).
Run commands from `projects/scene`. For a measurement-only step, record the build,
workload, checks, and decision. Use the full comparison below when changing Scene.

1. Capture the production build before editing with `mise exec -- pnpm run webgpu:perf -- capture`.
   Keep that baseline throughout the step. Run the same workload on both builds.
2. Add a reproducible check for the step before optimizing. The current fixed-size workload
   alone cannot verify these changes. Keep diagnostic instrumentation separate from native timing.
3. Run `mise exec -- pnpm run test:node`, `mise exec -- pnpm run test:webgpu`, and the affected
   unit tests. Check rendered output. Target at most 1.05× upload amplification, zero
   steady-state geometry allocations, zero idle submissions, and zero unchanged geometry uploads.
4. On an idle native GPU host with AC power, set `WEBGPU_TEST_POWER_STATE=AC`. Run
   `mise exec -- pnpm run webgpu:perf -- quick` while iterating and
   `mise exec -- pnpm run webgpu:perf -- verify` for three paired rounds. For step 1,
   repeat both commands with `--prepared`. Run `reference` if an approved reference exists.
   Only promote a reference with explicit approval.
5. Review the paired verdict and each target separately. Record missed goals even when
   the scorer reports no regression. Resolve correctness failures, confirmed regressions,
   and inconclusive comparisons before marking the step complete.

## Completion log

Append a dated entry for each attempt. Copy the fields below. Include the key numbers here
to preserve them after cleanup of local reports.

- **Date, step number, priority, owner, and outcome** —
- **Change and review findings** —
- **Build hashes, hardware, browser, and workload** —
- **Measurements, paired verdict when applicable, and missed goals** —
- **Tests, rendering checks, and report paths** —
- **Remaining issues or next step** —

### December 14, 2026—Step 1 (P0)—Codex and three Sol agents

The agents implemented active point publication, deterministic checks, and native playback
workloads. Parent review covered the changes, GPU allocation, partitioned draws, and integration.
Two new unit checks and the WebGPU probe reproduced the failure on the starting build.

All comparisons used the same baseline and playback harness. Chromium `158.0.8127.109` ran on
an Apple M5 Pro with AC power, a display near 120 Hz, and a 1280 × 720 viewport at DPR 1.
Clouds arrived at 10 Hz alongside 100 changes to 10,000 boxes at 30 Hz. Each verification
used three pairs of 30-second runs. Local reports live in
`.webgpu/perf/runs/2026-12-14T<time>Z/` as `report.md` and `results.json`. Times below use UTC.

#### Earlier attempts

- `536290c8fb45` passed quick screens at `19-56-37.073` and `19-57-05.192`.
  Review found that the cache could return a partially initialized GPU buffer for a full
  upload. The cache key now includes the initial upload ranges. A test checks both views.
- `178d341d741c` improved all four changing-count comparisons. Fixed synchronous seeks
  regressed by 1.31 and 1.20 ms in `20-17-31.897` and `20-33-56.054`. Fixed prepared
  playback was inconclusive in `20-09-54.194` and showed slower picks and seeks in `20-41-26.612`.
- `09e4842e2549` restored one contiguous upload for full scans and tried faster validation
  and opacity tracking. Changing counts improved, but fixed scrubs regressed by 2.05 and
  1.45 ms in `20-52-52.848` and `21-00-25.852`. The next build kept the contiguous upload
  and removed the CPU changes. See `.webgpu/scrub-pairs-1797283387198.json` and
  `.webgpu/scrub-pairs-1797283545248.json` for separate burst timing diagnostics.
- `db05f684aaf7` improved all four changing-count comparisons. Fixed synchronous camera
  response regressed by 1.04 ms in `21-28-41.672`. The repeat in `21-58-58.406` had stable
  camera response and inconclusive seeks. Prepared playback flagged scrubs in `21-36-10.442`
  and camera response in `22-06-29.014`. Comparing baseline samples from earlier runs against
  each other also showed shifts of 1.24 ms for camera response and 1.69 ms for scrubs.
  A separate CPU check found slower writes after exposing a handle or mutable bytes.
  Reusing the existing record packer removed the duplicate loop and restored those timings.

#### Publication and resource checks

The player sets the next active count and passes matching XYZ and RGBA views. Each plane
keeps a fixed offset. Replacing a shorter scan saves only the displaced tail for later
regrowth. Preparation can do this work before release. GPU storage follows capacity and
the layer count limit. Each partition draws only its active points.

The table gives the median of three p95 measurements of `publishPlanar()` alone, in ms.
Each trial used six warmup calls and 30 timed calls at two million points of capacity.
See `.webgpu/prefix-publication-1797286565513.json` and the separate fresh-page check
`.webgpu/exposed-publication-1797286548900.json`.

| CPU publication           | Baseline | Candidate |
| ------------------------- | -------: | --------: |
| Full                      |     3.42 |      3.35 |
| One point below capacity  |    10.57 |      3.33 |
| Alternating               |    20.38 |      3.12 |
| Variable                  |    17.17 |      3.63 |
| Full after `at(0)`        |     5.72 |      5.83 |
| Full after `mutableBytes` |     5.71 |      5.76 |

All 2,201 unit tests, 60 benchmark tests, and 46 WebGPU checks passed. The WebGPU
runner skipped 20 tests for other modes. Lint, type checks, and type tests passed.
See `.webgpu/2026-12-14T22-17-08.241Z-check-report.json`. Preparing a scan submitted
no work. Releasing two points in a three-point buffer uploaded 24 position bytes and
eight color bytes (1×). Shrinking alone uploaded no geometry. Neither operation allocated
a geometry buffer. Tests also checked bounds, stale handles, feature IDs, and picking.

#### Final native comparison

- Baseline `55b80b84a96bf26311a3ca01a5c759302d87d09eab4c7f05bdf5493c81b03750`
- Candidate `87525d4de66a2e89b0bd6b54f42315f6019009a53b076812dfe1285b2c652d14`

Each cell shows baseline → candidate p95 in ms, pooled across rounds. The verdict uses
paired rounds and includes interactions at one million points. The
[variable and alternating sequences](DEVELOPMENT.md#compare-variable-point-counts)
both use two million points of capacity. Screenshots and picks checked each scan,
including the last active point and the absence of stale points.

| Workload        | Mode        |         Cloud |           Box |  Box interval | Verdict            | Report time    |
| --------------- | ----------- | ------------: | ------------: | ------------: | ------------------ | -------------- |
| Variable        | Prepared    |  32.36 → 4.81 |  29.27 → 4.78 | 61.75 → 36.68 | Improved           | `22-34-27.446` |
| Variable        | Synchronous | 31.65 → 13.47 | 28.03 → 12.72 | 60.31 → 44.37 | Improved           | `22-38-15.050` |
| Alternating     | Prepared    |  32.81 → 4.79 |  30.79 → 4.82 | 63.31 → 36.65 | Improved           | `22-42-02.422` |
| Alternating     | Synchronous | 32.48 → 13.89 | 30.14 → 12.94 | 62.47 → 44.73 | Improved           | `22-45-46.881` |
| Fixed 1M        | Prepared    |   3.76 → 3.70 |   4.92 → 4.92 | 35.98 → 36.06 | Improved scrub     | `22-26-57.129` |
| Fixed 2M        | Prepared    |   4.80 → 4.92 |   4.80 → 4.92 | 36.65 → 36.73 | Stable             | `22-26-57.129` |
| Fixed 1M        | Synchronous |   9.17 → 9.12 |   8.43 → 8.02 | 39.98 → 39.65 | Inconclusive scrub | `22-19-27.001` |
| Fixed 2M        | Synchronous | 13.46 → 13.28 | 12.51 → 12.18 | 44.25 → 43.89 | Stable             | `22-19-27.001` |
| Fixed 1M repeat | Synchronous |   8.35 → 8.78 |   7.36 → 7.81 | 38.98 → 39.51 | Seek regression    | `22-49-45.069` |
| Fixed 2M repeat | Synchronous | 12.78 → 13.38 | 11.80 → 12.69 | 43.56 → 44.31 | Stable             | `22-49-45.069` |

Both candidate streams met 100% of deadlines in these runs. Prepared playback met all
timing goals. Synchronous playback missed the 38 ms box interval at both sizes and
the 12 ms cloud and box goals at two million points of capacity.

Each prepared workload made 900 attempts and published all 900 with zero cancellations
or synchronous fallbacks. Variable scans included 675 shorter publications and alternating
scans included 450. The baseline fell back on every shorter scan. Preparation started
50 ms before release. Candidate preparation cost 9.61 ms p95 for variable scans,
9.17 ms for alternating scans, and 5.43 and 9.17 ms for fixed 1M and 2M scans.
The spare snapshot used 16 MB at 1M capacity and 32 MB at 2M.

The synchronous quick screen passed in `22-17-46.728`. The prepared screen in
`22-18-36.363` flagged 1M cloud latency. The full comparison found stable cloud times.
In the first synchronous verification, 1M scrub deltas were +2.54, +0.13, and −2.87 ms.
The repeat improved scrubs, but the median paired seek delta changed from −1.28 ms
to +1.54 ms. The repeat had seek deltas of +1.74, +0.50, and +1.54 ms. Two pairs
crossed both thresholds despite a pooled p95 of 10.65 ms, within the 33 ms goal.

A separate diagnostic used five pairs with 200 seeks per build per pair after a shorter
playback phase. Each candidate seek p95 was 0.13 to 0.54 ms faster. Point publication
p95 changed by at most 0.21 ms. The remaining time through submission reached about
one display interval at p95. See `.webgpu/final-seeks-1797289055491.json`. This diagnostic
did not reproduce the regression. It cannot clear the standard verification result.

Two more diagnostics used the standard five-second warmup, 30 seconds of playback with
camera moves and picks, and 200 seeks per build per pair. The identical baseline builds
differed by up to 0.65 ms across three pairs. Individual blocks of 40 seeks differed by
up to 1.24 ms. The candidate's three 200-seek p95 deltas were −0.38, +0.16, and −0.08 ms.
See `.webgpu/playback-seeks-1797289154166.json` for the control and
`.webgpu/playback-seeks-1797289394540.json` for the candidate.

An offline check split each control round into five blocks of 40 seeks and scored both
orders of each pair. The scorer rated all ten comparisons stable. After adding 1.5 ms
to each candidate seek, it detected nine of the ten slowdowns. The two orders share
samples, so these counts describe this control only.

**Step 1 remains open.** All changing-count comparisons improved. The standard fixed
synchronous comparison flagged a seek regression that the larger samples did not reproduce.
Preserve the failed result when evaluating any change to sample size. The baseline and scoring thresholds
remain unchanged. No approved reference existed or changed.

### December 14, 2026—Step 2 (P1)—Codex and three Sol agents

Label work began while the step 1 seek finding remained open. The baseline
includes the staged step 1 implementation. Both builds ran on an Apple M5 Pro on AC power
in Chromium `158.0.8127.109` at 1280 × 720, DPR 1, and about 120 Hz.

- Baseline `87525d4de66a2e89b0bd6b54f42315f6019009a53b076812dfe1285b2c652d14`
- Candidate `f8663fc23132b6cb9bae66deded73bea0c8d2935f64e8d6d0691558c667f71e8`

#### Changes and review

The renderer compares published text with its saved layout when the text version changes.
It groups adjacent changes and checks each label's glyph offsets before writing any glyphs.
This preserves label indices for picking. Edits that change the offsets or exceed the
synchronous work limit still use full preparation. A full preparation keeps a stable
text snapshot and checks for newer publications as it yields.

The new tests reproduced the original full upload. The first candidate (`899ad1fc8bd7`)
passed after warmup, but testing the first edit exposed a 240,000-byte record upload
when the CPU buffer changed identity. The renderer now uses the published ranges on
that first edit too. It restores missed numeric writes after a rejected publication.
Review also caught a workload that changed text after publication in the earlier
benchmark. The new timing check ignores frames that still show the old text.

The next candidate (`ca69d47594dd`) reduced single-edit p95 from 12.72 to 0.89 ms in
`23-24-41.659`. Fixed playback had inconclusive seeks in `23-27-29.314`. The repeat in
`23-35-14.705` flagged camera response (+1.96 ms), picking (+1.45 ms), and scrubbing
(+1.04 ms). A new renderer import had moved shared code into different bundles.
The final implementation passes a check for the current publication from each label
layer. This restores the original bundle layout. Only label code in `index.js` and
the label renderer in `renderer.js` changed. The measurements cannot establish whether
bundling caused the earlier variation.

#### Label measurements

The [label comparison](DEVELOPMENT.md#compare-label-text-updates) ran three pairs on
10,000 labels. Times show the median round p95 from the edit through the first color
submission with matching text on the first changed label. The runner checks that label
against a separate reference scene. Pixel readback can affect later frames. Storage
figures come from separate instrumented runs and give bytes per update.

| Changes per update                                 |  Rate | Baseline → candidate | Median paired delta |      Storage bytes | Candidate misses |
| -------------------------------------------------- | ----: | -------------------: | ------------------: | -----------------: | ---------------: |
| One digit in `car 123`                             | 10 Hz |      13.75 → 1.24 ms |           −12.53 ms |    2,160,024 → 240 |            0/120 |
| 100 vehicle numbers, speeds, and confidence values | 10 Hz |      19.69 → 1.67 ms |           −18.02 ms | 5,402,400 → 56,400 |            0/180 |
| Same 100 labels                                    | 30 Hz |      16.38 → 1.51 ms |           −14.86 ms | 5,402,400 → 56,400 |            0/540 |

Both builds met every scheduled deadline. Each update wrote records and glyphs separately
in two storage writes. Queue submissions fell from two to one.
Position and color edits each wrote 24 bytes with no glyph upload. No steady-state
geometry allocations occurred in the single-label check.

#### Playback verification and test evidence

The quick screen flagged 1M cloud and box submission. The three-pair verification found
both stable. Both streams met all deadlines at both sizes. With 1M points, candidate cloud,
box, and interval p95 were 10.08, 9.47, and 40.38 ms. With 2M points, they were 14.93,
14.37, and 45.68 ms. Both builds missed the 38 ms interval target at both sizes and the
12 ms submission targets at 2M.

The scorer flagged synchronous 1M seeks. The paired p95 deltas were +0.35, +1.51, and
+1.29 ms. Pooled seek p95 increased from 9.67 to 10.64 ms, within the 33 ms target.
Camera, picking, and scrubbing were stable. Comparing unchanged baseline samples from
`23-35-14.705` and `23-49-11.755` gave seek deltas of +1.70, −2.78, and −0.38 ms.

A diagnostic retained the 30-second playback phase and increased seeks from 40 to 200
per build per round. The three candidate p95 deltas were −0.62, −1.03, and −0.87 ms.
All six pages contained zero label layers and none loaded the label renderer. See
`.webgpu/labels-playback-seeks-1797292626303.json`. This evidence suggests sampling
variation, but the diagnostic cannot clear the standard regression result.

All 2,207 unit tests, 66 performance harness tests, and 47 WebGPU checks passed.
The runner skipped 20 checks for other modes. Lint, type checks, and type tests passed.
The WebGPU test compares rapid edits with fresh reference scenes, including longer and
shorter replacements, and picks the edited label and both neighbors. A separate native
check matched all 12 baseline screenshots, including count changes, hidden edits, Unicode,
and an edit during preparation.

Local reports use `.webgpu/perf/runs/2026-12-14T<time>Z/` with `report.md` and `results.json`.
The final quick, label, and verification times were `23-45-34.253`, `23-46-24.213`, and
`23-49-11.755` UTC. The resource report is `.webgpu/2026-12-14T23-44-55.704Z-check-report.json`.
The screenshot hashes are in `.webgpu/label-review-1797291911239.json`.
No approved reference existed. The scoring thresholds remain unchanged.

**Step 2 remains open for playback verification.** All four label checks passed.
Resolve the fixed-size seek finding shared with step 1 before closing either step.

### December 14, 2026—Step 3 (P1)—Codex and three Sol agents

The agents implemented [marker batches](DEVELOPMENT.md#publish-scattered-marker-updates),
WebGPU checks, and a comparison for scattered updates. The starting build
`f8663fc23132b6cb9bae66deded73bea0c8d2935f64e8d6d0691558c667f71e8` ignored the new
option. All three new WebGPU checks failed. It uploaded 480,000 bytes for either
edit count and exposed an unpublished position in a gap. The performance comparison
uses individual calls for scattered edits on that build to preserve the intended output.

#### Review findings

Batching validation and scene notification alone left repeated bounds calculations.
For 1,000 evenly spaced edits, one block of 256 records could trigger 26 scans.
The layer now copies the changed geometry before rebuilding each affected block once.
The upload planner still receives only the changed ranges. An independent check compared
500 seeded batches, including changes to the active count, against expected bounds.

A separate CPU check used 20 warmup and 80 timed edits on a detached layer of 10,000
cubes. For 1,000 evenly spaced changes, p95 went from 3.49 ms on the baseline to
3.24 ms with batching alone (`07dbaab460b3`) and 0.34 ms after the bounds change
(`249d2dfbe5fa`). These intermediate results isolate publication from rendering.
See `.webgpu/scattered-cpu-<id>.json` for `1797303914053`, `1797304043641`, and
`1797304204468`, respectively.

The first batch implementation passed both large upload checks. Picking returned
the right IDs when the active count went from six to five and back. The resource
check caught full buffer replacements on both changes. The initial WebGPU reports
are `.webgpu/2026-12-15T03-05-23.880Z-check-report.json` and
`.webgpu/2026-12-15T03-08-05.171Z-check-report.json`.

The renderer now keeps storage for the same capture when a nonempty prefix shrinks.
It limits faces, outlines, picking, and uniforms to active records in each partition.
Shrinking uploaded no geometry. Restoring one cube uploaded 48 bytes. Neither operation
allocated geometry buffers. An empty batch at the same count produced no upload or submission.

#### Scattered cube measurements

Candidate `68897a5dc89a58ced42798a596cb6419b0d16955c85407eb661c2d11e6988096` ran
against the starting build on an Apple M5 Pro with AC power, native Metal, Chromium
`159.0.8154.59`, a display near 120 Hz, and a 1280 × 720 viewport at DPR 1.
Three pairs ran each distribution at 30 Hz with 10,000 boxes. Each round used eight
warmup updates and 60 timed updates. The random workload used unsorted seeded indices.
Times show median round p95 in ms, baseline → candidate. CPU time includes packed
position edits and publication, with ranges ready before timing.

| Changes | Distribution  |         CPU | Paired CPU delta |  Box interval | Writes per update |
| ------: | ------------- | ----------: | ---------------: | ------------: | ----------------: |
|     100 | Contiguous    | 0.24 → 0.17 |             0.00 | 35.00 → 36.07 |                 1 |
|     100 | Evenly spaced | 1.68 → 0.75 |            −0.90 | 35.68 → 35.55 |               100 |
|     100 | Random        | 1.69 → 0.76 |            −0.88 | 35.24 → 35.34 |                98 |
|   1,000 | Contiguous    | 0.22 → 0.32 |            +0.10 | 35.14 → 35.38 |                 1 |
|   1,000 | Evenly spaced | 6.66 → 1.69 |            −4.97 | 36.50 → 36.02 |             1,000 |
|   1,000 | Random        | 6.65 → 1.90 |            −4.73 | 36.09 → 35.80 |               908 |

Both builds met all 1,080 deadlines each. Separate observations showed identical
write counts, one submission per update, and exactly 4,800 or 48,000 bytes (1×).
Picking checked two changed slots and the absence of stale geometry after each run.
The 0.10 ms change for 1,000 contiguous edits fell below the regression threshold.
An isolated repeat used three pairs with three 60-update windows per build per pair.
Median window p95 was 0.295 → 0.290 ms, with no misses.
See `.webgpu/contiguous-1000-1797305087752.json`.

#### Full playback and verification

The quick screen flagged a 1.05 ms increase in 2M cloud submission. The three-pair
verification found that metric stable (median paired delta −0.66 ms). Both builds met
all cloud and box deadlines at 1M and 2M points with 100 contiguous box edits at 30 Hz
and clouds at 10 Hz. The table shows pooled p95 times in ms.

| Points | Cloud submission | Box submission |  Box interval |
| -----: | ---------------: | -------------: | ------------: |
|     1M |      9.50 → 9.52 |    8.67 → 8.78 | 40.08 → 40.24 |
|     2M |    14.18 → 14.36 |  13.29 → 13.14 | 44.91 → 44.73 |

Both builds missed the 38 ms interval goal at both sizes and the 12 ms submission
goals at 2M. The scorer returned `improved` because of 1M seeks (−1.72 ms paired).
The comparison uses a different baseline and browser from steps 1 and 2. It leaves
those seek findings open. Camera response, picking, and scrubbing were stable.

All 2,216 unit tests, 70 benchmark tests, and 50 WebGPU checks passed. The WebGPU
runner skipped 20 checks for other modes. Lint, type checks, and type tests passed.
The resource report is `.webgpu/2026-12-15T03-14-16.793Z-check-report.json`.
Local reports use `.webgpu/perf/runs/2026-12-15T<time>Z/` with `report.md` and
`results.json`. Quick, scattered, and verification times were `03-14-37.174`,
`03-15-27.454`, and `03-17-12.544` UTC. No approved reference existed.

**Step 3 complete.** Scattered updates reduced CPU work in all three pairs.
The existing upload planner preserved the exact changed bytes.

### December 15, 2026—Step 4 (P1)—Codex and three Sol agents

The agents extended the [scattered comparison](DEVELOPMENT.md#compare-detection-marker-updates)
to arrows and repeated mesh instances, added WebGPU checks, and fixed mesh storage reuse.
Review also found that a mesh with only translucent instances still issued an opaque draw.
Scene now skips that draw. A mesh with opaque instances can still need both passes
because texture and material alpha can reduce instance opacity.

#### Resource and correctness checks

The baseline passed the arrow checks. The mesh test exposed two buffer replacements
when the active prefix shrank and regrew. It also recorded an extra opaque draw after
the only remaining instance became translucent. See
`.webgpu/2026-12-15T14-27-52.510Z-check-report.json`.

An independent WebGPU check changed the active mesh count from 10,000 to 9,999 and
back. Removing the last instance reduced the upload from 479,952 bytes to zero.
Restoring it reduced the upload from 480,000 to 48 bytes. A fully translucent set
used one geometry draw instead of two. A fully invisible set used none. See
`.webgpu/mesh-check-1797344785512.json` and `.webgpu/mesh-check-1797344970052.json`.

Meshes and arrows use the same rule for retaining allocated instance storage.
Color and picking draw only active records in each partition. While a mesh has zero
active instances, a new source or a pending edit invalidates stale storage. Its next
visible frame uploads a fresh prefix. An unchanged mesh can reuse its storage.

The two-layer checks verified that publishing one layer preserves the other layer's
geometry. Feature IDs follow the shared source mapping. The tests checked gaps,
pick results, opaque and translucent instance counts, and exact upload offsets.
The benchmark checks two edited records and one unchanged record. The first
color probe read a blank canvas after presentation. The runner now starts readback
in the final submission callback after recording its timestamp.

#### Native marker comparison

- Baseline `68897a5dc89a58ced42798a596cb6419b0d16955c85407eb661c2d11e6988096`
- Candidate `786c2fe842dfe0d5cd99e4eac7b2250d7571438cb5f154951cb52dee08aeae9c`

Chromium `159.0.8154.59` ran on an Apple M5 Pro with native Metal, AC power, a
display near 120 Hz, and a 1280 × 720 viewport at DPR 1. Both builds used the
same workload with 100 edits to 10,000 instances at 30 Hz. Each case ran three
pairs with eight warmup and 60 timed updates. The table gives median round p95
for the packed edits and publication in ms, baseline → candidate.

| Layer  | Edited field |  Contiguous | Evenly spaced | Seeded random |
| ------ | ------------ | ----------: | ------------: | ------------: |
| Arrows | Position     | 0.15 → 0.14 |   0.75 → 0.75 |   0.75 → 0.75 |
| Arrows | Orientation  | 0.14 → 0.13 |   0.79 → 0.75 |   0.81 → 0.74 |
| Arrows | Color        | 0.19 → 0.14 |   0.75 → 0.72 |   0.77 → 0.72 |
| Mesh   | Position     | 0.18 → 0.12 |   0.75 → 0.74 |   0.77 → 0.71 |
| Mesh   | Orientation  | 0.16 → 0.11 |   0.77 → 0.70 |   0.78 → 0.71 |
| Mesh   | Color        | 0.18 → 0.12 |   0.74 → 0.69 |   0.75 → 0.70 |

Both builds met all 3,240 scheduled deadlines each. Median paired CPU changes
ranged from −0.08 to +0.02 ms. The existing shared upload plan covered all 18
cases. Every observed update wrote 4,800 bytes (1×) in one submission. Adjacent,
evenly spaced, and random edits used 1, 100, and 98 writes respectively. No
static vertex or index writes or geometry allocations occurred after warmup.
These fixed-count runs measure steady editing. The resource checks above cover
the savings from count changes and skipping empty passes.

Two orientation cases had longer submission intervals in two of three pairs.
Random arrow edits went from 34.47 to 36.28 ms and contiguous mesh edits from
34.39 to 36.95 ms. Three more pairs with 180 timed updates per round showed
34.16 → 34.42 ms and 34.24 → 34.21 ms respectively, with no missed deadlines.
The slowdown did not repeat. See `.webgpu/orientation-1797345505896.json`.

#### Cube and playback checks

The first cube comparison failed its environment check after one pair (exit 3).
The repeat passed with all 1,080 updates on time per build. The table gives
median round p95 in ms and observed writes per update for both builds.
Each update used one submission and exactly 48 bytes per edited cube.

| Edits | Distribution  |    CPU time |      Interval | Writes |
| ----: | ------------- | ----------: | ------------: | -----: |
|   100 | Contiguous    | 0.22 → 0.22 | 34.30 → 34.34 |      1 |
|   100 | Evenly spaced | 0.75 → 0.76 | 34.13 → 34.27 |    100 |
|   100 | Seeded random | 0.80 → 0.77 | 34.27 → 33.95 |     98 |
| 1,000 | Contiguous    | 0.31 → 0.30 | 34.59 → 34.49 |      1 |
| 1,000 | Evenly spaced | 1.73 → 1.80 | 34.82 → 36.02 |  1,000 |
| 1,000 | Seeded random | 1.64 → 1.88 | 36.30 → 35.00 |    908 |

The quick screen passed. In three full playback pairs, both builds met all
7,200 cloud and box deadlines each. The scorer reported `improved` for seek
(median paired change −2.72 ms) and `stable` for all other metrics.
This comparison does not isolate the cause of the seek change. Both builds
missed the 38 ms box interval goal at both sizes and the 12 ms submission goals
at two million points. The table gives pooled p95 in ms.

|    Points | Cloud submission | Box submission |  Box interval |
| --------: | ---------------: | -------------: | ------------: |
| 1,000,000 |      9.49 → 9.62 |    8.83 → 8.99 | 40.15 → 40.07 |
| 2,000,000 |    14.30 → 14.59 |  13.68 → 13.96 | 45.31 → 45.00 |

The WebGPU checks passed in `.webgpu/2026-12-15T14-30-50.814Z-check-report.json`.
Find `report.md` and `results.json` under `.webgpu/perf/runs/2026-12-15T…Z/`
for quick (`14-31-34.390`), markers (`14-32-25.359`), cubes
(`14-37-18.133` rejected, `14-39-58.096` passed), and verify (`14-41-44.592`).
No approved reference existed.

**Step 4 complete.** Reuse mesh storage across count changes and skip empty
passes. Keep the shared upload planner for fixed counts. The measurements
showed no material CPU change there.

### December 15, 2026—Step 5 (P1)—Codex and three Sol agents

#### Starting behavior

The renderer used the active vertex count to size line storage. All six new WebGPU
checks reproduced the cost on the starting build. Adding one vertex to a 10,000-vertex
strip or loop allocated a buffer and wrote 400,040 bytes. Removing two vertices from
the original path during a backward seek wrote 399,920 bytes. Editing two vertices
without changing the count already wrote just 80 bytes. Picks and submission counts
passed. See `.webgpu/2026-12-15T15-40-51.813Z-check-report.json`.

#### Robot replay

The [SO-100 example](src/scene/replay.examples.ts) builds observed and commanded
paths once on load. It now uses `set(index, record)` to avoid keeping 1,924 unused
vertex handles. Reusing two RGBA tuples avoids a CSS color lookup and a canvas
pixel read for each vertex.

A local diagnostic ran the example's `buildPaths()` on the 962 recorded samples
after loading the URDF and meshes. Each of three browser sessions alternated the
original and revised functions for four warmups and 20 measured pairs. Both
paths matched the original bytes in every pair. The visual test now checks
the positions, widths, and colors of all 1,924 vertices against the replay fixture.

Changing how the example wrote the records while keeping CSS colors had little
effect (22.45 → 22.13 ms). With numeric colors, the median of the three session
medians fell from 22.41 to 18.60 ms. Median p95 fell from 23.77 to 19.88 ms.
In a separate breakdown, joint updates and jaw transforms took 18.03 ms, building
both vertex buffers took 0.35 ms, and assigning both sources took 0.07 ms.
These synchronous CPU measurements exclude drawing and video playback. See
`.webgpu/replay5-1797349234229.json` and `.webgpu/replay5-1797349313072.json`.

#### GPU storage and correctness

When a fixed-capacity path fits in one storage binding, Scene reserves space for
the path and uploads the active prefix. Draws, joins, and picking follow the
active count. A count limit can reduce the initial reservation. A shorter path
now keeps its buffer through a seek to zero and releases it on removal. The
tradeoff is up to 40 bytes of GPU storage per reserved vertex even when inactive.
If the reservation exceeds the device limit, storage can still grow with the
active count. Paths spanning two or more bindings keep the existing partitioning
for segment pairs, shared neighbors, and the closing edge of a loop.

Review found that a clipped upload after a source swap could leave a stale tail
available to another layer. A Chromium probe reproduced the stale pick with
the cache fix disabled at count limits of zero and two. Both cases passed with
the fix. Scene keeps the buffer for its owner and removes the incomplete snapshot
from the shared cache. Revealing a hidden edit uploads from the first stale
record through the newly visible end.

The six checks passed for strips, loops, and independent segments at both lengths.
Each operation submitted once and allocated zero geometry buffers. Picks checked
both sides of the edits, the old and new closing edges, and gaps between pairs.
The table gives bytes written in `.webgpu/2026-12-15T15-48-34.428Z-check-report.json`.

| Operation                                           |     Strip or loop | Independent segments |
| --------------------------------------------------- | ----------------: | -------------------: |
| Append one vertex or one pair                       |                40 |                   80 |
| Edit two adjacent vertices                          |                80 |                   80 |
| Seek back to two vertices below the original length |                 0 |                    0 |
| Restore the edited tail                             |               120 |                  160 |
| Replace 1,000 or 10,000 vertices                    | 40,000 or 400,000 |    40,000 or 400,000 |

Three unit tests initially expected the former active-size allocation and
destruction at zero. They now check reuse on refill and cleanup at disconnect.

#### Native trajectory comparison

- Baseline `786c2fe842dfe0d5cd99e4eac7b2250d7571438cb5f154951cb52dee08aeae9c`
- Candidate `96f7acb4d7e977aa39255978dafb257608ed721d0a0ba1254e2531cc202f0c77`

Both builds included the staged work through step 4. Chromium `159.0.8154.59`
ran on an Apple M5 Pro with Metal, AC power, a display near 120 Hz, and a
1280 × 720 viewport at DPR 1. The [trajectory comparison](DEVELOPMENT.md#compare-trajectory-updates)
used three alternating pairs of eight warmups and 60 measured updates. The table
gives median round p95 in ms, baseline → candidate. A separate observation measured
the first update after warmup.

| Starting vertices | Operation  |       Prepare |       Publish |    Uploaded bytes |
| ----------------: | ---------- | ------------: | ------------: | ----------------: |
|             1,000 | Append one | 0.005 → 0.005 | 0.060 → 0.060 |       40,040 → 40 |
|             1,000 | Edit eight | 0.005 → 0.005 | 0.080 → 0.090 |         320 → 320 |
|             1,000 | Replace    | 0.025 → 0.030 | 0.190 → 0.235 |   40,000 → 40,000 |
|            10,000 | Append one | 0.005 → 0.005 | 0.080 → 0.080 |      400,040 → 40 |
|            10,000 | Edit eight | 0.005 → 0.005 | 0.085 → 0.085 |         320 → 320 |
|            10,000 | Replace    | 0.180 → 0.245 | 1.000 → 1.155 | 400,000 → 400,000 |

Every candidate observation used one storage write, 1× the changed bytes, and zero
geometry allocations. The baseline allocated once per observed append. The gain is
in GPU resource reuse. Synchronous publication ends before the renderer uploads
the vertices. Full replacement still computes, validates, copies, and uploads each
vertex. Drawing also scales with the active segments and joins.

At 10,000 vertices, the median paired publication change for full replacement
was +0.135 ms. A second three-pair run measured +0.020 ms. Neither crossed the
1 ms threshold. The repeat confirmed the same upload and allocation counts.
Find both reports under `.webgpu/perf/runs/` in `2026-12-15T15-51-16.369Z`
and `2026-12-15T16-00-29.533Z`.

#### Playback verification

The quick screen passed. All three full comparisons used the same two builds,
the same browser workload, and the standard scoring thresholds. The table shows
median paired p95 changes in ms for one million points. Each build met all 7,200
cloud and box deadlines per comparison across both sizes. Each run found stable
submission times and intervals at two million points.

| Report time (UTC) |  Cloud |  Scrub | Verdict                                      |
| ----------------- | -----: | -----: | -------------------------------------------- |
| `15-52-45.174`    | +1.065 | +1.735 | Regression in cloud submission and scrubbing |
| `16-01-07.814`    | −0.892 | +0.970 | Inconclusive scrubbing                       |
| `16-13-17.814`    | −0.190 | −0.670 | Inconclusive scrubbing                       |

Only `geometry-renderer.js` changed in the production bundles. Playback uses
the shared renderer for points and cubes and has no line layers. The first
cloud finding did not repeat. Pooled across all nine rounds, cloud p95 was
8.97 → 8.89 ms and scrub p95 was 3.56 → 3.67 ms. These pooled values cannot
resolve the conflicting paired results.

Two diagnostics examined the scrub results.

- After the same 30-second playback, three pairs reversed the starting order
  and sampled 200 scrubs per build per round instead of 20. Paired p95 changes
  were −0.61, +1.20, and −0.01 ms. See `.webgpu/step5-scrubs-1797350949288.json`.
- An offline check compared each build with itself across all three pairs of
  reports. Between the first and third runs, the unchanged baseline produced a
  scrub regression of +1.25 ms. The unchanged candidate showed an improvement
  of 1.59 ms. These checks reuse samples and show variation with identical code.
  See `.webgpu/step5-repeat-controls-1797351657994.json`.

The final candidate met the 33 ms interaction goals. At one million points,
cloud, box, and interval p95 were 8.70, 7.65, and 39.35 ms. At two million
points they were 12.77, 11.73, and 43.35 ms. Both sizes missed the 38 ms
interval goal. The larger cloud missed 12 ms. The first comparison also
missed the 12 ms box goal at two million points (12.23 ms).

The build, lint, type checks, formatting, and Vale passed. All 2,227 unit tests,
75 performance harness tests, 368 CPU benchmarks, 10 focused visual tests, and
58 WebGPU checks passed. The runner skipped 20 checks for other modes.
Find `report.md` and `results.json` under `.webgpu/perf/runs/2026-12-15T…Z/`
using the times above or `15-51-54.111` for quick. No approved reference existed.

**Step 5 remains open for playback verification.** All four trajectory checks
passed. The repeated measurements did not establish a consistent slowdown,
but standard verification still reports inconclusive scrub timing. Calibrate
the scrub sample size on identical builds and controlled slowdowns before
changing this check.

### December 15, 2026—Seek and scrub calibration—Codex and two Sol agents

The original player started each request as soon as the previous pick finished.
In five pairs on build `96f7acb4d7e9`, the largest absolute scrub p95 difference
was 2.11 ms for the first 20 bursts and 0.36 ms for all 200. A seek pair still
differed by 1.43 ms at 200 samples. These are individual pairs from
`.webgpu/reliability-pilot-1797355883610.json`.

The [revised workload](DEVELOPMENT.md#calibrate-interaction-measurements)
uses 200 seeks and 200 scrub bursts per full round. It schedules requests at
five offsets across the refresh interval after pick checks finish. Timing still
runs from the final request through CPU submission. Every restore checks both
resident targets. The scorer retains all samples and the 1 ms and 5% thresholds.
The change affects the benchmark only. Compare builds within a run because
the request schedule changed.

On an Apple M5 Pro with Metal, Chromium `159.0.8154.59`, AC power, and a display
near 120 Hz, `calibrate` ran five independent comparisons of `96f7acb4d7e9`
against itself. Each side played one million points and 10,000 boxes for
eight seconds after a two-second warmup. Each row shows the median paired
p95 change in ms over three rounds. The synthetic columns add 1.5 ms to each
recorded candidate latency during scoring.

| Comparison |   Seek |  Scrub | Synthetic seek | Synthetic scrub |
| ---------: | -----: | -----: | -------------: | --------------: |
|          1 | −0.215 | −0.040 |          1.285 |           1.460 |
|          2 | −0.285 | +0.115 |          1.215 |           1.615 |
|          3 | −0.090 | +0.275 |          1.410 |           1.775 |
|          4 | +0.080 | +0.090 |          1.580 |           1.590 |
|          5 | +0.015 | −0.050 |          1.515 |           1.450 |

All ten observed results were stable. The scorer detected all ten synthetic
slowdowns. This checks sensitivity to a uniform delay on this machine. It
doesn't establish reliability for other hardware or playback metrics.
See `.webgpu/perf/runs/2026-12-15T17-35-09.780Z/` for the report and samples.

#### Step 5 playback verification after calibration

The original step 5 baseline `786c2fe842df` and candidate `96f7acb4d7e9` passed
both the quick screen and full verification on the same machine. Both used
browser workload `6792156d6106`. The full comparison found every metric stable.
Each build met all 7,200 deadlines. The table shows paired p95 changes in ms
for the interactions that prompted calibration.

| Metric | Round 1 | Round 2 | Round 3 | Median |
| ------ | ------: | ------: | ------: | -----: |
| Seek   |  −0.315 |  +0.345 |  +0.030 | +0.030 |
| Scrub  |  +0.210 |  +0.055 |  +0.310 | +0.210 |

The candidate missed the 38 ms box interval goal at one million points
(39.06 ms) and two million points (42.87 ms). At two million points, cloud
p95 was 12.07 ms against 12 ms. Box updates met 12 ms at both sizes in the
full run. The quick screen also missed that goal at two million points (12.34 ms).

All 104 harness tests, lint, formatting, and Vale passed. Wireit reused the
build, type checks, unit tests, and deterministic WebGPU checks. Native runs
verified screenshots, projections, and picks. Find the quick and full reports in
`.webgpu/perf/runs/2026-12-15T17-45-02.085Z/` and
`.webgpu/perf/runs/2026-12-15T17-45-55.263Z/`. No approved reference existed.

**Step 5 is complete.** Steps 1 and 2 retain their earlier findings until
their own builds pass verification with the revised workload.

### Recheck of steps 1 and 2

On December 15, 2026, Codex repeated fixed-size verification with the original
production snapshots. An isolated copy of the runner loaded each saved candidate
from its original report metadata in place of the current build. The runner
checked both snapshot hashes. The workload, scorer, and thresholds stayed the same
as in the step 5 recheck. The earlier variable-count, alternating-count, and label
measurements still apply to those builds.

| Step | Baseline       | Candidate      |
| ---: | -------------- | -------------- |
|    1 | `55b80b84a96b` | `87525d4de66a` |
|    2 | `87525d4de66a` | `f8663fc23132` |

Chromium `159.0.8154.107` used native Metal on an Apple M5 Pro on AC power,
at 1280 × 720, DPR 1, and about 120 Hz. Find the JSON and Markdown reports
under `.webgpu/perf/runs/2026-12-16T<time>Z/`. The times below use UTC.

The environment check rejected the first run (`02-51-53.248`) on its final
page. A separate frame probe showed variable callback intervals. With the
display awake, calibration on the updated browser (`03-01-08.302`) passed.
All ten results on build `96f7acb4d7e9` were stable and the scorer detected
all ten synthetic slowdowns. The largest absolute median difference was
0.410 ms. All runs used workload `6792156d6106`.

The table shows median paired changes in p95 at one million points, in ms.
Each round measured 200 seeks and 200 scrub bursts per build.

| Step | Playback        |   Seek |  Scrub | Verdict            | Report time    |
| ---: | --------------- | -----: | -----: | ------------------ | -------------- |
|    1 | Synchronous     | −0.135 | +0.120 | Pass               | `03-11-04.639` |
|    1 | Prepared        | −0.095 | −0.010 | Inconclusive at 2M | `03-19-15.730` |
|    2 | Synchronous     | +0.270 | +0.125 | Pass               | `03-27-25.774` |
|    1 | Prepared repeat | −0.030 | −0.095 | Improved at 2M     | `03-40-49.462` |

Neither synchronous comparison reproduced the earlier seek regression.
Step 1 seek changes were −0.300, −0.135, and +0.430 ms. Step 2 changes were
+0.270, −0.295, and +1.910 ms. Only one pair exceeded both thresholds.
**Step 2 is complete.**

Both synchronous candidates missed the 38 ms box interval goal at one million
points (39.88 and 40.12 ms). At two million points, both missed the 12 ms
cloud and box goals and the interval goal. Step 1 measured 13.58, 12.82,
and 44.51 ms, respectively. Step 2 measured 14.44, 13.65, and 45.42 ms.

Both completed prepared runs met every timing goal. At two million points,
cloud p95 changed by +1.500, −0.870, and −1.195 ms in the first run. Chromium
lost the page context during the next attempt (`03-35-44.463`). The full repeat
measured +1.276, −1.316, and −1.635 ms. The scorer found an improvement in
the repeat. The variation across runs limits confidence in its size.

In the repeat, the two-million-point candidate measured 4.75 ms for clouds,
4.74 ms for boxes, and 36.62 ms between box submissions at p95. At one million
and two million points, preparation took 5.46 and 8.96 ms at p95 and used
16 and 32 MB of spare storage. Each size published all 900 prepared scans
without cancellations or synchronous fallbacks.

Each build met all 7,200 deadlines in each completed comparison. Screenshots,
projections, and picks passed. Running the scorer again on the saved samples
reproduced all four verdicts. Wireit reused the harness and WebGPU test results. The capture stayed
unchanged and no approved reference existed. **Step 1 is complete.**

### December 15, 2026—Step 6 (P2)—Codex and three Sol agents

Repeated geometry scans dominated the cost of fitting a recording. Scene now keeps
one exact world-space result per queried point or primitive marker layer. Each query
checks selection and visibility again. A new publication, effective count change,
different world transform, or changed world radius triggers a fresh scan of that layer.
The cache holds no source bytes. Publication and rendering do no extra bounds work.

The first candidate (`27dcfbea4d12`) passed correctness checks but raised moving-parent
p95 from 9.57 to 32.41 ms at two million points. Merging internal extrema directly
avoided passing frozen snapshots into the vertex loop. A repeat (`f63c4bfb71ca`) still
took 12.60 ms against 9.42 ms. The final scan transforms every position and applies
the common radius once to the extrema. This keeps rotated geometry tight.

The native diagnostic compared `96f7acb4d7e9` with `5e04b1adcb92` using the seeded
player from workload `6792156d6106`. Chromium `159.0.8154.107` used native Metal on an
Apple M5 Pro on AC power at 1280 × 720, DPR 1, and about 120 Hz. Each cloud shared
a parent frame with 10,000 boxes. Three pairs alternated build order at each size.

Times in ms show baseline → candidate. The first two rows give medians of three
initial calls. Other rows give the median of three p95 values, each covering 30
submissions after six warmups. Query and fit timings measure separate CPU calls.
The last two rows measure parent motion through color submission.

| Operation                            |      1M points |       2M points |
| ------------------------------------ | -------------: | --------------: |
| First bounds query                   | 12.370 → 8.740 | 17.510 → 11.370 |
| First orbit fit                      |  0.625 → 0.640 |   0.635 → 0.635 |
| Unchanged bounds                     |  7.590 → 0.035 |  12.745 → 0.030 |
| Orbit fit with unchanged bounds      |  0.185 → 0.130 |   0.180 → 0.125 |
| Bounds after 100 box edits           |  5.625 → 2.650 |   9.495 → 2.395 |
| Bounds after moving the parent       |  5.525 → 4.365 |   9.480 → 6.120 |
| Move parent, query bounds, and refit |  9.020 → 9.210 |   9.780 → 8.470 |
| Move parent with a follow camera     |  9.185 → 9.470 |   9.500 → 9.100 |

All 1,308 fits matched the original bounds and kept all eight corners in view.
The follow camera tracked each 5 m offset without a bounds query. Both approaches
took about one refresh interval through submission. Keep `fitCamera()` unchanged.
Use it to frame a selection on demand and use follow for continuous tracking.

The [CPU benchmarks](DEVELOPMENT.md#measure-bounds-and-camera-fitting) also showed
lower mean times at two million points. A query after a parent rotation fell from
9.83 to 5.80 ms and a query after 100 box edits fell from 9.23 to 1.87 ms. See
`.webgpu/bounds-before.json` and `.webgpu/bounds-final.json`. The native diagnostic
reports under `.webgpu/` include `bounds-1797396584481.json`,
`bounds-1797396669900.json`, and `bounds-1797396801720.json` in order.

#### Playback verification for step 6

The separate fixed-size playback check publishes clouds at 10 Hz and edits 100 of
10,000 boxes at 30 Hz. It exercises camera motion and picking without calling
`getBounds()` or `fitCamera()`. Find the reports under
`.webgpu/perf/runs/2026-12-16T<time>Z/` using UTC. The quick screen passed
(`04-56-56.445`). The environment check rejected two attempts (`04-57-46.942`
and `05-03-46.048`). The second started at 127.06 Hz.

Both complete comparisons met all 7,200 deadlines per build. Screenshots, projections,
and picks passed. The table gives paired changes in p95 at one million points, in ms.

| Report time    | Camera by round        | Pick by round          | Verdict                    |
| -------------- | ---------------------- | ---------------------- | -------------------------- |
| `05-05-31.823` | −1.060, −0.250, +1.735 | −0.080, +0.180, −1.260 | Inconclusive camera timing |
| `05-13-48.998` | +0.565, −0.180, +0.020 | −0.720, −1.080, +1.325 | Inconclusive pick timing   |

Across six pairs, the median change was −0.080 ms for camera response and −0.400 ms
for picking. Running the scorer again reproduced both verdicts. Comparing the same
candidate between runs showed changes of −2.160 ms for camera response and +1.680 ms
for picking in round three. See `.webgpu/bounds-controls.json`. These observations
show variability and cannot establish a playback speedup.

Both builds missed the 38 ms box interval goal at both sizes and the 12 ms cloud and
box submission goals at two million points. In the repeat, candidate box intervals
were 40.16 and 44.58 ms p95. At two million points, candidate cloud and box p95 were
14.01 and 13.02 ms. All interaction times met their targets.

The build, type checks, lint, formatting, Vale, and performance harness checks passed.
All 2,231 unit tests, 15 focused visual tests, 11 bounds benchmarks, and 58 WebGPU
checks passed. The runner skipped 20 checks for other modes. No approved reference
existed. The original capture remains unchanged.

**Step 6 remains open for playback verification.** Calibrate camera and pick timing
on identical builds with controlled slowdowns before changing the workload. Keep
the original capture for the next comparison.

### December 16, 2026—Step 6 interaction calibration—Codex

With the original 100 requests per interaction, camera moves and picks repeated
every 300 ms. That period spans exactly 36 refresh intervals at 120 Hz. Applying
a 1.5 ms synthetic slowdown to the same-candidate camera deltas from the two
step 6 runs gave +2.010, +0.990, and −0.660 ms. Only one pair crossed 1 ms.

Six pilot runs used build `5e04b1adcb92` on an Apple M5 Pro with native Metal,
one million points, and 10,000 boxes. Each run scheduled 300 camera moves and
300 picks over 30 seconds. Five offsets spread both interactions across the
refresh cycle. The refresh probe sampled 121 intervals and measured 120.05 Hz
on all six pages. The 5% environment tolerance stayed unchanged.

The table shows the largest absolute difference in p95 across three pairs, in
ms. The first two columns use prefixes of the same runs. The last column uses
all samples. See `.webgpu/motion-pilot-1797460459876.json`.

| Interaction | First 100 | First 200 | All 300 |
| ----------- | --------: | --------: | ------: |
| Camera      |     1.045 |     0.310 |   0.465 |
| Pick        |     0.415 |     1.165 |   0.550 |

The [interaction calibration](DEVELOPMENT.md#calibrate-interaction-measurements)
now uses the full one-million-point verification schedule. Each comparison checks
all four interactions on identical builds and adds 1.5 ms to copies of candidate
samples. The regression thresholds remain 5% and 1 ms. The pilot used fewer
seeks and scrubs and serves only to select the motion schedule.

### December 17, 2026—Step 6 calibration results—Codex

Two complete runs each used five comparisons of three fresh pairs on build
`5e04b1adcb92` with workload `37fb091fdcba`. Chromium `159.0.8154.110` used
native Metal on an Apple M5 Pro on AC power at 1280 × 720, DPR 1, near 120 Hz.
Each pair used the same one-million-point recording and 10,000 boxes.

| Interaction | Stable on identical builds | Detected +1.5 ms | Largest absolute median p95 change |
| ----------- | -------------------------: | ---------------: | ---------------------------------: |
| Camera      |                      10/10 |            10/10 |                           0.480 ms |
| Pick        |                      10/10 |            10/10 |                           0.910 ms |
| Seek        |                       9/10 |             9/10 |                           1.730 ms |
| Scrub       |                       9/10 |            10/10 |                           0.455 ms |

Both combined calibration runs returned exit 2. In the first, seek p95 changed
by −1.730, −2.665, and +0.405 ms in comparison 2. The scorer reported an
improvement on identical code and missed the synthetic slowdown. In the repeat,
scrub p95 changed by −1.035, +1.260, and −0.330 ms in comparison 5. The scorer
detected all 20 slowdowns. Check repeatability again before using seek or scrub
timing to guide steps 9 and 10.

The local reports live under `.webgpu/perf/runs/`. The quick screen passed in
Chromium `159.0.8154.107` (`2026-12-17T22-51-01.781Z`). An interruption ended
`2026-12-17T22-51-56.972Z` after nine measurements. The two complete runs
started fresh (`2026-12-18T00-29-49.284Z` and `2026-12-18T00-52-46.879Z`).

#### Step 6 playback recheck

**Step 6 passed verification** in `2026-12-18T01-15-25.583Z`. Three paired
rounds used the original capture `96f7acb4d7e9`, candidate `5e04b1adcb92`, and
the same workload and environment as the complete calibration runs. Both builds
met all 7,200 deadlines at one and two million points combined. Screenshots,
projections, and picks passed. The scorer found no regression.

| Interaction | Baseline p95 | Candidate p95 | Median paired change |
| ----------- | -----------: | ------------: | -------------------: |
| Camera      |      7.67 ms |       7.83 ms |            +0.315 ms |
| Pick        |      8.06 ms |       8.02 ms |            −0.195 ms |
| Seek        |      6.50 ms |       7.06 ms |            +0.600 ms |
| Scrub       |      3.65 ms |       3.49 ms |            −0.105 ms |

Both builds missed the 38 ms box interval goal at both sizes. Candidate p95
intervals were 39.70 and 44.32 ms. At two million points both builds missed
the 12 ms submission goals. Candidate p95 was 14.31 ms for clouds and 13.40 ms
for boxes. The new interaction schedule changes the load at one million points.
Compare builds within the same workload.

All 113 harness tests and 375 CPU benchmarks passed. Wireit reused the production
build, unit tests, and deterministic WebGPU checks. Running the scorer again on
the saved samples reproduced the quick, calibration, and verification verdicts.
The original capture remains unchanged. No approved reference existed.

### December 17, 2026—Step 7 (P2)—Codex and three Sol agents

The [point conversion benchmarks](DEVELOPMENT.md#measure-sensor-and-tool-coordinates)
confirmed that 100 reads on a 64-joint chain took over 3 ms per batch.
Scene now shares the precise world matrices across synchronous point reads
in one scene. Each result remains a separate frozen tuple. Pose, constraint, parent,
and tree changes invalidate the evaluation. Scene uses `queueMicrotask()` to release
the tree observer and evaluation. The public API and render snapshots stay unchanged.

The first implementation returned stale coordinates after a scene detached, changed
pose, and reconnected in the same turn. Review also found that a diagnostic listener
could read the previous parents during name resolution. Both tests failed before
the fixes. Scene now tracks pose edits even while detached and discards earlier
reads when it publishes new parents.

The production comparison used baseline `5e04b1adcb92`, candidate `611dc6137582`,
and playback workload `37fb091fdcba`. Chromium `159.0.8154.110` ran on an Apple M5 Pro
with native Metal, AC power, a 1280 × 720 viewport, DPR 1, and a display near 120 Hz.

#### Step 7 point conversions

Each cell shows baseline → candidate CPU time in ms per batch, using the median
p95 across three alternating pairs. Each round ran 30 warmups and 100 timed batches
per case. The probe ran `await Promise.resolve()` between batches.
The moving cases changed the root position and orientation before timing.
Every batch checked exact coordinates and frozen,
independent results outside timing.

| Direction and query count | Parent |      6 joints |     32 joints |     64 joints |
| ------------------------- | ------ | ------------: | ------------: | ------------: |
| World, one per link       | Fixed  | 0.025 → 0.015 | 0.415 → 0.025 | 1.400 → 0.065 |
| World, one per link       | Moved  | 0.025 → 0.010 | 0.410 → 0.035 | 1.370 → 0.060 |
| World, 100 at tip         | Fixed  | 0.525 → 0.030 | 1.890 → 0.035 | 3.585 → 0.060 |
| World, 100 at tip         | Moved  | 0.535 → 0.035 | 1.850 → 0.035 | 3.680 → 0.065 |
| Local, one per link       | Fixed  | 0.020 → 0.010 | 0.405 → 0.025 | 1.400 → 0.060 |
| Local, one per link       | Moved  | 0.025 → 0.010 | 0.395 → 0.035 | 1.415 → 0.060 |
| Local, 100 at tip         | Fixed  | 0.530 → 0.025 | 1.865 → 0.035 | 3.630 → 0.060 |
| Local, 100 at tip         | Moved  | 0.535 → 0.030 | 1.930 → 0.035 | 3.595 → 0.060 |

Both builds took 0.020, 0.045, and 0.085 ms p95 to assign all joints in one record
at 6, 32, and 64 joints. The first world read after assignment took 0.010, 0.025,
and 0.045 ms on both builds. A separate control included cleanup and `await Promise.resolve()`
after every read. Across 50 groups of 32 reads, p95 of the group average rose
from 6 to 8, 22 to 24, and 43 to 44 microseconds per read. Use synchronous batches
when converting points for one pose.

Local files under `.webgpu/` include `frame-probe.mjs` and
`frame-1797561536670.json` for the final comparison. The earlier probe
`frame-1797561275689.json` preceded the diagnostic listener fix.
To repeat the local probe from `projects/scene` on AC power with the original capture,
run `WEBGPU_TEST_POWER_STATE=AC mise exec -- node --input-type=module < .webgpu/frame-probe.mjs`.

#### Step 7 playback verification

The quick screen and three paired verification rounds passed. Each build met all
7,200 deadlines across one and two million points at 10 Hz with 100 changes to
10,000 boxes at 30 Hz. The scorer found no playback regression. The fixed playback
workload checks general performance separately from the point conversion batches.

| Points    |        Cloud p95 |          Box p95 | Box interval p95 |
| --------- | ---------------: | ---------------: | ---------------: |
| 1 million |  10.02 → 9.87 ms |   9.45 → 9.51 ms | 40.36 → 40.26 ms |
| 2 million | 14.44 → 14.66 ms | 13.70 → 14.05 ms | 44.49 → 44.89 ms |

Both builds missed the 38 ms box interval goal at both sizes and the 12 ms
submission goals at two million points. At one million points, candidate p95
times for camera, pick, seek, and scrub were 7.63, 7.71, 7.14, and 4.16 ms.
All four met their goals. No approved reference existed.

The quick and verification reports live under `.webgpu/perf/runs/` in
`2026-12-18T02-39-25.158Z` and `2026-12-18T02-40-19.847Z`.

The build, lint, type checks, 2,235 unit tests, and five focused visual tests
passed. The visual checks covered all 1,924 recorded jaw-tip coordinates and
representative robot pixels. WebGPU passed 58 tests and skipped 20. See
`.webgpu/2026-12-18T02-38-29.146Z-check-report.json`. All 113 performance
harness tests passed in a separate run after Wireit reused the previous result.

All 399 CPU benchmarks passed, including 24 point cases. In
`.webgpu/frame-all.json`, 100 world reads on the fixed 64-joint tip averaged
0.044 ms with a 1.89% relative margin of error. The 0.1 ms timer resolution
limits tail precision in this suite. Use the production probe above for p95.
Step 8 checks 60 Hz joint updates during sensor playback.
