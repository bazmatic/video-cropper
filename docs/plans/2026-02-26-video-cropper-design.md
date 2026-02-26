# Video Cropper — Design Document

A personal TypeScript/Electron app for spatially cropping and temporally trimming video files.

## Architecture

Single-window Electron app with three layers:

- **Main process** — file dialog handling, spawning FFmpeg for export, app lifecycle
- **Renderer process** — all UI: video preview, crop overlay, timeline scrubber, export button
- **FFmpeg binary** — bundled via `ffmpeg-static`, invoked as a child process

No backend server, no database, no config files. State lives in memory for the session.

### Data Flow

1. User clicks "Open" — main process opens native file dialog, sends file path to renderer
2. Renderer loads file into `<video>` element, displays UI controls
3. User defines crop rectangle and time range
4. User clicks "Export" — renderer sends parameters to main process via IPC — main process runs FFmpeg — progress reported back to renderer — "Done" notification with output path

## UI Layout

Single window, vertically stacked:

```
┌─────────────────────────────────────┐
│  [Open File]            filename.mp4│
├─────────────────────────────────────┤
│                                     │
│         Video Preview               │
│      ┌───────────┐                  │
│      │ crop rect │                  │
│      │ (draggable│                  │
│      │  handles) │                  │
│      └───────────┘                  │
│                                     │
├─────────────────────────────────────┤
│  ◄──[|─────────────|]──►  timeline  │
│     start          end              │
├─────────────────────────────────────┤
│  [Export]                  progress  │
└─────────────────────────────────────┘
```

- **Top bar:** "Open File" button, current filename
- **Video preview:** `<video>` element with `<canvas>` overlay for crop rectangle
- **Timeline scrubber:** horizontal track with draggable start/end handles
- **Bottom bar:** "Export" button, progress indicator

## Components

### Crop Overlay

- Canvas overlay sized to match the video element
- Crop rectangle initialized to full frame on file load
- Draggable corners/edges to resize, draggable interior to reposition
- Constrained to stay within video bounds
- Semi-transparent dark mask outside the crop area
- Coordinates mapped from display size to actual video resolution for FFmpeg

### Timeline Scrubber

- Custom HTML/CSS: styled `<div>` track with two absolutely-positioned handles
- Dragging a handle seeks the video to that timestamp
- Minimum 0.5s gap between start and end
- `mm:ss` labels above each handle

### Export Flow

- "Export" opens a native "Save As" dialog, defaulting to `<original-name>-cropped.mp4`
- FFmpeg command: `ffmpeg -i input -ss start -to end -vf "crop=w:h:x:y" -c:v libx264 -preset fast -crf 23 -c:a aac output.mp4`
- Progress parsed from FFmpeg stderr and shown in renderer
- Export button disabled during processing
- On completion: "Done!" notification with output path
- On failure: show FFmpeg stderr in an error dialog

## Tech Stack

- `electron` — app shell
- `typescript` — language
- `ffmpeg-static` — bundled FFmpeg binary
- `electron-builder` — packaging (optional)
- No UI framework — plain DOM manipulation

## Project Structure

```
video-cropper/
├── package.json
├── tsconfig.json
├── src/
│   ├── main/
│   │   ├── index.ts          # Main process, window creation, IPC handlers
│   │   └── ffmpeg.ts         # FFmpeg spawning, progress parsing, export logic
│   └── renderer/
│       ├── index.html        # Single page
│       ├── index.ts          # Entry point, wires up components
│       ├── styles.css        # All styling
│       ├── crop-overlay.ts   # Canvas-based crop rectangle logic
│       └── timeline.ts       # Timeline scrubber component
├── dist/                     # Compiled output
```

## Output

Hardcoded to MP4 with sensible defaults (libx264, CRF 23, AAC audio).

## Decisions

- `<video>` element for preview rather than custom frame extraction — covers MP4/WebM/MOV which is sufficient for a personal tool
- No UI framework — the app has ~5 interactive elements, plain DOM is simpler
- No webpack/vite — Electron loads local files directly, `tsc` is enough
