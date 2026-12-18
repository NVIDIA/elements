# Scene API stress-test prompts

Give each agent the shared brief and one numbered prompt. Each prompt is a separate build task.

## Shared brief

Build a runnable browser demo using the public `@nvidia-elements/scene` APIs from this checkout for all 3D rendering. Put the demo code and fixtures in a new directory under `projects/scene/demos/`. Use deterministic generated data or local assets so evaluators can run the demo offline after installing the workspace dependencies. Make the opening view show the full scene, with controls that make the test cases easy to reproduce.

Include the launch command, the browser and viewport used for verification, and the observed result for each check. Capture a screenshot of the running demo if WebGPU is available.

Look up the APIs in the [Scene README](projects/scene/README.md), [Scene API docs](projects/site/src/docs/scene/), and [package exports](projects/scene/package.json).

Use the `nve` CLI and Elements skill for other non-scene APIs and pattern examples.

## 1. Twin tile-sorting robots

Build a ceramic tile sorting cell with two identical robots, a feed tray, and two output bins. Give each robot a rotating pedestal, a vertical lift, and a two-finger gripper. Use named model bodies and explicit parent-child joints for motion. Define the second finger as a mimic joint so the pair opens symmetrically. Reuse the same body and joint names in both models. Draw a live tool-tip marker and the recent tool path in world space.

Provide play, pause, and scrub controls for an eight-second scripted cycle. Let the operator drive each robot independently while paused. Show the selected tool tip's world coordinates and offer a camera fit for the selected robot.

- Place robot A at the world origin and robot B at `[4, 0, 0]`, with the same initial orientation. Set the yaw joint origin at `[0, 0, 0.4]` with a positive Z axis, start the lift at the yaw frame origin, and put the tool frame at `[1, 0, 0.2]` relative to the lift body. At zero yaw and lift, A's tool tip should be at `[1, 0, 0.6]`. At a yaw of `π/2` radians and a lift of `0.5` meters, it should be at `[0, 1, 1.1]`, within 1 mm. Place those poses at 0 and 4 seconds in the replay.
- Scrub from 4 seconds back to 0 twice. The tool positions should repeat, and the trail should reflect the selected replay time. With both robots paused at their rest pose, change A's joints and verify B's tip remains at `[5, 0, 0.6]`.
- Drive the lift past an authored upper limit. Show the Scene diagnostic and the out-of-range position, then return the lift to its allowed range.

## 2. Cold-storage rover telemetry

Build a cold-storage aisle with shelving, loading bays, a moving survey rover, and a live 65,536-point scan. Compose the rover, its offset sensor, and their annotations with named frames. Keep the scan's points in sensor-local coordinates while the rover and sensor turn. Show a world-space breadcrumb trail and provide both a rover-follow view and a fixed overhead view.

Generate telemetry at 10 Hz. Each accepted snapshot includes the rover pose, sensor pose, scan edits, and the next trail sample. Use a reusable packed point buffer and publish only the ranges changed by that tick. Bound the trail to the latest 300 samples. Provide controls to pause, advance one snapshot, and replay a short out-of-order delivery sequence.

- In a 10-second run after initialization, keep 65,536 active points and publish at most 256 changed point records per accepted tick. Report the observed point count and the largest publication total for one tick. After 350 accepted ticks, verify that the trail contains the latest 300 samples.
- Deliver sequence numbers 20, 22, and 21 in that order. The rover, sensor, scan, and trail must finish at the state for 22 together. Make all three snapshots visually distinct so a stale update is easy to spot.
- Pause and switch camera modes. Verify that the world trail stays fixed, the scan remains anchored to the sensor, and resuming continues from the paused state.

## 3. Spillway terrain survey

Build a reservoir spillway with a terrain height field, a survey route, and a marked staging zone. Generate a 33-column by 25-row grid with 1 m spacing and a local origin of `[-16, -12]`. Place the terrain in a translated frame with a 30-degree yaw. Drape the walking route onto the rendered surface with a small clearance. On a flat part of the site, mark the staging zone with a concave polygon whose hole leaves an existing structure visible. Use top and oblique views to make the route, slope, and hole easy to inspect.

Click the terrain to drop a survey pin and show local coordinates, the rendered elevation, the bilinear elevation, and the rendered slope. Include a fixed survey point for verifying the difference between the two elevation queries.

