# Frame Interpolation Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add frame interpolation via FFmpeg minterpolate with an export settings dialog.

**Architecture:** Export button opens a modal dialog with FPS selection and keep-audio toggle. On confirm, the renderer passes `targetFps` through IPC to the main process, which injects the minterpolate filter into the FFmpeg pipeline. Source FPS is detected via ffprobe to skip interpolation when unnecessary.

**Tech Stack:** Electron, TypeScript, FFmpeg (minterpolate filter), ffprobe

---

## Chunk 1: IPC and FFmpeg Pipeline

### Task 1: Add `targetFps` to ExportParams in ffmpeg.ts

**Files:**
- Modify: `src/main/ffmpeg.ts:16-24`

- [ ] **Step 1: Add targetFps to ExportParams interface**

```ts
export interface ExportParams {
  inputPath: string;
  outputPath: string;
  crop: { x: number; y: number; w: number; h: number };
  startTime: number;
  endTime: number;
  speed: number;
  keepAudio: boolean;
  targetFps: number | null;
}
```

- [ ] **Step 2: Add ffprobe source FPS detection function**

Add above `runExport`:

First, install `ffprobe-static`:

```bash
pnpm add ffprobe-static
```

Then add the function:

```ts
function getFfprobePath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "ffprobe");
  }
  return require("ffprobe-static").path;
}

const ffprobePath = getFfprobePath();

function getSourceFps(inputPath: string): Promise<number> {
  return new Promise((resolve) => {
    const proc = spawn(ffprobePath, [
      "-v", "error",
      "-select_streams", "v:0",
      "-of", "csv=p=0",
      "-show_entries", "stream=r_frame_rate",
      inputPath,
    ]);
    let stdout = "";
    proc.stdout.on("data", (data: Buffer) => { stdout += data.toString(); });
    proc.on("close", () => {
      // r_frame_rate is a fraction like "30/1" or "30000/1001"
      const parts = stdout.trim().split("/");
      if (parts.length === 2) {
        const fps = parseInt(parts[0]) / parseInt(parts[1]);
        if (fps > 0) { resolve(fps); return; }
      }
      resolve(30); // fallback
    });
    proc.on("error", () => resolve(30));
  });
}
```

- [ ] **Step 3: Inject minterpolate into the filter chain in runExport**

Replace the video filter construction (lines 48-52) and add FPS clamping. Move the async work before the Promise constructor to avoid the `new Promise(async ...)` antipattern:

```ts
export async function runExport(
  params: ExportParams,
  onProgress: (fraction: number) => void
): Promise<{ success: boolean; error?: string }> {
  const duration = params.endTime - params.startTime;
  const speed = params.speed ?? 1;

  // Validate targetFps
  const VALID_TARGET_FPS = [30, 60, 120];
  if (params.targetFps !== null && !VALID_TARGET_FPS.includes(params.targetFps)) {
    return { success: false, error: `Invalid target FPS: ${params.targetFps}` };
  }

  // Determine if interpolation is needed
  let effectiveTargetFps: number | null = params.targetFps;
  if (effectiveTargetFps !== null) {
    const sourceFps = await getSourceFps(params.inputPath);
    if (sourceFps >= effectiveTargetFps) {
      effectiveTargetFps = null;
    }
  }

  // Build video filter chain
  const vfParts: string[] = [];

  // 1. Interpolation (on full frame, before crop)
  if (effectiveTargetFps !== null) {
    vfParts.push(`minterpolate=fps=${effectiveTargetFps}:mi_mode=mci:mc_mode=aobmc:vsbmc=1`);
  }

  // 2. Crop
  vfParts.push(`crop=${params.crop.w}:${params.crop.h}:${params.crop.x}:${params.crop.y}`);

  // 3. Speed adjustment
  if (speed !== 1) {
    vfParts.push(`setpts=${(1 / speed).toFixed(6)}*PTS`);
  }

  // 4. FPS clamp (when interpolation + speed are both active)
  if (effectiveTargetFps !== null && speed !== 1) {
    vfParts.push(`fps=${effectiveTargetFps}`);
  }

  const vf = vfParts.join(",");

  const args = [
    "-y",
    "-ss", params.startTime.toString(),
    "-t", duration.toString(),
    "-i", params.inputPath,
    "-vf", vf,
  ];

  // ... rest of function stays inside new Promise((resolve) => { ... }) starting from audio args
```

