import { contextBridge, ipcRenderer, webUtils } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  openFile: () => ipcRenderer.invoke("open-file"),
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
  saveDialog: (defaultName: string) =>
    ipcRenderer.invoke("save-dialog", defaultName),
  onExportProgress: (callback: (progress: number) => void) => {
    ipcRenderer.removeAllListeners("export-progress");
    ipcRenderer.on("export-progress", (_event, progress) =>
      callback(progress)
    );
  },
});
