# Video Cropper Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a TypeScript/Electron app that lets users open a video file, visually crop a region and select a time range, then export via FFmpeg.

**Architecture:** Single-window Electron app. Main process handles file dialogs and FFmpeg child process. Renderer process handles all UI with a `<video>` element, canvas crop overlay, and timeline scrubber. IPC bridges the two.

**Tech Stack:** Electron, TypeScript, ffmpeg-static, plain DOM (no UI framework), tsc (no bundler)

---

### Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `src/main/index.ts`
- Create: `src/renderer/index.html`
- Create: `src/renderer/index.ts`
- Create: `src/renderer/styles.css`

**Step 1: Initialize npm and install dependencies**

```bash
cd /Users/barryearsman/projects/video-cropper
npm init -y
npm install electron --save-dev
npm install ffmpeg-static
```

**Step 2: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "commonjs",
    "lib": ["ES2020", "DOM"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "sourceMap": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

**Step 3: Create minimal main process**

Create `src/main/index.ts`:

```typescript
import { app, BrowserWindow } from "electron";
import * as path from "path";

function createWindow(): void {
  const win = new BrowserWindow({
    width: 960,
    height: 720,
    webPreferences: {
      preload: path.join(__dirname, "..", "renderer", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  app.quit();
});
```

**Step 4: Create preload script**

Create `src/renderer/preload.ts`:

```typescript
import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  openFile: () => ipcRenderer.invoke("open-file"),
  exportVideo: (params: {
    inputPath: string;
    outputPath: string;
    crop: { x: number; y: number; w: number; h: number };
    startTime: number;
    endTime: number;
  }) => ipcRenderer.invoke("export-video", params),
  saveDialog: (defaultName: string) =>
    ipcRenderer.invoke("save-dialog", defaultName),
  onExportProgress: (callback: (progress: number) => void) => {
    ipcRenderer.on("export-progress", (_event, progress) =>
      callback(progress)
    );
  },
});
```

**Step 5: Create minimal HTML shell**

Create `src/renderer/index.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; media-src 'self' file:; style-src 'self' 'unsafe-inline'">
  <title>Video Cropper</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <div id="top-bar">
    <button id="open-btn">Open File</button>
    <span id="filename">No file selected</span>
  </div>

  <div id="video-container">
    <video id="video" muted></video>
    <canvas id="crop-canvas"></canvas>
  </div>

  <div id="timeline-container">
    <div id="timeline-track">
      <div id="timeline-range"></div>
      <div id="handle-start" class="timeline-handle"></div>
      <div id="handle-end" class="timeline-handle"></div>
    </div>
    <span id="time-start-label">00:00</span>
    <span id="time-end-label">00:00</span>
  </div>

  <div id="bottom-bar">
    <button id="export-btn" disabled>Export</button>
    <div id="progress-container" style="display:none;">
      <div id="progress-bar"></div>
    </div>
  </div>

  <script src="index.js"></script>
</body>
</html>
```

**Step 6: Create minimal renderer entry point**

Create `src/renderer/index.ts`:

```typescript
// Entry point — wired up in subsequent tasks
console.log("Video Cropper renderer loaded");
```

**Step 7: Create base styles**

Create `src/renderer/styles.css`:

```css
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #1e1e1e;
  color: #e0e0e0;
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
  user-select: none;
}

#top-bar {
  display: flex;
  align-items: center;
  padding: 8px 12px;
  gap: 12px;
  background: #2a2a2a;
  border-bottom: 1px solid #3a3a3a;
}

#top-bar button {
  padding: 6px 16px;
  background: #0078d4;
  color: white;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 13px;
}

#top-bar button:hover {
  background: #1a8ae8;
}

#filename {
  font-size: 13px;
  color: #999;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

#video-container {
  flex: 1;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #111;
  overflow: hidden;
}

#video {
  max-width: 100%;
  max-height: 100%;
}

#crop-canvas {
  position: absolute;
  pointer-events: auto;
  cursor: crosshair;
}

#timeline-container {
  position: relative;
  padding: 16px 20px;
  background: #2a2a2a;
  border-top: 1px solid #3a3a3a;
}

#timeline-track {
  position: relative;
  height: 8px;
  background: #555;
  border-radius: 4px;
  cursor: pointer;
}

#timeline-range {
  position: absolute;
  height: 100%;
  background: #0078d4;
  border-radius: 4px;
}

.timeline-handle {
  position: absolute;
  top: 50%;
  width: 14px;
  height: 24px;
  background: white;
  border: 2px solid #0078d4;
  border-radius: 3px;
  transform: translate(-50%, -50%);
  cursor: ew-resize;
  z-index: 2;
}

#time-start-label,
#time-end-label {
  position: absolute;
  top: 0;
  font-size: 11px;
  color: #999;
}

#time-start-label {
  left: 20px;
}

#time-end-label {
  right: 20px;
}

#bottom-bar {
  display: flex;
  align-items: center;
  padding: 8px 12px;
  gap: 12px;
  background: #2a2a2a;
  border-top: 1px solid #3a3a3a;
}

#export-btn {
  padding: 6px 16px;
  background: #0078d4;
  color: white;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 13px;
}

#export-btn:disabled {
  background: #555;
  cursor: not-allowed;
}

#export-btn:not(:disabled):hover {
  background: #1a8ae8;
}

#progress-container {
  flex: 1;
  height: 6px;
  background: #555;
  border-radius: 3px;
  overflow: hidden;
}

#progress-bar {
  height: 100%;
  width: 0%;
  background: #0078d4;
  transition: width 0.2s;
}
```

**Step 8: Add npm scripts to package.json**

Add to `package.json` scripts:

```json
{
  "scripts": {
    "build": "tsc",
    "start": "tsc && electron dist/main/index.js"
  }
}
```

**Step 9: Verify it compiles and launches**

```bash
npm run start
```

Expected: An Electron window opens showing the HTML layout with dark theme. No functionality yet.

**Step 10: Commit**

```bash
git add -A
git commit -m "feat: project scaffolding with Electron shell and base UI layout"
```

---

### Task 2: File Open Dialog & Video Loading

**Files:**
- Modify: `src/main/index.ts`
- Modify: `src/renderer/index.ts`

**Step 1: Add IPC handler for file open in main process**

Add to `src/main/index.ts`, after the `createWindow` call inside `app.whenReady().then(...)`:

```typescript
import { dialog, ipcMain } from "electron";

ipcMain.handle("open-file", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openFile"],
    filters: [
      { name: "Video Files", extensions: ["mp4", "mov", "webm", "mkv", "avi"] },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});
```

**Step 2: Wire up Open button in renderer**

Replace `src/renderer/index.ts` content:

```typescript
declare global {
  interface Window {
    electronAPI: {
      openFile: () => Promise<string | null>;
      exportVideo: (params: ExportParams) => Promise<{ success: boolean; error?: string }>;
      saveDialog: (defaultName: string) => Promise<string | null>;
      onExportProgress: (callback: (progress: number) => void) => void;
    };
  }
}

interface ExportParams {
  inputPath: string;
  outputPath: string;
  crop: { x: number; y: number; w: number; h: number };
  startTime: number;
  endTime: number;
}

const video = document.getElementById("video") as HTMLVideoElement;
const openBtn = document.getElementById("open-btn") as HTMLButtonElement;
const filenameSpan = document.getElementById("filename") as HTMLSpanElement;
const exportBtn = document.getElementById("export-btn") as HTMLButtonElement;

let currentFilePath: string | null = null;

openBtn.addEventListener("click", async () => {
  const filePath = await window.electronAPI.openFile();
  if (!filePath) return;

  currentFilePath = filePath;
  const name = filePath.split("/").pop() || filePath;
  filenameSpan.textContent = name;

  video.src = `file://${filePath}`;
  video.load();

  video.addEventListener("loadedmetadata", () => {
    exportBtn.disabled = false;
    // Crop overlay and timeline initialization will happen here
  }, { once: true });
});
```

**Step 3: Verify it works**

```bash
npm run start
```

Expected: Click "Open File," select a video, see the filename appear and the video load in the preview area. Export button becomes enabled.

**Step 4: Commit**

```bash
git add -A
git commit -m "feat: file open dialog and video loading"
```

---

### Task 3: Crop Overlay

**Files:**
- Create: `src/renderer/crop-overlay.ts`
- Modify: `src/renderer/index.ts`

**Step 1: Create the CropOverlay class**

Create `src/renderer/crop-overlay.ts`:

```typescript
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type DragMode =
  | "none"
  | "move"
  | "nw" | "ne" | "sw" | "se"
  | "n" | "s" | "e" | "w";

