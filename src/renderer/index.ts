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
}

const video = document.getElementById("video") as HTMLVideoElement;
const openBtn = document.getElementById("open-btn") as HTMLButtonElement;
const filenameSpan = document.getElementById("filename") as HTMLSpanElement;
const exportBtn = document.getElementById("export-btn") as HTMLButtonElement;
const cropCanvas = document.getElementById("crop-canvas") as HTMLCanvasElement;

let currentFilePath: string | null = null;
let cropOverlay: CropOverlay | null = null;
let timeline: Timeline | null = null;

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
    cropOverlay = new CropOverlay(cropCanvas, video);
    cropOverlay.init();
    timeline = new Timeline(video);
    timeline.init();
  }, { once: true });
});

window.addEventListener("resize", () => {
  if (cropOverlay) {
    cropOverlay.init();
  }
});