- Set the local sample height to 4 m at `(1, 1)` and 0 m at each of `(0, 0)`, `(1, 0)`, and `(0, 1)`. At the fixed survey point `(0.5, 0.5)`, the bilinear height should be 1 m and the rendered height should be 0 m. The pin should sit on the rendered surface.
- Click the slope from both camera views. Verify that the reported local coordinates and pin agree with the picked world position after the frame transform.
- Include a route branch that crosses the grid boundary. End its visible line at the edge and show that the elevation query outside the grid returns no sample.

## 4. Pump gallery feature inspector

Build a district-heating pump gallery with parallel pipe runs, repeated valves, and in-scene equipment labels. Use line segments for pipe runs, instanced geometry for valves, and Scene labels for equipment tags. Provide hover feedback, click selection, and an equipment list that can select the same features. Use stable feature IDs to connect all three pick target kinds to application records. Anchor the selected feature's readout in the viewport as the camera moves.

Add a translucent service cover in front of one valve. Make the cover noninteractive. Provide an inspection camera preset that puts the cover and valve under the same pointer position, plus a control that filters and reverses the order of the valve records.

- Pick one valve, one pipe segment, and one label. Report each target kind and feature ID, and show how they resolve to the correct equipment records.
- At the overlap point, an explicit `scene.pick()` should identify the cover, while a routed Scene click should select the valve behind it. Verify that dragging to orbit across the same point preserves the current selection.
- Select a valve, reverse the buffer order, and remove a different valve with the filter. The surviving selection should stay on the same feature and agree with the equipment list. Filter out the selected valve and verify the selection and its readout clear.

## 5. Wind tunnel wing deflection

Build a wind tunnel test bench with an indexed wing mesh, a matching unloaded reference wing, and a fixed deflection ruler. Apply a locally generated texture with asymmetric panel markings so UV orientation is visible. Give the operator a load slider that bends the outer wing while the root stays fixed. Reuse the live wing's vertex arrays and publish only the changed geometry ranges once the initial capture completes.

Add a separate calibration fixture that loads small local STL files with visibly different silhouettes. Provide a deterministic way to start a slow load and immediately replace it with a faster load. Include a missing or malformed STL case and a way to recover by selecting a valid asset.

- At maximum load, the live wing tip should rise 0.25 m, the root and reference should stay fixed, and the markings should move with the surface. Mutate one additional vertex outside the published range. Verify that the visible vertex moves only when you publish its range.
- Start the slow STL load, then select the fast asset. After both requests settle, the fixture should show the fast asset, and the superseded load should report cancellation.
- Select the invalid asset and surface its load error in the demo. Then load a valid asset and verify that the fixture recovers while the wing controls remain usable.

## 6. Autonomous vehicle perception at dusk

Build a dusk replay of an autonomous vehicle approaching a tram crossing. Model the tram rails, bright lane markings, a delivery van, and a cyclist who crosses behind the van. Show synthetic laser scan returns, outlined 3D detection boxes, and a translucent ribbon for the vehicle's planned path. Use solid and dashed lines to distinguish measured and predicted motion. Frame the opening view above the intersection so the occlusion and the paths on either side are easy to see.

Provide a sensor-height view, an overhead view, and a scrubber. Attach raw returns to the moving sensor frame and keep the mapped lanes and track history in world space. Let the viewer toggle raw and fused layers independently.

- Give the sensor a clear view of the cyclist at 2 and 6 seconds, with the van entirely blocking that view at 4 seconds. At 4 seconds, the raw layer should show returns from the van and none from the cyclist, while the fused layer shows a predicted track. Keep the cyclist's feature ID across all three checkpoints.
- From the overhead view, pause at the occlusion and toggle each layer. Verify that the path ribbon still follows the road, and the cyclist's historical trail stays fixed when the ego vehicle turns.
- Scrub backward to the first detection and switch to the sensor-height view. Verify that the scan points align with the visible vehicle surfaces and that switching views preserves the selected replay time.

## 7. Crosswind approach at blue hour

Build a replay of a passenger jet on final approach with a procedural airframe, a runway with threshold and edge lights, and a sequence of bright rectangular approach gates above the runway's center line. Show the jet's ground track and direction of travel alongside its nose heading so a crosswind correction is visible from above.

Provide an oblique overview, a chase view, and a cockpit view. Attach the cockpit camera to a named airframe frame so it inherits bank and pitch. Use Scene bounds to fit the runway and approach gates in the overview. Use scripted poses and provide a scrubber with named checkpoints.

