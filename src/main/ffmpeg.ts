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

function getFfprobePath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "ffprobe");
  }
  return require("ffprobe-static").path;
}

const ffmpegPath = getFfmpegPath();
const ffprobePath = getFfprobePath();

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
      const parts = stdout.trim().split("/");
      if (parts.length === 2) {
        const fps = parseInt(parts[0]) / parseInt(parts[1]);
        if (fps > 0) { resolve(fps); return; }
      }
      resolve(30);
    });
    proc.on("error", () => resolve(30));
  });
}

export async function runExport(
  params: ExportParams,
  onProgress: (fraction: number) => void
): Promise<{ success: boolean; error?: string }> {
  const duration = params.endTime - params.startTime;
  const speed = params.speed ?? 1;
  const targetFps = params.targetFps;

  // Validate targetFps
  if (targetFps !== null && targetFps !== undefined && ![30, 60, 120].includes(targetFps)) {
    return { success: false, error: `Invalid targetFps: ${targetFps}. Must be 30, 60, or 120.` };
  }

  // Detect source FPS if interpolation is requested
  let needsInterpolation = false;
  let sourceFps = 30;
  if (targetFps) {
    sourceFps = await getSourceFps(params.inputPath);
    needsInterpolation = sourceFps < targetFps;
  }

  // Build video filter chain:
  // 1. minterpolate (if needed)
  // 2. crop
  // 3. setpts (if speed != 1)
  // 4. fps clamp (if interpolation + speed both active)
  const videoFilters: string[] = [];

  if (needsInterpolation && targetFps) {
    videoFilters.push(`minterpolate=fps=${targetFps}:mi_mode=mci:mc_mode=aobmc:vsbmc=1`);
  }

  videoFilters.push(`crop=${params.crop.w}:${params.crop.h}:${params.crop.x}:${params.crop.y}`);

  if (speed !== 1) {
    videoFilters.push(`setpts=${(1 / speed).toFixed(6)}*PTS`);
  }

  if (needsInterpolation && targetFps && speed !== 1) {
    videoFilters.push(`fps=${targetFps}`);
  }

  const vf = videoFilters.join(",");

  return new Promise((resolve) => {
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

    args.push("-map_metadata", "0", params.outputPath);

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
