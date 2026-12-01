# November 2026 release video

Run these commands from the repository root after building the site and its package dependencies.

```shell
VIDEO_DIR=projects/site/video/releases/11-2026
RELEASE_DIR=projects/site/public/static/video/releases
VIDEO_TMP="${TMPDIR:-/tmp}/elements-release-video/11-2026"
RENDER_ROOT="$VIDEO_TMP/render-root"
mkdir -p "$RENDER_ROOT"
mise exec -- node .agents/skills/summarize-video-releases/scripts/compose-video.js \
  --storyboard "$VIDEO_DIR/storyboard.json" --out "$VIDEO_DIR/video.html"
mise exec -- node -e '
  const { readFileSync, writeFileSync } = require("node:fs");
  const file = process.argv[1];
  writeFileSync(file, readFileSync(file, "utf8").replace(/[ \t]+$/gm, ""));
' "$VIDEO_DIR/video.html"
mise exec -- node .agents/skills/summarize-video-releases/scripts/render-video.js \
  --root "$RENDER_ROOT" --html "$VIDEO_DIR/video.html" --out "$VIDEO_TMP/master.webm" \
  --poster "$RELEASE_DIR/11-2026.webp" --channel chrome --quality 52 --bitrate 650000
ffmpeg -i "$VIDEO_TMP/master.webm" -map 0:v:0 -c:v libvpx-vp9 -b:v 620k -crf 27 \
  -g 60 -row-mt 1 -tile-columns 2 -threads 8 -deadline good -cpu-used 5 \
  "$RELEASE_DIR/11-2026.webm"
```

The render uses Playwright `1.64.1`, Google Chrome `158.0.8127.91`, and Sharp `0.35.5`. Chrome displays syntax highlighting in Code Textarea. During recording, Workspace uses its scroll-label fallback because the video clock seeks in milliseconds. Playback of the composed page uses the browser’s normal scroll timeline.

The empty render root loads the published bundles for Core 2.28.4, Code 2.4.3, Foundations 1.3.1, Styles 2.2.0, and Themes 2.0.3 from `cdn.jsdelivr.net`. FFmpeg `9.0.2` compresses the browser render to a 2.73 MB VP9 WebM at 1920×1080 and 30 fps. The 52.6-second video contains 1,578 frames. The title poster is a lossless WebP at 1.6 seconds.

Dashboard and Workspace process scripted touch pointer events. Each touch indicator follows a 2.15-second drag and fades on release. Dashboard moves Step time to the lower-right slot, then expands Throughput across all four columns using its resize grip. Workspace docks Notes beside Preview. Code Textarea focuses its native textarea and types the retry setting one character at a time.

The virtual scrolling scene moves the grid through training jobs using the Virtual List element’s native scroll position. The demo displays the number of mounted rows from the element’s children alongside the total dataset size.

The text shimmer scene uses the Styles `nve-text` utility with the `shimmer` modifier to animate the status message.

## Feature snapshots

```shell
mise exec -- node .agents/skills/summarize-video-releases/scripts/render-video.js \
  --root "$RENDER_ROOT" --html "$VIDEO_DIR/video.html" --stills 12.2,19.4,26,32.5,37.5,43 --snapshots \
  --stills-dir "${TMPDIR:-/tmp}/elements-release-video/11-2026/snapshots" --channel chrome
```

Copy the lossless WebP files to `projects/site/public/static/video/releases/` using these names.

| Published file               | Seconds | Scene                  | Post heading                           |
| ---------------------------- | ------- | ---------------------- | -------------------------------------- |
| `11-2026-dashboard.webp`     | 12.2    | Rearrange panels       | Arrange and restore application panels |
| `11-2026-workspace.webp`     | 19.4    | Arrange your workspace | Arrange and restore application panels |
| `11-2026-virtual-grid.webp`  | 26.0    | Virtual scrolling      | Browse long lists and logs             |
| `11-2026-code-textarea.webp` | 32.5    | Edit source code       | Present and edit highlighted code      |
| `11-2026-meter.webp`         | 37.5    | Show shared capacity   | Show capacity and catch invalid totals |
| `11-2026-text-shimmer.webp`  | 43.0    | Show ongoing work      | Control previews and activity cues     |

The “Also in November” card covers Code Block headers and footers, Scroll Box navigation, Iframe sandbox controls, Ghost drag previews, animation timing for Tabs and Progress Ring, and menu keyboard fixes.
