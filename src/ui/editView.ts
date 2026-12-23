import { createDemoClips } from '../demo/demoClips';
import { buildDemoEdit } from '../demo/demoEdit';
import type { SongAnalysis } from '../engine/audio/types';
import { Renderer } from '../engine/render/renderer';
import { describeFrame, type Edit } from '../engine/timeline/frame';
import { SHAPES, type Shape } from '../engine/timeline/shapes';
import { FEELS, type MotionFeel } from '../engine/timeline/motionFeel';
import {
  TRANSITION_KINDS,
  TRANSITION_LABELS,
  type TransitionKind,
} from '../engine/timeline/transitions';

/** Sharp enough for a preview. Export will always paint at full size. */
const MOST_PIXELS_LONG = 1280;
/** Slower than this and playback looks rough, so the preview trades sharpness for speed. */
const SLOW_FRAME_MS = 24;
const FRAMES_TO_JUDGE = 20;

/** Shows the edit at a moment in the song, with the look chosen in the form. */
export class EditView {
  readonly #renderer: Renderer;
  readonly #guide: SVGElement;
  readonly #clips = createDemoClips();
  #song: SongAnalysis | null = null;
  #edit: Edit | null = null;
  #aspect = 9 / 16;
  /** Drops below 1 on devices that cannot keep up. */
  #sharpness = 1;
  #lastDrawn = '';
  #lastFrameAt = 0;
  #slowness = 0;
  #judged = 0;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly stage: HTMLElement,
    private readonly form: HTMLFormElement,
  ) {
    this.#renderer = new Renderer(canvas);
    this.#guide = stage.querySelector<SVGElement>('[data-guide]')!;
    const { transition, feel } = this.#controls();
    transition.append(...TRANSITION_KINDS.map((kind) => new Option(TRANSITION_LABELS[kind], kind)));
    feel.append(...Object.entries(FEELS).map(([key, { label }]) => new Option(label, key)));
    form.addEventListener('change', () => this.#rebuild());
    form.addEventListener('submit', (event) => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => (this.#lastDrawn = ''));
  }

  setSong(song: SongAnalysis): void {
    this.#song = song;
    this.#rebuild();
  }

  /** Forgets the song and frees the graphics memory. */
  clear(): void {
    this.#song = null;
    this.#edit = null;
    this.#renderer.forgetClips();
    // Wipe the last picture too.
    this.#renderer.render({ layers: [], flash: 0, rgb: 0 }, []);
  }

  draw(time: number, playing: boolean): void {
    if (!this.#song || !this.#edit) return;
    this.#keepUp(playing);
    this.#fit(playing ? this.#sharpness : 1);
    const { width, height } = this.#renderer.canvas;
    // Nothing to do while paused on a frame that is already up.
    const wanted = `${time} ${width} ${height}`;
    if (wanted === this.#lastDrawn) return;
    this.#lastDrawn = wanted;
    this.#renderer.render(describeFrame(this.#edit, this.#song, time), this.#clips);
  }

  #controls(): { transition: HTMLSelectElement; feel: HTMLSelectElement } {
    const named = (name: string) => this.form.elements.namedItem(name) as HTMLSelectElement;
    return { transition: named('transition'), feel: named('feel') };
  }

  #rebuild(): void {
    if (!this.#song) return;
    const look = new FormData(this.form);
    const shape = SHAPES[look.get('shape') as Shape];
    this.#aspect = shape.width / shape.height;
    this.#guide.toggleAttribute('hidden', !look.has('guide') || shape !== SHAPES.tall);
    const amount = look.has('impact') ? 1 : 0;
    const edit = buildDemoEdit(this.#song, this.#clips, {
      shake: amount,
      pump: amount,
      flash: amount,
      rgb: look.has('rgb') ? 1 : 0,
      keepTasteful: look.has('keepTasteful'),
    });
    const kind = look.get('transition') as TransitionKind | '';
    const feel = look.get('feel') as MotionFeel | '';
    for (const { transition } of edit.shots) {
      if (kind) transition.kind = kind;
      if (feel) transition.feel = feel;
    }
    this.#edit = edit;
    this.#lastDrawn = '';
  }

  /** Sizes the canvas to the largest frame of the chosen shape that fits the stage. */
  #fit(sharpness: number): void {
    const { canvas } = this.#renderer;
    const { clientWidth, clientHeight } = this.stage;
    const height = Math.min(clientHeight, clientWidth / this.#aspect);
    const width = height * this.#aspect;
    for (const { style } of [canvas, this.#guide]) {
      style.width = `${width}px`;
      style.height = `${height}px`;
    }
    const density = Math.min(
      devicePixelRatio || 1,
      2,
      MOST_PIXELS_LONG / Math.max(width, height, 1),
    );
    const scale = density * sharpness;
    this.#renderer.resize(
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
      this.#sharpness = Math.max(0.55, this.#sharpness * 0.8);
    }
    this.#slowness = 0;
    this.#judged = 0;
  }
}
