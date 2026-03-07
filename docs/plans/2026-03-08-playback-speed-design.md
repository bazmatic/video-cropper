# Playback Speed Controls — Design

## Overview

Add a speed slider and "Keep audio" checkbox to the video-cropper app. Speed affects both the in-app preview and the exported video.

## UI

Add to `#bottom-bar` in `index.html`, between the Export button and progress bar:

- `<input type="range">` — min=0.25, max=3, step=0.25, default=1
- A label displaying the current value (e.g. `1×`)
- `<input type="checkbox">` labeled "Keep audio"

All controls disabled until a video is loaded (same as Export button).

## Preview Behavior

On slider change, set `video.playbackRate` to the selected value immediately. The "Keep audio" checkbox has no effect on preview (video element is muted).

## Export Behavior

Pass `speed: number` and `keepAudio: boolean` to `ExportParams`.

In `ffmpeg.ts`:
- Append `setpts=1/speed*PTS` to the `-vf` filter (alongside existing crop filter)
- If `keepAudio` is true: build a `-af` filter chain using `atempo`. Since FFmpeg's `atempo` is limited to 0.5×–2×, chain filters for extreme speeds:
  - 0.25× → `atempo=0.5,atempo=0.5`
  - 0.5× → `atempo=0.5`
  - 1× → no `-af` needed
  - 2× → `atempo=2.0`
  - 3× → `atempo=2.0,atempo=1.5`
- If `keepAudio` is false: add `-an` to strip audio

## Files Changed

- `src/renderer/index.html` — add slider, label, checkbox to bottom bar
- `src/renderer/index.ts` — wire up slider (playbackRate) and pass speed/keepAudio to export
- `src/main/ffmpeg.ts` — handle speed/keepAudio in FFmpeg args
