export class AnnotationService {
  #canvas;
  #ctx;
  #enabled = false;
  #tool = "pen"; // pen | highlighter | arrow | rect | eraser
  #color = "#2563eb";
  #lineWidth = 4;
  #strokes = [];
  #currentStroke = null;
  #isDrawing = false;

  constructor(canvas) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext("2d");
    this.#bindEvents();
  }

  get canvas() {
    return this.#canvas;
  }

  get enabled() {
    return this.#enabled;
  }

  set enabled(val) {
    this.#enabled = Boolean(val);
    this.#canvas.style.pointerEvents = this.#enabled ? "auto" : "none";
    this.#canvas.style.cursor = this.#enabled
      ? this.#tool === "eraser"
        ? "cell"
        : "crosshair"
      : "default";
  }

  setTool(tool) {
    this.#tool = tool;
    if (this.#enabled) {
      this.#canvas.style.cursor = tool === "eraser" ? "cell" : "crosshair";
    }
  }

  setColor(color) {
    this.#color = color;
  }

  setLineWidth(width) {
    this.#lineWidth = Number(width) || 4;
  }

  setResolution(width, height) {
    if (!width || !height) return;
    if (this.#canvas.width === width && this.#canvas.height === height) return;
    this.#canvas.width = width;
    this.#canvas.height = height;
    this.#redraw();
  }

  undo() {
    if (this.#strokes.length > 0) {
      this.#strokes.pop();
      this.#redraw();
    }
  }

  clear() {
    this.#strokes = [];
    this.#currentStroke = null;
    this.#ctx.clearRect(0, 0, this.#canvas.width, this.#canvas.height);
  }

  hasContent() {
    return this.#strokes.length > 0 || Boolean(this.#currentStroke);
  }

  #bindEvents() {
    this.#canvas.addEventListener("pointerdown", (e) => {
      if (!this.#enabled) return;
      e.preventDefault();
      this.#canvas.setPointerCapture?.(e.pointerId);
      const pt = this.#getCoords(e);
      this.#isDrawing = true;
      this.#currentStroke = {
        tool: this.#tool,
        color: this.#color,
        width:
          this.#tool === "highlighter"
            ? this.#lineWidth * 4
            : this.#tool === "eraser"
            ? this.#lineWidth * 5
            : this.#lineWidth,
        points: [pt],
      };
      this.#redraw();
    });

    this.#canvas.addEventListener("pointermove", (e) => {
      if (!this.#enabled || !this.#isDrawing || !this.#currentStroke) return;
      e.preventDefault();
      const pt = this.#getCoords(e);
      if (this.#tool === "arrow" || this.#tool === "rect") {
        this.#currentStroke.points = [this.#currentStroke.points[0], pt];
      } else {
        this.#currentStroke.points.push(pt);
      }
      this.#redraw();
    });

    const finishStroke = () => {
      if (!this.#isDrawing) return;
      this.#isDrawing = false;
      if (this.#currentStroke) {
        this.#strokes.push(this.#currentStroke);
        this.#currentStroke = null;
        this.#redraw();
      }
    };

    this.#canvas.addEventListener("pointerup", finishStroke);
    this.#canvas.addEventListener("pointercancel", finishStroke);
  }

  #getCoords(e) {
    const rect = this.#canvas.getBoundingClientRect();
    const scaleX = this.#canvas.width / (rect.width || 1);
    const scaleY = this.#canvas.height / (rect.height || 1);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  #redraw() {
    const ctx = this.#ctx;
    ctx.clearRect(0, 0, this.#canvas.width, this.#canvas.height);
    for (const s of this.#strokes) {
      this.#drawStroke(ctx, s);
    }
    if (this.#currentStroke) {
      this.#drawStroke(ctx, this.#currentStroke);
    }
  }

  #drawStroke(ctx, s) {
    if (!s.points.length) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = s.width;

    if (s.tool === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0,0,0,1)";
    } else if (s.tool === "highlighter") {
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = s.color;
    } else {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
    }

    if (s.tool === "pen" || s.tool === "highlighter" || s.tool === "eraser") {
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      if (s.points.length === 1) {
        ctx.lineTo(s.points[0].x + 0.1, s.points[0].y + 0.1);
      } else {
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
      }
      ctx.stroke();
    } else if (s.tool === "rect" && s.points.length >= 2) {
      const p0 = s.points[0];
      const p1 = s.points[1];
      ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
    } else if (s.tool === "arrow" && s.points.length >= 2) {
      const p0 = s.points[0];
      const p1 = s.points[1];
      const headLen = Math.max(14, s.width * 3.5);
      const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);

      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(
        p1.x - headLen * Math.cos(angle - Math.PI / 6),
        p1.y - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.lineTo(
        p1.x - headLen * Math.cos(angle + Math.PI / 6),
        p1.y - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }
}