- [ ] **Step 4: Commit**

```bash
git add src/main/ffmpeg.ts
git commit -m "feat: add minterpolate filter and source FPS detection to export pipeline"
```

---

### Task 2: Update preload.ts IPC bridge

**Files:**
- Modify: `src/renderer/preload.ts:5-13`

- [ ] **Step 1: Add targetFps to the params type**

```ts
exportVideo: (params: {
  inputPath: string;
  outputPath: string;
  crop: { x: number; y: number; w: number; h: number };
  startTime: number;
  endTime: number;
  speed: number;
  keepAudio: boolean;
  targetFps: number | null;
}) => ipcRenderer.invoke("export-video", params),
```

- [ ] **Step 2: Commit**

```bash
git add src/renderer/preload.ts
git commit -m "feat: add targetFps to preload IPC bridge"
```

---

## Chunk 2: Export Settings Dialog UI

### Task 3: Add modal HTML markup

**Files:**
- Modify: `src/renderer/index.html:30-42`

- [ ] **Step 1: Remove "Keep audio" checkbox from bottom bar**

In the `#speed-controls` div, remove the keep-audio label+checkbox line:
```html
<label><input type="checkbox" id="keep-audio-checkbox" disabled> Keep audio</label>
```

- [ ] **Step 2: Add modal markup before the closing `</body>` tag**

Insert before `<script src="index.js"></script>`:

```html
<div id="export-modal" class="modal-overlay" style="display:none;">
  <div class="modal-content">
    <h3>Export Settings</h3>
    <div class="modal-field">
      <label for="target-fps-select">Target FPS</label>
      <select id="target-fps-select">
        <option value="">Original</option>
        <option value="30">30</option>
        <option value="60">60</option>
        <option value="120">120</option>
      </select>
    </div>
    <div class="modal-field">
      <label>Interpolation</label>
      <span class="modal-info">minterpolate</span>
    </div>
    <div class="modal-field">
      <label><input type="checkbox" id="keep-audio-checkbox"> Keep audio</label>
    </div>
    <p id="interp-warning" class="modal-warning" style="display:none;">Frame interpolation can be very slow for long clips.</p>
    <div class="modal-actions">
      <button id="export-cancel-btn">Cancel</button>
      <button id="export-confirm-btn">Export</button>
    </div>
  </div>
</div>
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/index.html
git commit -m "feat: add export settings modal markup"
```

---

### Task 4: Add modal CSS

**Files:**
- Modify: `src/renderer/styles.css` (append)

- [ ] **Step 1: Add modal styles at the end of styles.css**

```css
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.modal-content {
  background: #2a2a2a;
  border: 1px solid #3a3a3a;
  border-radius: 8px;
  padding: 24px;
  min-width: 300px;
}

.modal-content h3 {
  margin-bottom: 16px;
  font-size: 16px;
}

.modal-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  font-size: 13px;
}

.modal-field label {
  color: #999;
}

.modal-field select {
  background: #1e1e1e;
  color: #e0e0e0;
  border: 1px solid #555;
  border-radius: 4px;
  padding: 4px 8px;
  font-size: 13px;
}

.modal-info {
  color: #666;
  font-size: 13px;
}

.modal-warning {
  color: #e8a838;
  font-size: 12px;
  margin-bottom: 12px;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}

.modal-actions button {
  padding: 6px 16px;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 13px;
}

#export-cancel-btn {
  background: #555;
  color: #e0e0e0;
}

#export-cancel-btn:hover {
  background: #666;
}

#export-confirm-btn {
  background: #0078d4;
  color: white;
}

#export-confirm-btn:hover {
  background: #1a8ae8;
}
```

- [ ] **Step 2: Commit**

```bash
git add src/renderer/styles.css
git commit -m "feat: add export settings modal styles"
```

---

### Task 5: Wire up modal and export logic in renderer

**Files:**
- Modify: `src/renderer/index.ts`

- [ ] **Step 1: Update ExportParams interface**

