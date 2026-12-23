import { EditPainter, type Production } from '../engine/render/editPainter';

/** Sharp enough for a preview. Export always paints at full size. */
const MOST_PIXELS_LONG = 1280;
/** Slower than this and playback looks rough, so the preview trades sharpness for speed. */
const SLOW_FRAME_MS = 24;
const FRAMES_TO_JUDGE = 20;
const LEAST_SHARPNESS = 0.55;

/** Shows the edit at a moment in the song, as large as fits the stage. */
export class EditView {
  readonly #painter: EditPainter;
  #production: Production | null = null;
  #aspect = 9 / 16;
  /** Drops below 1 on devices that cannot keep up. */
  #sharpness = 1;
  #edition = 0;
  #lastDrawn = '';
  #lastFrameAt = 0;
  #slowness = 0;
  #judged = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly guide: SVGElement,
    private readonly stage: HTMLElement,
  ) {
    this.#painter = new EditPainter(canvas);
    canvas.addEventListener('webglcontextrestored', () => this.#edition++);
  }

  show(production: Production, shape: { width: number; height: number }): void {
    this.#production = production;
    this.#aspect = shape.width / shape.height;
    this.#edition++;
  }

  draw(time: number, playing: boolean): void {
    if (!this.#production) return;
    this.#keepUp(playing);
    this.#fit(playing ? this.#sharpness : 1);
    const { edit, clips } = this.#production;
    const { decks, renderer } = this.#painter;
    decks.update(edit.shots, clips, time, playing);
    // Nothing to do while paused on a frame that is already up.
    const { width, height } = renderer.canvas;
    const wanted = [time, width, height, this.#edition, decks.version].join();
    if (wanted === this.#lastDrawn) return;
    this.#lastDrawn = wanted;
    this.#painter.paint(this.#production, time);
  }

  /** Lets go of the video players, for example while an export needs them. */
  rest(): void {
    this.#painter.decks.clear();
    this.#edition++;
  }

  /** Forgets the project and wipes the last picture. */
  clear(): void {
    this.#production = null;
    this.#painter.clear();
    this.#edition++;
  }

  #fit(sharpness: number): void {
    const { clientWidth, clientHeight } = this.stage;
    const height = Math.min(clientHeight, clientWidth / this.#aspect);
    const width = height * this.#aspect;
    for (const { style } of [this.canvas, this.guide]) {
      style.width = `${width}px`;
      style.height = `${height}px`;
    }
    const density = Math.min(
      devicePixelRatio || 1,
      2,
      MOST_PIXELS_LONG / Math.max(width, height, 1),
    );
    const scale = density * sharpness;
    this.#painter.renderer.resize(
      Math.max(2, Math.round(width * scale)),
      Math.max(2, Math.round(height * scale)),
    );
  }

  #keepUp(playing: boolean): void {
    const now = performance.now();
    const gap = now - this.#lastFrameAt;
    this.#lastFrameAt = now;
    // Long gaps mean the page was hidden or paused, not slow.
    if (!playing || gap > 500) return;
    this.#slowness += gap;
    if (++this.#judged < FRAMES_TO_JUDGE) return;
    if (this.#slowness / this.#judged > SLOW_FRAME_MS) {
      this.#sharpness = Math.max(LEAST_SHARPNESS, this.#sharpness * 0.8);
    }
    this.#slowness = 0;
    this.#judged = 0;
  }
}
