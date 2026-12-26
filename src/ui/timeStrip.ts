import type { Weather } from "../engine/types";

export interface TimeStripOptions {
  strip: HTMLElement;
  canvas: HTMLCanvasElement;
  cursor: HTMLElement;
  playButton: HTMLButtonElement;
  dateElement: HTMLElement;
  timeElement: HTMLTimeElement;
  weather: Weather;
  frames: number;
  stepMinutes: number;
  altitudeAt: (frame: number) => number;
  onFrame: (frame: number) => void;
  onTogglePlay: () => void;
}

function interpolateHourly(values: number[], hour: number): number {
  const clamped = Math.min(Math.max(hour, 0), values.length - 1);
  const index = Math.floor(clamped);
  const next = Math.min(index + 1, values.length - 1);
  const t = clamped - index;
  return values[index] + (values[next] - values[index]) * t;
}

export class TimeStrip {
  private readonly options: TimeStripOptions;
  private readonly resizeObserver: ResizeObserver;
  private frame = 0;
  private dragging = false;

  constructor(options: TimeStripOptions) {
    this.options = options;
    options.strip.setAttribute("aria-valuemin", "0");
    options.strip.setAttribute("aria-valuemax", String(options.frames - 1));
    options.playButton.addEventListener("click", options.onTogglePlay);
    options.strip.addEventListener("pointerdown", this.pointerDown);
    options.strip.addEventListener("pointermove", this.pointerMove);
    options.strip.addEventListener("pointerup", this.pointerUp);
    options.strip.addEventListener("pointercancel", this.pointerUp);
    this.resizeObserver = new ResizeObserver(this.draw);
    this.resizeObserver.observe(options.strip);
    this.draw();
  }

  setFrame(frame: number): void {
    this.frame = Math.min(Math.max(frame, 0), this.options.frames - 1);
    const width = this.options.strip.clientWidth;
    const x = width > 0 ? (this.frame / (this.options.frames - 1)) * width : 0;
    this.options.cursor.style.transform = `translateX(${x.toFixed(2)}px)`;
    this.options.strip.setAttribute("aria-valuenow", String(Math.round(this.frame)));
    this.updateClock();
  }

  setPlaying(playing: boolean): void {
    this.options.playButton.setAttribute("aria-pressed", playing ? "true" : "false");
    this.options.playButton.setAttribute("aria-label", playing ? "Pause" : "Play");
  }

  private readonly pointerDown = (event: PointerEvent): void => {
    this.dragging = true;
    this.options.strip.setPointerCapture(event.pointerId);
    this.scrub(event);
    event.preventDefault();
  };

  private readonly pointerMove = (event: PointerEvent): void => {
    if (this.dragging) this.scrub(event);
  };

  private readonly pointerUp = (event: PointerEvent): void => {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.options.strip.hasPointerCapture(event.pointerId)) this.options.strip.releasePointerCapture(event.pointerId);
  };

  private scrub(event: PointerEvent): void {
    const rect = this.options.strip.getBoundingClientRect();
    const ratio = rect.width > 0 ? Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1) : 0;
    this.options.onFrame(ratio * (this.options.frames - 1));
  }

  private readonly draw = (): void => {
    const { canvas, strip, weather, frames, altitudeAt } = this.options;
    const width = Math.max(1, strip.clientWidth);
    const height = Math.max(1, strip.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    context.fillStyle = "rgba(2, 7, 13, 0.48)";
    for (let x = 0; x < width; x += 2) {
      const frame = (x / Math.max(1, width - 1)) * (frames - 1);
      if (altitudeAt(frame) < 0) context.fillRect(x, 0, 2, height);
    }

    const chartTop = 20;
    const chartBottom = height - 12;
    const chartHeight = Math.max(12, chartBottom - chartTop);
    let minTemp = 0;
    let maxTemp = 0;
    for (const value of weather.tempC) {
      minTemp = Math.min(minTemp, value);
      maxTemp = Math.max(maxTemp, value);
    }
    minTemp -= 1;
    maxTemp += 1;
    const xForHour = (hour: number) => (hour / ((frames - 1) * this.options.stepMinutes / 60)) * width;
    const yForTemp = (temp: number) => chartBottom - ((temp - minTemp) / (maxTemp - minTemp)) * chartHeight;

    const zeroY = yForTemp(0);
    context.strokeStyle = "rgba(159, 176, 191, 0.48)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, zeroY);
    context.lineTo(width, zeroY);
    context.stroke();

    const maxSnow = Math.max(0.1, ...weather.snowCm);
    const hourWidth = width / ((frames - 1) * this.options.stepMinutes / 60);
    context.fillStyle = "rgba(92, 200, 255, 0.78)";
    for (let hour = 0; hour < weather.snowCm.length; hour += 1) {
      const snow = weather.snowCm[hour];
      if (snow <= 0) continue;
      const barHeight = 3 + (snow / maxSnow) * 15;
      const x = xForHour(hour) + hourWidth * 0.2;
      context.fillRect(x, height - barHeight - 2, Math.max(1, hourWidth * 0.6), barHeight);
    }

    context.strokeStyle = "rgba(244, 247, 250, 0.92)";
    context.lineWidth = 1.7;
    context.beginPath();
    const steps = Math.max(frames, 160);
    for (let i = 0; i <= steps; i += 1) {
      const frame = (i / steps) * (frames - 1);
      const hour = (frame * this.options.stepMinutes) / 60;
      const x = (frame / (frames - 1)) * width;
      const y = yForTemp(interpolateHourly(weather.tempC, hour));
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
    context.font = "500 11px Inter, sans-serif";
    context.fillStyle = "#9FB0BF";
    const days = weather.tempC.length / 24;
    const first = new Date(weather.start).getTime();
    for (let day = 0; day < days; day += 1) {
      const label = new Intl.DateTimeFormat("en-US", width < 420 ? { weekday: "short" } : { weekday: "short", day: "numeric" }).format(new Date(first + day * 86400000));
      context.fillText(label, xForHour(day * 24 + 12) - context.measureText(label).width / 2, 11);
    }
    context.fillText("0 °C", 4, zeroY - 4);
    this.setFrame(this.frame);
  };

  private updateClock(): void {
    const start = new Date(this.options.weather.start).getTime();
    const date = new Date(start + this.frame * this.options.stepMinutes * 60000);
    this.options.dateElement.textContent = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(date);
    this.options.timeElement.textContent = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
    const pad = (n: number) => String(n).padStart(2, "0");
    this.options.timeElement.dateTime = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
}