const HANDLE_SIZE = 8;

export class CropOverlay {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private video: HTMLVideoElement;
  private rect: CropRect = { x: 0, y: 0, w: 0, h: 0 };
  private dragMode: DragMode = "none";
  private dragStart = { x: 0, y: 0 };
  private rectAtDragStart: CropRect = { x: 0, y: 0, w: 0, h: 0 };

  constructor(canvas: HTMLCanvasElement, video: HTMLVideoElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.video = video;

    this.canvas.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("mouseup", this.onMouseUp);
  }

  /** Call after video loadedmetadata to size canvas and init crop rect */
  init(): void {
    this.syncCanvasSize();
    this.rect = { x: 0, y: 0, w: this.canvas.width, h: this.canvas.height };
    this.draw();
  }

  /** Re-sync canvas size to video element dimensions */
  syncCanvasSize(): void {
    const bounds = this.video.getBoundingClientRect();
    this.canvas.width = bounds.width;
    this.canvas.height = bounds.height;
    this.canvas.style.left = `${this.video.offsetLeft}px`;
    this.canvas.style.top = `${this.video.offsetTop}px`;
    this.canvas.style.width = `${bounds.width}px`;
    this.canvas.style.height = `${bounds.height}px`;
  }

  /** Get crop rect mapped to actual video resolution */
  getCropForExport(): CropRect {
    const displayW = this.canvas.width;
    const displayH = this.canvas.height;
    const videoW = this.video.videoWidth;
    const videoH = this.video.videoHeight;
    const scaleX = videoW / displayW;
    const scaleY = videoH / displayH;

    return {
      x: Math.round(this.rect.x * scaleX),
      y: Math.round(this.rect.y * scaleY),
      w: Math.round(this.rect.w * scaleX),
      h: Math.round(this.rect.h * scaleY),
    };
  }

