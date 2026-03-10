export {};

import { CropOverlay } from "./crop-overlay";
import { Timeline } from "./timeline";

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
  speed: number;
  keepAudio: boolean;
  targetFps: number | null;
}

const video = document.getElementById("video") as HTMLVideoElement;
const openBtn = document.getElementById("open-btn") as HTMLButtonElement;
const filenameSpan = document.getElementById("filename") as HTMLSpanElement;
const exportBtn = document.getElementById("export-btn") as HTMLButtonElement;
const cropCanvas = document.getElementById("crop-canvas") as HTMLCanvasElement;
const progressContainer = document.getElementById("progress-container") as HTMLDivElement;
const progressBar = document.getElementById("progress-bar") as HTMLDivElement;
const progressLabel = document.getElementById("progress-label") as HTMLSpanElement;
const progressPercent = document.getElementById("progress-percent") as HTMLSpanElement;
const playBtn = document.getElementById("play-btn") as HTMLButtonElement;
const speedSlider = document.getElementById("speed-slider") as HTMLInputElement;
const speedLabel = document.getElementById("speed-label") as HTMLSpanElement;
const keepAudioCheckbox = document.getElementById("keep-audio-checkbox") as HTMLInputElement;
const exportModal = document.getElementById("export-modal") as HTMLDivElement;
const targetFpsSelect = document.getElementById("target-fps-select") as HTMLSelectElement;
const interpWarning = document.getElementById("interp-warning") as HTMLParagraphElement;
const exportCancelBtn = document.getElementById("export-cancel-btn") as HTMLButtonElement;
const exportConfirmBtn = document.getElementById("export-confirm-btn") as HTMLButtonElement;

let currentFilePath: string | null = null;
let cropOverlay: CropOverlay | null = null;
let timeline: Timeline | null = null;

function loadVideo(filePath: string): void {
  currentFilePath = filePath;
  const name = filePath.split("/").pop() || filePath;
  filenameSpan.textContent = name;

  video.src = `file://${filePath}`;
  video.load();

  video.addEventListener("loadedmetadata", () => {
    playBtn.disabled = false;
    exportBtn.disabled = false;
    speedSlider.disabled = false;
    speedSlider.value = "4";
    speedLabel.textContent = "1×";
    if (cropOverlay) cropOverlay.destroy();
    if (timeline) timeline.destroy();

    cropOverlay = new CropOverlay(cropCanvas, video);
    cropOverlay.init();
    timeline = new Timeline(video);
    timeline.init();
  }, { once: true });
}

openBtn.addEventListener("click", async () => {
  const filePath = await window.electronAPI.openFile();
  if (!filePath) return;
  loadVideo(filePath);
});

// Drag and drop
const videoContainer = document.getElementById("video-container") as HTMLDivElement;

document.addEventListener("dragover", (e) => {
  e.preventDefault();
  e.stopPropagation();
});

document.addEventListener("drop", (e) => {
  e.preventDefault();
  e.stopPropagation();

  const file = e.dataTransfer?.files[0];
  if (!file) return;

  const filePath = (file as any).path as string;
  if (!filePath) return;

  loadVideo(filePath);
});

window.addEventListener("resize", () => {
  if (cropOverlay) {
    cropOverlay.resize();
  }
});

playBtn.addEventListener("click", () => {
  if (video.paused) {
    video.play();
    playBtn.textContent = "Pause";
  } else {
    video.pause();
    playBtn.textContent = "Play";
  }
});

speedSlider.addEventListener("input", () => {
  const speed = parseInt(speedSlider.value, 10) * 0.25;
  if (isNaN(speed) || speed <= 0) return;
  speedLabel.textContent = `${speed}×`;
  video.playbackRate = speed;
});

window.electronAPI.onExportProgress((progress: number) => {
  const pct = Math.round(progress * 100);
  progressBar.style.width = `${pct}%`;
  progressPercent.textContent = `${pct}%`;
});

// Show/hide interpolation warning when FPS changes
targetFpsSelect.addEventListener("change", () => {
  interpWarning.style.display = targetFpsSelect.value ? "block" : "none";
});

// Export button opens modal
exportBtn.addEventListener("click", () => {
  if (!currentFilePath || !cropOverlay || !timeline) return;
  exportModal.style.display = "flex";
  exportConfirmBtn.focus();
});

// Cancel closes modal
exportCancelBtn.addEventListener("click", () => {
  exportModal.style.display = "none";
  exportBtn.focus();
});

// Click overlay to close
exportModal.addEventListener("click", (e) => {
  if (e.target === exportModal) {
    exportModal.style.display = "none";
    exportBtn.focus();
  }
});

// Escape key closes modal
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && exportModal.style.display !== "none") {
    exportModal.style.display = "none";
    exportBtn.focus();
  }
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

  const crop = cropOverlay.getCropForExport();
  const startTime = timeline.getStartTime();
  const endTime = timeline.getEndTime();
  const fpsValue = targetFpsSelect.value;

  exportBtn.disabled = true;
  progressContainer.style.display = "flex";
  progressBar.style.width = "0%";
  progressPercent.textContent = "0%";
  progressLabel.textContent = fpsValue ? "Interpolating…" : "Exporting…";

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
