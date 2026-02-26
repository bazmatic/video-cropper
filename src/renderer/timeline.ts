export class Timeline {
  private track: HTMLElement;
  private rangeEl: HTMLElement;
  private handleStart: HTMLElement;
  private handleEnd: HTMLElement;
  private startLabel: HTMLElement;
  private endLabel: HTMLElement;
  private video: HTMLVideoElement;

  private duration = 0;
  private startTime = 0;
  private endTime = 0;
  private dragging: "start" | "end" | null = null;

  private static MIN_GAP = 0.5;

  constructor(video: HTMLVideoElement) {
    this.video = video;
    this.track = document.getElementById("timeline-track")!;
    this.rangeEl = document.getElementById("timeline-range")!;
    this.handleStart = document.getElementById("handle-start")!;
    this.handleEnd = document.getElementById("handle-end")!;
    this.startLabel = document.getElementById("time-start-label")!;
    this.endLabel = document.getElementById("time-end-label")!;

    this.handleStart.addEventListener("mousedown", (e) => {
      e.preventDefault();
      this.dragging = "start";
    });
    this.handleEnd.addEventListener("mousedown", (e) => {
      e.preventDefault();
      this.dragging = "end";
    });
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("mouseup", () => { this.dragging = null; });
  }

  init(): void {
    this.duration = this.video.duration;
    this.startTime = 0;
    this.endTime = this.duration;
    this.updateUI();
  }

  getStartTime(): number {
    return this.startTime;
  }

  getEndTime(): number {
    return this.endTime;
  }

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.dragging) return;

    const trackRect = this.track.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (e.clientX - trackRect.left) / trackRect.width));
    const time = fraction * this.duration;

    if (this.dragging === "start") {
      this.startTime = Math.max(0, Math.min(time, this.endTime - Timeline.MIN_GAP));
      this.video.currentTime = this.startTime;
    } else {
      this.endTime = Math.min(this.duration, Math.max(time, this.startTime + Timeline.MIN_GAP));
      this.video.currentTime = this.endTime;
    }

    this.updateUI();
  };

  private updateUI(): void {
    const startFrac = this.startTime / this.duration;
    const endFrac = this.endTime / this.duration;

    this.handleStart.style.left = `${startFrac * 100}%`;
    this.handleEnd.style.left = `${endFrac * 100}%`;

    this.rangeEl.style.left = `${startFrac * 100}%`;
    this.rangeEl.style.width = `${(endFrac - startFrac) * 100}%`;

    this.startLabel.textContent = this.formatTime(this.startTime);
    this.endLabel.textContent = this.formatTime(this.endTime);
  }

  private formatTime(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
}