  private draw = (): void => {
    const { width, height } = this.canvas;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, width, height);

    // Dark mask outside crop area
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    ctx.fillRect(0, 0, width, height);
    ctx.clearRect(this.rect.x, this.rect.y, this.rect.w, this.rect.h);

    // Crop border
    ctx.strokeStyle = "white";
    ctx.lineWidth = 2;
    ctx.strokeRect(this.rect.x, this.rect.y, this.rect.w, this.rect.h);

    // Corner handles
    ctx.fillStyle = "white";
    const corners = this.getCorners();
    for (const [cx, cy] of corners) {
      ctx.fillRect(cx - HANDLE_SIZE / 2, cy - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
    }
  };

  private getCorners(): [number, number][] {
    const { x, y, w, h } = this.rect;
    return [
      [x, y], [x + w, y],
      [x, y + h], [x + w, y + h],
    ];
  }

  private hitTest(mx: number, my: number): DragMode {
    const { x, y, w, h } = this.rect;
    const hs = HANDLE_SIZE;

    // Corners
    if (Math.abs(mx - x) < hs && Math.abs(my - y) < hs) return "nw";
    if (Math.abs(mx - (x + w)) < hs && Math.abs(my - y) < hs) return "ne";
    if (Math.abs(mx - x) < hs && Math.abs(my - (y + h)) < hs) return "sw";
    if (Math.abs(mx - (x + w)) < hs && Math.abs(my - (y + h)) < hs) return "se";

    // Edges
    if (Math.abs(my - y) < hs && mx > x && mx < x + w) return "n";
    if (Math.abs(my - (y + h)) < hs && mx > x && mx < x + w) return "s";
    if (Math.abs(mx - x) < hs && my > y && my < y + h) return "w";
    if (Math.abs(mx - (x + w)) < hs && my > y && my < y + h) return "e";

    // Interior
    if (mx > x && mx < x + w && my > y && my < y + h) return "move";

    return "none";
  }

  private onMouseDown = (e: MouseEvent): void => {
    const bounds = this.canvas.getBoundingClientRect();
    const mx = e.clientX - bounds.left;
    const my = e.clientY - bounds.top;

    this.dragMode = this.hitTest(mx, my);
    if (this.dragMode === "none") return;

    this.dragStart = { x: mx, y: my };
    this.rectAtDragStart = { ...this.rect };
  };

