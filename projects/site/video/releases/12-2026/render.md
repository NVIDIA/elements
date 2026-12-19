# December 2026 release video

Run these commands from the repository root with the site dependencies built. The recording uses Playwright `1.64.1`, Chromium `156.0.8078.4`, and Sharp `0.35.6`. The workspace CLI catalog matches the December release tags, including Core 2.34.0 and Lint 2.11.0.

```shell
VIDEO_DIR=projects/site/video/releases/12-2026
SCRIPTS=.agents/skills/summarize-video-releases/scripts
RELEASE_DIR=projects/site/public/static/video/releases
VIDEO_TMP="$(mktemp -d)"
mise exec -- node "$SCRIPTS/compose-video.js" \
  --storyboard "$VIDEO_DIR/storyboard.json" --out "$VIDEO_DIR/video.html"
mise exec -- node -e '
  const fs = require("node:fs");
  const file = process.argv[1];
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(/[ \t]+$/gm, ""));
' "$VIDEO_DIR/video.html"
mise exec -- node projects/cli/dist/index.js api.validate --stdin < "$VIDEO_DIR/video.html"
mise exec -- node "$SCRIPTS/render-video.js" \
  --html "$VIDEO_DIR/video.html" --offline --out "$VIDEO_TMP/master.webm" \
  --poster "$RELEASE_DIR/12-2026.webp" --quality 40 --bitrate 700000
mise exec -- ffmpeg -i "$VIDEO_TMP/master.webm" -map 0:v:0 -c:v libvpx-vp9 \
  -b:v 680k -crf 25 -g 60 -row-mt 1 -tile-columns 2 -threads 8 -deadline good -cpu-used 5 \
  "$RELEASE_DIR/12-2026.webm"
```

The renderer used matching local builds for all packages. FFmpeg `9.0.2` compressed the browser render to a VP9 WebM. The video runs for 54.8 seconds at 1920×1080 and 30 frames per second. The poster shows the title at 1.6 seconds.

The opening and closing scenes use [snowfall.svg](assets/snowfall.svg) as a mask. Two layers drift at different speeds around the logo and text. Each scene starts the snowfall on its own entrance cue.

The two grid scenes share the pointer motion in [gestures.js](assets/gestures.js). Drag events on the handles move Camera replay to the first row and GPUs to the first column. The pointer stays on the handle to the right of the column label. The recording uses the leading edge of the lifted column to place GPUs before Job. A `draggable-drop` listener applies the new order to the grid, including the cells under each column header.

Page screenshots omit the browser’s drag image. The recording follows the pointer with a copy of the row or column from the rendered grid. The other items slide into place on the recording clock to avoid scaling the grid twice during a view transition.

The first list box switches between camera views. The second selects the front and fork cameras together.

The Dropdown Group scene sends pointer events to File, Export, and Image. Each trigger uses `interestfor` to open its menu. The recording draws the pointer and hover highlight above the native popovers so both remain visible as the pointer moves to PNG.

The Viewport demo uses three DetailSet slots to show layers from [winter.svg](assets/winter.svg) on a grid. The overview shows the village. The first zoom adds the star, garlands, and ornaments. The second adds twinkling lights, gifts, and falling snow. At each frame, [zoom.js](assets/zoom.js) calls `reveal()` to keep the artwork above the minimap. The slider and minimap follow the viewport scale. The pointer follows the slider thumb.

## Feature snapshots

```shell
mise exec -- node "$SCRIPTS/render-video.js" \
  --html "$VIDEO_DIR/video.html" --offline --stills 8.6,16.2,23.7,30.3,36.8,43.1 --snapshots \
  --stills-dir "$VIDEO_TMP/snapshots"
```

Copy the lossless WebP files to `projects/site/public/static/video/releases/` with the names below.

| Published file                | Seconds | Scene                     | Post heading                     |
| ----------------------------- | ------- | ------------------------- | -------------------------------- |
| `12-2026-grid-rows.webp`      | 8.6     | `Draggable Grid Rows`     | Move jobs between queues         |
| `12-2026-grid-columns.webp`   | 16.2    | `Draggable Grid Columns`  | Move jobs between queues         |
| `12-2026-listbox-single.webp` | 23.7    | `Listbox selection`       | Compare choices before selecting |
| `12-2026-listbox-multi.webp`  | 30.3    | `Listbox multi selection` | Compare choices before selecting |
| `12-2026-dropdown.webp`       | 36.8    | `Dropdown hover previews` | Preview submenus on hover        |
| `12-2026-detailset.webp`      | 43.1    | `Zoom for detail`         | Reveal detail as users zoom      |

The “Also in December” card covers transfers between lists, parser loading on demand, custom SVG icons, and the option to render trusted HTML in Markdown.
