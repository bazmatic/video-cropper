# Playback Speed Controls Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a speed slider (0.25×–3×, step 0.25) and "Keep audio" checkbox to the bottom bar, affecting both preview playback and exported video.

**Architecture:** UI controls added to `index.html`; renderer wires slider to `video.playbackRate` and passes `speed`/`keepAudio` to export; FFmpeg layer applies `setpts` for video speed and chained `atempo` filters for audio speed.

**Tech Stack:** TypeScript, Electron, HTML/CSS, FFmpeg

---

### Task 1: Add speed slider and "Keep audio" checkbox to HTML

**Files:**
- Modify: `src/renderer/index.html`

**Step 1: Add controls to `#bottom-bar`**

In `index.html`, replace the `<div id="bottom-bar">` contents with:

```html
<div id="bottom-bar">
  <button id="export-btn" disabled>Export</button>
  <div id="speed-controls">
    <label for="speed-slider">Speed</label>
    <input type="range" id="speed-slider" min="0.25" max="3" step="0.25" value="1" disabled>
    <span id="speed-label">1×</span>
    <label><input type="checkbox" id="keep-audio-checkbox" disabled> Keep audio</label>
  </div>
  <div id="progress-container" style="display:none;">
    <div id="progress-bar"></div>
  </div>
</div>
```

**Step 2: Verify visually**

Run the app (`npm start`) and confirm the slider and checkbox appear in the bottom bar, disabled, before loading a video.

**Step 3: Commit**

```bash
git add src/renderer/index.html
git commit -m "feat: add speed slider and keep-audio checkbox to bottom bar"
```

---

### Task 2: Wire speed controls in the renderer

**Files:**
- Modify: `src/renderer/index.ts`

**Step 1: Grab the new DOM elements**

After the existing element declarations (around line 31), add:

```typescript
const speedSlider = document.getElementById("speed-slider") as HTMLInputElement;
const speedLabel = document.getElementById("speed-label") as HTMLSpanElement;
const keepAudioCheckbox = document.getElementById("keep-audio-checkbox") as HTMLInputElement;
```

**Step 2: Enable controls on video load**

In `loadVideo`, inside the `loadedmetadata` listener, after `exportBtn.disabled = false;`, add:

```typescript
speedSlider.disabled = false;
keepAudioCheckbox.disabled = false;
```

**Step 3: Update playbackRate on slider change**

After the `window.addEventListener("resize", ...)` block, add:

```typescript
speedSlider.addEventListener("input", () => {
  const speed = parseFloat(speedSlider.value);
  speedLabel.textContent = `${speed}×`;
  video.playbackRate = speed;
});
```

**Step 4: Update the ExportParams interface**

In the `ExportParams` interface (around line 17), add two fields:

```typescript
interface ExportParams {
  inputPath: string;
  outputPath: string;
  crop: { x: number; y: number; w: number; h: number };
  startTime: number;
  endTime: number;
  speed: number;
  keepAudio: boolean;
}
```

**Step 5: Pass speed and keepAudio to exportVideo**

In the `exportBtn` click handler, update the `window.electronAPI.exportVideo` call to include:

```typescript
const result = await window.electronAPI.exportVideo({
  inputPath: currentFilePath,
  outputPath,
  crop,
  startTime,
  endTime,
  speed: parseFloat(speedSlider.value),
  keepAudio: keepAudioCheckbox.checked,
});
```

**Step 6: Verify**

Run `npm start`, load a video, move the slider — the video preview speed should change. Confirm label updates.

**Step 7: Commit**

```bash
git add src/renderer/index.ts
git commit -m "feat: wire speed slider to playbackRate and pass to export"
```

---

### Task 3: Handle speed and audio in FFmpeg export

**Files:**
- Modify: `src/main/ffmpeg.ts`

**Step 1: Update ExportParams interface in ffmpeg.ts**

Add `speed` and `keepAudio` to the interface (around line 16):

```typescript
export interface ExportParams {
  inputPath: string;
  outputPath: string;
  crop: { x: number; y: number; w: number; h: number };
  startTime: number;
  endTime: number;
  speed: number;
  keepAudio: boolean;
}
```

**Step 2: Add a helper to build the atempo filter chain**

Add this function before `runExport`:

```typescript
function buildAtempoFilter(speed: number): string {
  // atempo is limited to 0.5–2.0; chain filters for values outside that range
  const filters: string[] = [];
  let remaining = speed;
  while (remaining > 2.0) {
    filters.push("atempo=2.0");
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    filters.push("atempo=0.5");
    remaining /= 0.5;
  }
  filters.push(`atempo=${remaining.toFixed(4)}`);
  return filters.join(",");
}
```

**Step 3: Apply speed and audio filters in runExport**

Replace the `args` array construction in `runExport` with:

```typescript
const duration = params.endTime - params.startTime;
const cropFilter = `crop=${params.crop.w}:${params.crop.h}:${params.crop.x}:${params.crop.y}`;
const speed = params.speed ?? 1;
const vf = speed === 1
  ? cropFilter
  : `${cropFilter},setpts=${(1 / speed).toFixed(6)}*PTS`;

const args = [
  "-y",
  "-ss", params.startTime.toString(),
  "-t", duration.toString(),
  "-i", params.inputPath,
  "-vf", vf,
];

if (!params.keepAudio) {
  args.push("-an");
} else if (speed !== 1) {
  args.push("-af", buildAtempoFilter(speed));
}

args.push(
  "-c:v", "libx264",
  "-preset", "fast",
  "-crf", "23",
  "-c:a", "aac",
  params.outputPath,
);
```

Note: when `-an` is used, `-c:a aac` has no effect but doesn't cause errors. If you prefer to be clean, you can omit `-c:a aac` when `!params.keepAudio`.

**Step 4: Update preload.ts if ExportParams is referenced there**

Check `src/renderer/preload.ts` — if it has its own `ExportParams` type or passes through the params, ensure `speed` and `keepAudio` are included or passed as-is.

**Step 5: Verify export**

Run `npm start`, load a video, set speed to 2×, export. Confirm the exported video plays at double speed. Test with "Keep audio" checked and unchecked.

**Step 6: Commit**

```bash
git add src/main/ffmpeg.ts
git commit -m "feat: apply speed and audio filters in FFmpeg export"
```

---

### Task 4: (Optional) Style the speed controls

**Files:**
- Modify: `src/renderer/styles.css`

Add styles to align the speed controls inline with the Export button. Check the existing CSS to match spacing/font conventions, then add a rule for `#speed-controls` (e.g. `display: flex; align-items: center; gap: 8px;`).

Commit:

```bash
git add src/renderer/styles.css
git commit -m "style: align speed controls in bottom bar"
```