  private onMouseMove = (e: MouseEvent): void => {
    const bounds = this.canvas.getBoundingClientRect();
    const mx = e.clientX - bounds.left;
    const my = e.clientY - bounds.top;

    // Update cursor
    if (this.dragMode === "none") {
      const mode = this.hitTest(mx, my);
      this.canvas.style.cursor = this.cursorForMode(mode);
    }

    if (this.dragMode === "none") return;

    const dx = mx - this.dragStart.x;
    const dy = my - this.dragStart.y;
    const r = { ...this.rectAtDragStart };
    const maxW = this.canvas.width;
    const maxH = this.canvas.height;

    if (this.dragMode === "move") {
      r.x = Math.max(0, Math.min(maxW - r.w, r.x + dx));
      r.y = Math.max(0, Math.min(maxH - r.h, r.y + dy));
    } else {
      if (this.dragMode.includes("w")) {
        const newX = Math.max(0, r.x + dx);
        r.w = r.w + (r.x - newX);
        r.x = newX;
      }
      if (this.dragMode.includes("e")) {
        r.w = Math.min(maxW - r.x, r.w + dx);
      }
      if (this.dragMode.includes("n")) {
        const newY = Math.max(0, r.y + dy);
        r.h = r.h + (r.y - newY);
        r.y = newY;
      }
      if (this.dragMode.includes("s")) {
        r.h = Math.min(maxH - r.y, r.h + dy);
      }

      // Minimum crop size of 20px
      if (r.w < 20) r.w = 20;
      if (r.h < 20) r.h = 20;
    }

    this.rect = r;
    this.draw();
  };

  private onMouseUp = (): void => {
    this.dragMode = "none";
  };

  private cursorForMode(mode: DragMode): string {
    switch (mode) {
      case "nw": case "se": return "nwse-resize";
      case "ne": case "sw": return "nesw-resize";
      case "n": case "s": return "ns-resize";
      case "e": case "w": return "ew-resize";
      case "move": return "move";
      default: return "crosshair";
    }
  }
}
```

**Step 2: Wire up crop overlay in renderer index.ts**

Add to `src/renderer/index.ts` after the imports area:

```typescript
import { CropOverlay } from "./crop-overlay";

const cropCanvas = document.getElementById("crop-canvas") as HTMLCanvasElement;
let cropOverlay: CropOverlay | null = null;
```

Then inside the `loadedmetadata` listener, add:

```typescript
cropOverlay = new CropOverlay(cropCanvas, video);
cropOverlay.init();
```

Also add a window resize handler:

```typescript
window.addEventListener("resize", () => {
  if (cropOverlay) {
    cropOverlay.init();
  }
});
```

**Step 3: Verify it works**

```bash
npm run start
```

Expected: Open a video. A white-bordered crop rectangle appears over the full video frame with a dark mask outside. Drag corners/edges to resize, drag interior to move. Rectangle stays within video bounds.

**Step 4: Commit**

```bash
git add -A
git commit -m "feat: interactive crop overlay with canvas"
```

---

### Task 4: Timeline Scrubber

**Files:**
- Create: `src/renderer/timeline.ts`
- Modify: `src/renderer/index.ts`

**Step 1: Create the Timeline class**

Create `src/renderer/timeline.ts`:

```typescript
export class Timeline {
  private track: HTMLElement;
  private rangeEl: HTMLElement;
  private handleStart: HTMLElement;
  private handleEnd: HTMLElement;
  private startLabel: HTMLElement;
  private endLabel: HTMLElement;
  private video: HTMLVideoElement;

  private duration = 0;
  private startTime = 0;
  private endTime = 0;
  private dragging: "start" | "end" | null = null;

  private static MIN_GAP = 0.5;

  constructor(video: HTMLVideoElement) {
    this.video = video;
    this.track = document.getElementById("timeline-track")!;
    this.rangeEl = document.getElementById("timeline-range")!;
    this.handleStart = document.getElementById("handle-start")!;
    this.handleEnd = document.getElementById("handle-end")!;
    this.startLabel = document.getElementById("time-start-label")!;
    this.endLabel = document.getElementById("time-end-label")!;

    this.handleStart.addEventListener("mousedown", (e) => {
      e.preventDefault();
      this.dragging = "start";
    });
    this.handleEnd.addEventListener("mousedown", (e) => {
      e.preventDefault();
      this.dragging = "end";
    });
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("mouseup", () => { this.dragging = null; });
  }