- Put the threshold at the world origin and run the runway's center line along positive X. At the gate 1,000 m before the threshold, verify that a 3-degree reference approach puts the gate center at about 52.4 m above the runway. The gates and approach lights should form a readable corridor from the opening view.
- At a crosswind checkpoint, point the nose 12 degrees away from the ground-track direction. Show the angular difference in the overview. Scrub to a banked pose and verify that the cockpit view banks with the airframe while the runway geometry stays fixed in world space.
- Refit the overview after changing the viewport from 16:9 to 4:3. Verify that the runway and gates remain in view and that switching to the cockpit preserves the replay time.

## 8. Datacenter cooling incident

Build a cutaway of a two-floor datacenter with 192 instanced racks, overhead coolant manifolds, and visible supply and return pipes. Use subdued structural geometry and color the racks by inlet temperature, from cool teal to hot amber. Animate a scripted cooling incident that reveals a hot row and its coolant branch. Show a live overview and a second Scene viewport that holds a reference capture of the same racks.

Share the packed rack source across the corresponding layers in both viewports. Give each viewport its own camera and publication controls. Allow the operator to hide the upper floor and trace a selected rack to its manifold in either view.

- Raise eight adjacent racks on the lower floor from 24 °C to 36 °C and publish their changed records to the live view. Verify that those eight racks change color and all eight reference racks still report 24 °C.
- Select one hot rack in the live view and trace its supply and return path in both views. Verify that the highlight leaves the reference temperatures intact. Then explicitly refresh the reference and check that it shows 36 °C for all eight racks.
- Hide the upper floor in the live view. Verify that the lower-floor pipes become visible, hidden racks no longer receive picks in that view, and the reference viewport keeps its own floor visibility and camera.

## 9. Exoplanet transit observatory

Build a star system with a seeded field of background stars, a warm stellar disk, and two planets with distinct orbital planes. Show the orbital geometry in an oblique overview and provide a separate orthographic telescope view. Animate a transit that turns a small planet into a crisp silhouette sweeping across the star. Mark first contact, mid-transit, and last contact on the scrubber.

Use a stellar radius of 1 unit, an inner planet radius of 0.1 units, and a circular inner orbit of radius 6 in the XY plane. Put the star at the origin and point the telescope along negative X. Show the predicted fractional dimming for a uniform stellar disk.

- At first and last contact, verify that the projected center separation is 1.1 units and the inner planet is on the observer's side of the star. At mid-transit, the silhouette should cross the center of the disk and the predicted dimming should reach 1%.
- Advance half an inner orbit from mid-transit. The projected planet center should line up with the star again, but the stellar disk should fully obscure the planet and the predicted dimming should return to 0%.
- Scrub from first contact through last contact in both views. Verify that the orbital marker and telescope silhouette agree at the same replay time. Fit the overview to the star and orbits so the distant background points do not determine the camera distance.

## 10. Earth observation swath explorer

Build a textured globe with a latitude and longitude grid, a small observation satellite, and a bright ground swath that wraps over the planet. Generate the globe texture locally. Draw the sensor's field of view as translucent geometry that visibly meets the globe when the sensor points at Earth. Provide a wide orbital view and a close view for inspecting the footprint.

Use a spherical Earth of radius 1 and a satellite orbit of radius 1.2 in the demo's scene units. Give the globe its own rotating frame. Compute the swath in globe-local coordinates, and use a Scene pointer ray to probe the visible surface and report latitude and longitude. Measure longitude from positive X toward positive Y in the globe frame. Include presets for a nadir observation, a date-line crossing, and a look past the horizon.

- At the nadir checkpoint, place the satellite at world `[1.2, 0, 0]` and the globe at zero rotation, with the prime meridian crossing positive X. The center ray should intersect at `[1, 0, 0]` and report latitude 0° and longitude 0°. With the satellite held in place, rotate the globe 90 degrees about positive Z and verify that the same world point reports longitude −90°.
- Step across the date line at the equator from +179° to −179° longitude. The ribbon should stay continuous along the two-degree arc, with earlier swath samples fixed to their globe-local locations as Earth rotates.
- Aim the sensor past the horizon. Show which rays miss Earth and trim the footprint to the rays that hit. Probe a point on the visible globe and then the adjacent sky. The first should report globe coordinates, and the second should clear the readout.
