import { app, BrowserWindow, dialog, ipcMain } from "electron";
import * as path from "path";
import { runExport, ExportParams } from "./ffmpeg";

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 960,
    height: 720,
    webPreferences: {
      preload: path.join(__dirname, "..", "renderer", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
}

app.whenReady().then(() => {
  createWindow();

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
});

app.on("window-all-closed", () => {
  app.quit();
});
