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
  speed: number;
  keepAudio: boolean;
}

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

export function runExport(
  params: ExportParams,
  onProgress: (fraction: number) => void
): Promise<{ success: boolean; error?: string }> {
  return new Promise((resolve) => {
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
    );

    if (params.keepAudio) {
      args.push("-c:a", "aac");
    }

    args.push(params.outputPath);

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
        const outputDuration = duration / speed;
        onProgress(Math.min(1, elapsed / outputDuration));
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
