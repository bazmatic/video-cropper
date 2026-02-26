import { spawn } from "child_process";
import * as path from "path";
import { app } from "electron";

function getFfmpegPath(): string {
  // In packaged app, ffmpeg binary is in the resources directory
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "ffmpeg");
  }
  // In development, use ffmpeg-static from node_modules
  return require("ffmpeg-static");
}

const ffmpegPath = getFfmpegPath();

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
      "-t", duration.toString(),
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
