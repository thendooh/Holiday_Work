import { find } from './format';

/** The film on the first screen: a finished edit, made in PulseCut from the sample footage. */
export class OpeningFilm {
  readonly #video = find<HTMLVideoElement>('film');
  readonly #button = find<HTMLButtonElement>('film-toggle');
  /** Plays by itself unless the person has asked their device for less movement. */
  #isWanted = !matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    this.#button.addEventListener('click', () => {
      this.#isWanted = this.#video.paused;
      this.show(true);
    });
    for (const event of ['play', 'pause']) {
      this.#video.addEventListener(event, () => {
        this.#button.textContent = this.#video.paused ? 'Play film' : 'Pause film';
      });
    }
  }

  show(visible: boolean): void {
    // Some browsers refuse to start by themselves. The still picture and the button remain.
    if (visible && this.#isWanted) void this.#video.play().catch(() => undefined);
    else this.#video.pause();
  }
}
