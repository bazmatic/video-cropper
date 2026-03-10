# Frame Interpolation Feature Design

## Summary

Add frame interpolation to the video cropper export pipeline using FFmpeg's `minterpolate` filter. Users choose a target FPS (30, 60, 120, or Original) in an export settings dialog. "Original" means no interpolation. The architecture supports swapping in better backends (e.g., RIFE) later.

## Export Settings Dialog

When the user clicks "Export," a modal dialog appears before the save-file dialog:

- **Target FPS** dropdown: Original, 30, 60, 120
- **Interpolation method** label: "minterpolate" (read-only for now, becomes a selector when more backends are added)
- **Keep Audio** checkbox (moved from bottom bar)
- Cancel and Export buttons

"Original" skips interpolation entirely — current export behavior unchanged.

A warning note appears when any FPS other than Original is selected: "Frame interpolation can be very slow for long clips."

If the source video's FPS is >= the selected target, skip interpolation silently (treat as "Original").

## FFmpeg Pipeline

Filter order:

1. `minterpolate` — frame interpolation on full uncropped frame
2. `crop` — spatial crop
3. `setpts` / `atempo` — speed adjustment
4. `fps=<target>` — clamp output frame rate to target (required when speed != 1x to prevent doubled FPS)

Interpolation first so motion estimation works on full frame. The final `fps` filter ensures the output has the correct frame rate regardless of speed adjustments.

Filter string: `minterpolate=fps=<target>:mi_mode=mci:mc_mode=aobmc:vsbmc=1`

These parameters use motion-compensated interpolation (highest quality). `mi_mode=mci` does motion-compensated interpolation, `mc_mode=aobmc` uses adaptive overlapped block motion compensation, and `vsbmc=1` enables variable-size block motion compensation. This is slower than `mi_mode=blend` but produces far fewer artifacts.

When "Original" is selected (or source FPS >= target), the minterpolate and final fps filters are omitted.

**Source FPS detection:** Use `ffprobe -v error -select_streams v -of csv=p=0 -show_entries stream=r_frame_rate` to read the source frame rate before building the filter chain.

**Progress reporting:** The existing progress calculation (`outputDuration = duration / speed`) remains unchanged. minterpolate does not alter the output duration, only frame count. The progress bar may advance more slowly than expected for interpolated exports, but the time-based progress tracking remains accurate.

## Architecture Changes

**Files modified (no new files):**

- `src/renderer/index.html` — Modal markup, remove "Keep Audio" from bottom bar
- `src/renderer/index.ts` — Export button shows dialog, passes `targetFps` via IPC
- `src/renderer/preload.ts` — Pass through `targetFps` in IPC bridge
- `src/main/ffmpeg.ts` — Accept `targetFps`, detect source FPS via ffprobe, inject minterpolate filter. Validate `targetFps` is one of `[30, 60, 120, null]`.
- `src/main/index.ts` — Pass through `targetFps` in IPC handler

**IPC export message change:**

The `ExportParams` type is currently duplicated in `src/main/ffmpeg.ts` and `src/renderer/index.ts`. Add `targetFps` to both:

```ts
{
  inputPath: string
  outputPath: string
  crop: { x, y, w, h }
  startTime: number
  endTime: number
  speed: number
  keepAudio: boolean
  targetFps: number | null  // null = "Original"
}
```

## Future Extensibility

- Interpolation method selector (minterpolate, RIFE, etc.)
- Custom FPS input
- Fast vs quality presets (e.g., `mi_mode=blend` for speed)
- Additional export options can be added to the same dialog
