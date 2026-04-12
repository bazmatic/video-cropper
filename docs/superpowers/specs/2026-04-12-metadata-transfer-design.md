# Metadata Transfer on Export

## Summary

Preserve all metadata from the source video in the exported file so that ComfyUI workflow data, creation dates, and other embedded tags carry through.

## Problem

The current export pipeline in `src/main/ffmpeg.ts` transcodes video and audio without preserving any container-level metadata. ComfyUI-generated videos store their full workflow JSON in the `comment` metadata tag (~134KB), which is lost on export.

## Solution

Add `-map_metadata 0` to the ffmpeg output arguments in `runExport()`. This copies all format-level metadata from input stream 0 to the output container.

### What gets preserved

- ComfyUI workflow JSON in the `comment` tag
- Creation date, title, and other standard MP4 tags
- Any other format-level metadata present in the source container

### What doesn't need explicit handling

- **Stream-level metadata** (codec handler names, language tags) — ffmpeg copies these by default when streams are mapped
- **Filesystem timestamps** — not embedded in the container, outside scope

## Implementation

### File: `src/main/ffmpeg.ts`

Add `-map_metadata`, `0` to the ffmpeg argument array, in the output arguments section (after filters/codec settings, before the output path).

### No other changes needed

- No UI changes — metadata transfer is always-on
- No new dependencies
- No IPC changes
- No preload changes

## Verification

1. Export the sample ComfyUI video (`Final_upscaled__00003-audio.mp4`)
2. Run ffprobe on the output and confirm the `comment` tag contains the ComfyUI workflow JSON
3. Verify the exported video still plays correctly and crop/trim/speed settings are applied