Add `targetFps` field:

```ts
interface ExportParams {
  inputPath: string;
  outputPath: string;
  crop: { x: number; y: number; w: number; h: number };
  startTime: number;
  endTime: number;
  speed: number;
  keepAudio: boolean;
  targetFps: number | null;
}
```

Also update the `window.electronAPI` type to match.

- [ ] **Step 2: Add DOM references for modal elements**

After the existing DOM references (around line 37), add:

```ts
const exportModal = document.getElementById("export-modal") as HTMLDivElement;
const targetFpsSelect = document.getElementById("target-fps-select") as HTMLSelectElement;
const interpWarning = document.getElementById("interp-warning") as HTMLParagraphElement;
const exportCancelBtn = document.getElementById("export-cancel-btn") as HTMLButtonElement;
const exportConfirmBtn = document.getElementById("export-confirm-btn") as HTMLButtonElement;
```

Remove the `keepAudioCheckbox` from the `loadVideo` function (lines 55, 58 — the `disabled` and `checked` assignments).

- [ ] **Step 3: Replace export button click handler**

Replace the `exportBtn.addEventListener("click", ...)` block (lines 123-160) with:

```ts
// Show/hide interpolation warning when FPS changes
targetFpsSelect.addEventListener("change", () => {
  interpWarning.style.display = targetFpsSelect.value ? "block" : "none";
});

// Export button opens modal
exportBtn.addEventListener("click", () => {
  if (!currentFilePath || !cropOverlay || !timeline) return;
  exportModal.style.display = "flex";
});

// Cancel closes modal
exportCancelBtn.addEventListener("click", () => {
  exportModal.style.display = "none";
});

// Click overlay to close
exportModal.addEventListener("click", (e) => {
  if (e.target === exportModal) exportModal.style.display = "none";
});

// Confirm triggers export
exportConfirmBtn.addEventListener("click", async () => {
  if (!currentFilePath || !cropOverlay || !timeline) return;
  exportModal.style.display = "none";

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
  const fpsValue = targetFpsSelect.value;

  const result = await window.electronAPI.exportVideo({
    inputPath: currentFilePath,
    outputPath,
    crop,
    startTime,
    endTime,
    speed: parseInt(speedSlider.value, 10) * 0.25,
    keepAudio: keepAudioCheckbox.checked,
    targetFps: fpsValue ? parseInt(fpsValue, 10) : null,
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

- [ ] **Step 4: Commit**

```bash
git add src/renderer/index.ts
git commit -m "feat: wire export settings modal to renderer"
```

---

### Task 6: Bundle ffprobe for packaged app

**Files:**
- Modify: `package.json:29-34`

- [ ] **Step 1: Add ffprobe to extraResources**

The `ffprobe-static` package (installed in Task 1) provides the ffprobe binary. Find its path under `node_modules` and add to extraResources:

```json
"extraResources": [
  {
    "from": "node_modules/.pnpm/ffmpeg-static@5.3.0/node_modules/ffmpeg-static/ffmpeg",
    "to": "ffmpeg"
  },
  {
    "from": "node_modules/.pnpm/ffprobe-static@*/node_modules/ffprobe-static/bin/darwin/x64/ffprobe",
    "to": "ffprobe"
  }
]
```

Note: The exact path under `node_modules` depends on the installed version and platform. Verify with `ls node_modules/.pnpm/ffprobe-static*/` during implementation and adjust accordingly.

- [ ] **Step 2: Commit**

```bash
git add package.json
git commit -m "feat: bundle ffprobe for packaged app"
```

---

### Task 7: Build and manual test

- [ ] **Step 1: Build the project**

```bash
pnpm run build
```

Fix any TypeScript or build errors.

- [ ] **Step 2: Run the app and verify**

```bash
pnpm run start
```

Test:
1. Open a video file
2. Click Export — modal should appear
3. Select "Original" — export should work as before
4. Select "60" fps — export should produce a smoother video
5. Verify the warning text appears when a non-Original FPS is selected
6. Verify Cancel and overlay-click close the modal

- [ ] **Step 3: Final commit if any fixes were needed**

```bash
git add -A
git commit -m "fix: address build/runtime issues from interpolation feature"
```