  init(): void {
    this.duration = this.video.duration;
    this.startTime = 0;
    this.endTime = this.duration;
    this.updateUI();
  }

  getStartTime(): number {
    return this.startTime;
  }

  getEndTime(): number {
    return this.endTime;
  }

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.dragging) return;

    const trackRect = this.track.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (e.clientX - trackRect.left) / trackRect.width));
    const time = fraction * this.duration;

    if (this.dragging === "start") {
      this.startTime = Math.max(0, Math.min(time, this.endTime - Timeline.MIN_GAP));
      this.video.currentTime = this.startTime;
    } else {
      this.endTime = Math.min(this.duration, Math.max(time, this.startTime + Timeline.MIN_GAP));
      this.video.currentTime = this.endTime;
    }

    this.updateUI();
  };

  private updateUI(): void {
    const startFrac = this.startTime / this.duration;
    const endFrac = this.endTime / this.duration;

    this.handleStart.style.left = `${startFrac * 100}%`;
    this.handleEnd.style.left = `${endFrac * 100}%`;

    this.rangeEl.style.left = `${startFrac * 100}%`;
    this.rangeEl.style.width = `${(endFrac - startFrac) * 100}%`;

    this.startLabel.textContent = this.formatTime(this.startTime);
    this.endLabel.textContent = this.formatTime(this.endTime);
  }

  private formatTime(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
}
```

**Step 2: Wire up timeline in renderer index.ts**

Add import:

```typescript
import { Timeline } from "./timeline";
```

Add variable:

```typescript
let timeline: Timeline | null = null;
```

Inside the `loadedmetadata` listener, add:

```typescript
timeline = new Timeline(video);
timeline.init();
```

**Step 3: Verify it works**

```bash
npm run start
```

Expected: Open a video. The timeline shows with two handles at the start and end. Drag handles to adjust the time range — the video seeks to the handle position while dragging. Time labels update.

**Step 4: Commit**

```bash
git add -A
git commit -m "feat: timeline scrubber with draggable start/end handles"
```

---

### Task 5: FFmpeg Export

**Files:**
- Create: `src/main/ffmpeg.ts`
- Modify: `src/main/index.ts`
- Modify: `src/renderer/index.ts`

**Step 1: Create the FFmpeg export module**

Create `src/main/ffmpeg.ts`:

```typescript
import { spawn } from "child_process";
import * as path from "path";

// ffmpeg-static provides the path to the ffmpeg binary
const ffmpegPath: string = require("ffmpeg-static");

export interface ExportParams {
  inputPath: string;
  outputPath: string;
  crop: { x: number; y: number; w: number; h: number };
  startTime: number;
  endTime: number;
}

export function runExport(
  params: ExportParams,
  onProgress: (fraction: number) => void
): Promise<{ success: boolean; error?: string }> {
  return new Promise((resolve) => {
    const duration = params.endTime - params.startTime;
    const cropFilter = `crop=${params.crop.w}:${params.crop.h}:${params.crop.x}:${params.crop.y}`;

    const args = [
      "-y",
      "-ss", params.startTime.toString(),
      "-to", params.endTime.toString(),
      "-i", params.inputPath,
      "-vf", cropFilter,
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "23",
      "-c:a", "aac",
      params.outputPath,
    ];

    const proc = spawn(ffmpegPath, args);

    let stderr = "";

    proc.stderr.on("data", (data: Buffer) => {
      const text = data.toString();
      stderr += text;

      // Parse progress from "time=HH:MM:SS.mm" in FFmpeg output
      const match = text.match(/time=(\d+):(\d+):(\d+\.\d+)/);
      if (match) {
        const h = parseFloat(match[1]);
        const m = parseFloat(match[2]);
        const s = parseFloat(match[3]);
        const elapsed = h * 3600 + m * 60 + s;
        onProgress(Math.min(1, elapsed / duration));
      }
    });

    proc.on("close", (code) => {
      if (code === 0) {
        resolve({ success: true });
      } else {
        resolve({ success: false, error: stderr.slice(-500) });
      }
    });

    proc.on("error", (err) => {
      resolve({ success: false, error: err.message });
    });
  });
}
```

**Step 2: Add IPC handlers for export and save dialog**

Add to `src/main/index.ts`:

```typescript
import { runExport, ExportParams } from "./ffmpeg";

