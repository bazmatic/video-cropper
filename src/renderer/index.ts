export {};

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
