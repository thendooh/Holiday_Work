import { createVideo, release } from '../engine/render/clipLibrary';
import type { ClipSource } from '../engine/render/clipSource';
import { find } from './format';

const FRAME = 1 / 30;
const LONGEST_SIDE = 960;

/** The window for scrubbing through one clip and pinning its best split second. */
export class PinEditor {
  readonly #dialog = find('pin') as unknown as HTMLDialogElement;
  readonly #canvas = find<HTMLCanvasElement>('pin-view');
  readonly #seek = find<HTMLInputElement>('pin-seek');
  readonly #clock = find('pin-clock');
  readonly #video = createVideo();
  #clip: ClipSource | null = null;

  constructor(private readonly onChoose: (clip: ClipSource, moment: number | null) => void) {
    const on = (name: string, action: () => void) => find(name).addEventListener('click', action);
    const step = (by: number) => () => {
      this.#seek.valueAsNumber += by;
      this.#look();
    };
    on('pin-back', step(-FRAME));
    on('pin-forward', step(FRAME));
    on('pin-save', () => this.#choose(this.#seek.valueAsNumber));
    on('pin-clear', () => this.#choose(null));
    on('pin-close', () => this.#dialog.close());
    this.#seek.addEventListener('input', () => this.#look());
    this.#video.addEventListener('seeked', () => {
      this.#paint(this.#video);
      this.#look(); // The slider may have moved on while this picture was loading.
    });
    this.#dialog.addEventListener('close', () => {
      this.#clip = null;
      release(this.#video);
      this.#canvas.width = 0; // Leaves no picture behind.
    });
  }

  open(clip: ClipSource, moment: number): void {
    this.#clip = clip;
    const scale = Math.min(1, LONGEST_SIDE / Math.max(clip.width, clip.height));
    this.#canvas.width = Math.round(clip.width * scale);
    this.#canvas.height = Math.round(clip.height * scale);
    this.#seek.step = 'any';
    this.#seek.max = String(Math.max(0, clip.duration - FRAME));
    this.#seek.valueAsNumber = moment;
    if (clip.url) {
      this.#video.src = clip.url;
      this.#video.addEventListener('loadeddata', () => this.#look(), { once: true });
    }
    this.#paint(clip.frameAt(moment) as CanvasImageSource);
    this.#look();
    this.#dialog.showModal();
    this.#seek.focus();
  }

  close(): void {
    if (this.#dialog.open) this.#dialog.close();
  }

  #look(): void {
    const clip = this.#clip;
    if (!clip) return;
    const time = this.#seek.valueAsNumber;
    this.#clock.textContent = `${time.toFixed(2)} s`;
    this.#seek.setAttribute('aria-valuetext', `${time.toFixed(2)} seconds`);
    if (!clip.url) {
      this.#paint(clip.frameAt(time) as CanvasImageSource);
    } else if (
      this.#video.readyState > 0 &&
      !this.#video.seeking &&
      Math.abs(this.#video.currentTime - time) > 0.004
    ) {
      this.#video.currentTime = time;
    }
  }

  #paint(picture: CanvasImageSource): void {
    const { width, height } = this.#canvas;
    if (width) this.#canvas.getContext('2d')!.drawImage(picture, 0, 0, width, height);
  }

  #choose(moment: number | null): void {
    const clip = this.#clip;
    this.#dialog.close();
    if (clip) this.onChoose(clip, moment);
  }
}