ipcMain.handle("save-dialog", async (_event, defaultName: string) => {
  const result = await dialog.showSaveDialog({
    defaultPath: defaultName,
    filters: [{ name: "MP4 Video", extensions: ["mp4"] }],
  });
  if (result.canceled) return null;
  return result.filePath;
});

ipcMain.handle("export-video", async (event, params: ExportParams) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const result = await runExport(params, (progress) => {
    win?.webContents.send("export-progress", progress);
  });
  return result;
});
```

**Step 3: Wire up export button in renderer**

Add to `src/renderer/index.ts`:

```typescript
const progressContainer = document.getElementById("progress-container") as HTMLDivElement;
const progressBar = document.getElementById("progress-bar") as HTMLDivElement;

window.electronAPI.onExportProgress((progress: number) => {
  progressBar.style.width = `${Math.round(progress * 100)}%`;
});

exportBtn.addEventListener("click", async () => {
  if (!currentFilePath || !cropOverlay || !timeline) return;

  const name = currentFilePath.split("/").pop() || "output";
  const baseName = name.replace(/\.[^.]+$/, "");
  const defaultName = `${baseName}-cropped.mp4`;

  const outputPath = await window.electronAPI.saveDialog(defaultName);
  if (!outputPath) return;

  exportBtn.disabled = true;
  progressContainer.style.display = "block";
  progressBar.style.width = "0%";

  const crop = cropOverlay.getCropForExport();
  const startTime = timeline.getStartTime();
  const endTime = timeline.getEndTime();

  const result = await window.electronAPI.exportVideo({
    inputPath: currentFilePath,
    outputPath,
    crop,
    startTime,
    endTime,
  });

  exportBtn.disabled = false;

  if (result.success) {
    progressBar.style.width = "100%";
    alert("Export complete!\n\n" + outputPath);
  } else {
    progressContainer.style.display = "none";
    alert("Export failed:\n\n" + (result.error || "Unknown error"));
  }
});
```

**Step 4: Verify it works**

```bash
npm run start
```

Expected: Open a video, adjust crop and time range, click Export, pick a save location. Progress bar fills as FFmpeg processes. "Export complete!" alert appears. Verify the output file plays correctly and is cropped/trimmed.

**Step 5: Commit**

```bash
git add -A
git commit -m "feat: FFmpeg export with progress reporting"
```

---

### Task 6: Module System Fix — Switch to CommonJS-compatible imports

**Files:**
- Modify: `src/renderer/index.ts`
- Modify: `src/renderer/crop-overlay.ts`
- Modify: `src/renderer/timeline.ts`

Since Electron's renderer without a bundler needs `require()` for local modules (or we need to set up module resolution), there are two options. The simplest: add a `tsconfig.renderer.json` that targets `ES2020` modules and load `index.js` as a module in the HTML, OR use `require()` style imports.

**Step 1: Update index.html to load as module**

If the `<script>` tag approach doesn't resolve imports, switch to:

```html
<script type="module" src="index.js"></script>
```

Alternatively, if that hits CSP issues, we can consolidate the renderer into a single file during build. Evaluate at implementation time and pick the simplest working approach.

**Step 2: Verify all imports resolve at runtime**

```bash
npm run start
```

Expected: No console errors about missing modules. All features work.

**Step 3: Commit if changes were needed**

```bash
git add -A
git commit -m "fix: resolve renderer module imports"
```

---

### Task 7: Polish & Final Testing

**Files:**
- Modify: `src/renderer/styles.css` (if needed)
- Modify: `src/renderer/crop-overlay.ts` (if needed)

**Step 1: Test with multiple video files**

Test with at least:
- A standard MP4 file
- A different resolution video
- A short clip (< 5 seconds)

**Step 2: Fix any edge cases found**

Common issues to check:
- Crop overlay re-initializes correctly when opening a second file
- Timeline resets when opening a new file
- Progress bar resets between exports
- Canvas stays aligned when window is resized

**Step 3: Final commit**

```bash
git add -A
git commit -m "fix: edge cases and polish"
```
