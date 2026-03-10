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

## FFmpeg Pipeline

Filter order:

1. `minterpolate` — frame interpolation on full uncropped frame
2. `crop` — spatial crop
3. `setpts` / `atempo` — speed adjustment

Interpolation first so motion estimation works on full frame. Speed last so final FPS is correct.

Filter string: `minterpolate=fps=<target>:mi_mode=mci:mc_mode=aobmc:vsbmc=1`

When "Original" is selected, the minterpolate filter is omitted.

## Architecture Changes

**Files modified (no new files):**

- `src/renderer/index.html` — Modal markup, remove "Keep Audio" from bottom bar
- `src/renderer/index.ts` — Export button shows dialog, passes `targetFps` via IPC
- `src/main/ffmpeg.ts` — Accept `targetFps`, inject minterpolate filter
- `src/main/main.ts` — Pass through `targetFps` in IPC handler

**IPC export message change:**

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
- Additional export options can be added to the same dialog
