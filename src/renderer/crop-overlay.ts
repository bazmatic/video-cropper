export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type DragMode =
  | "none"
  | "move"
  | "nw" | "ne" | "sw" | "se"
  | "n" | "s" | "e" | "w";

const HANDLE_SIZE = 8;

export class CropOverlay {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private video: HTMLVideoElement;
  private rect: CropRect = { x: 0, y: 0, w: 0, h: 0 };
  private dragMode: DragMode = "none";
  private dragStart = { x: 0, y: 0 };
  private rectAtDragStart: CropRect = { x: 0, y: 0, w: 0, h: 0 };

  constructor(canvas: HTMLCanvasElement, video: HTMLVideoElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.video = video;

    this.canvas.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("mouseup", this.onMouseUp);
  }

  /** Call after video loadedmetadata to size canvas and init crop rect */
  init(): void {
    this.syncCanvasSize();
    this.rect = { x: 0, y: 0, w: this.canvas.width, h: this.canvas.height };
    this.draw();
  }

  /** Re-sync canvas size and rescale existing crop rect proportionally */
  resize(): void {
    const oldW = this.canvas.width;
    const oldH = this.canvas.height;
    this.syncCanvasSize();
    if (oldW > 0 && oldH > 0) {
      const scaleX = this.canvas.width / oldW;
      const scaleY = this.canvas.height / oldH;
      this.rect.x *= scaleX;
      this.rect.y *= scaleY;
      this.rect.w *= scaleX;
      this.rect.h *= scaleY;
    }
    this.draw();
  }

  /** Re-sync canvas size to video element dimensions */
  syncCanvasSize(): void {
    const bounds = this.video.getBoundingClientRect();
    this.canvas.width = bounds.width;
    this.canvas.height = bounds.height;
    this.canvas.style.left = `${this.video.offsetLeft}px`;
    this.canvas.style.top = `${this.video.offsetTop}px`;
    this.canvas.style.width = `${bounds.width}px`;
    this.canvas.style.height = `${bounds.height}px`;
  }

  /** Get crop rect mapped to actual video resolution */
  getCropForExport(): CropRect {
    const displayW = this.canvas.width;
    const displayH = this.canvas.height;
    const videoW = this.video.videoWidth;
    const videoH = this.video.videoHeight;
    const scaleX = videoW / displayW;
    const scaleY = videoH / displayH;

    // libx264 requires even dimensions; round all values to even numbers
    const roundEven = (n: number): number => Math.round(n / 2) * 2;
    return {
      x: roundEven(this.rect.x * scaleX),
      y: roundEven(this.rect.y * scaleY),
      w: roundEven(this.rect.w * scaleX),
      h: roundEven(this.rect.h * scaleY),
    };
  }

  private draw = (): void => {
    const { width, height } = this.canvas;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, width, height);

    // Dark mask outside crop area
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    ctx.fillRect(0, 0, width, height);
    ctx.clearRect(this.rect.x, this.rect.y, this.rect.w, this.rect.h);

    // Crop border
    ctx.strokeStyle = "white";
    ctx.lineWidth = 2;
    ctx.strokeRect(this.rect.x, this.rect.y, this.rect.w, this.rect.h);

    // Corner handles
    ctx.fillStyle = "white";
    const corners = this.getCorners();
    for (const [cx, cy] of corners) {
      ctx.fillRect(cx - HANDLE_SIZE / 2, cy - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
    }
  };

  private getCorners(): [number, number][] {
    const { x, y, w, h } = this.rect;
    return [
      [x, y], [x + w, y],
      [x, y + h], [x + w, y + h],
    ];
  }

  private hitTest(mx: number, my: number): DragMode {
    const { x, y, w, h } = this.rect;
    const hs = HANDLE_SIZE;

    // Corners
    if (Math.abs(mx - x) < hs && Math.abs(my - y) < hs) return "nw";
    if (Math.abs(mx - (x + w)) < hs && Math.abs(my - y) < hs) return "ne";
    if (Math.abs(mx - x) < hs && Math.abs(my - (y + h)) < hs) return "sw";
    if (Math.abs(mx - (x + w)) < hs && Math.abs(my - (y + h)) < hs) return "se";

    // Edges
    if (Math.abs(my - y) < hs && mx > x && mx < x + w) return "n";
    if (Math.abs(my - (y + h)) < hs && mx > x && mx < x + w) return "s";
    if (Math.abs(mx - x) < hs && my > y && my < y + h) return "w";
    if (Math.abs(mx - (x + w)) < hs && my > y && my < y + h) return "e";

    // Interior
    if (mx > x && mx < x + w && my > y && my < y + h) return "move";

    return "none";
  }

  private onMouseDown = (e: MouseEvent): void => {
    const bounds = this.canvas.getBoundingClientRect();
    const mx = e.clientX - bounds.left;
    const my = e.clientY - bounds.top;

    this.dragMode = this.hitTest(mx, my);
    if (this.dragMode === "none") return;

    this.dragStart = { x: mx, y: my };
    this.rectAtDragStart = { ...this.rect };
  };

  private onMouseMove = (e: MouseEvent): void => {
    const bounds = this.canvas.getBoundingClientRect();
    const mx = e.clientX - bounds.left;
    const my = e.clientY - bounds.top;

    // Update cursor
    if (this.dragMode === "none") {
      const mode = this.hitTest(mx, my);
      this.canvas.style.cursor = this.cursorForMode(mode);
    }

    if (this.dragMode === "none") return;

    const dx = mx - this.dragStart.x;
    const dy = my - this.dragStart.y;
    const r = { ...this.rectAtDragStart };
    const maxW = this.canvas.width;
    const maxH = this.canvas.height;

    if (this.dragMode === "move") {
      r.x = Math.max(0, Math.min(maxW - r.w, r.x + dx));
      r.y = Math.max(0, Math.min(maxH - r.h, r.y + dy));
    } else {
      if (this.dragMode.includes("w")) {
        const newX = Math.max(0, r.x + dx);
        r.w = r.w + (r.x - newX);
        r.x = newX;
      }
      if (this.dragMode.includes("e")) {
        r.w = Math.min(maxW - r.x, r.w + dx);
      }
      if (this.dragMode.includes("n")) {
        const newY = Math.max(0, r.y + dy);
        r.h = r.h + (r.y - newY);
        r.y = newY;
      }
      if (this.dragMode.includes("s")) {
        r.h = Math.min(maxH - r.y, r.h + dy);
      }

      // Minimum crop size of 20px
      if (r.w < 20) r.w = 20;
      if (r.h < 20) r.h = 20;
    }

    this.rect = r;
    this.draw();
  };

  private onMouseUp = (): void => {
    this.dragMode = "none";
  };

  /** Remove all event listeners so this instance can be garbage-collected */
  destroy(): void {
    this.canvas.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mousemove", this.onMouseMove);
    window.removeEventListener("mouseup", this.onMouseUp);
  }

  private cursorForMode(mode: DragMode): string {
    switch (mode) {
      case "nw": case "se": return "nwse-resize";
      case "ne": case "sw": return "nesw-resize";
      case "n": case "s": return "ns-resize";
      case "e": case "w": return "ew-resize";
      case "move": return "move";
      default: return "crosshair";
    }
  }
}
