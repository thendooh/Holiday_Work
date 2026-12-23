import type { Production } from '../engine/render/editPainter';
import { exportEdit, ExportError, type ExportProblem } from '../engine/render/exportEdit';
import { SHAPES, type Shape } from '../engine/timeline/shapes';
import { find } from './format';

const PROBLEMS: Record<ExportProblem, string> = {
  unsupported: 'This browser can’t make videos. Try a recent Chrome, Edge or Safari.',
  hidden: 'Export stopped because the page was hidden. Keep it open and try again.',
  failed: 'The browser stopped making the video. Try the smaller size.',
};
const SMALLER = 2 / 3;

export interface Exportable {
  production: Production;
  audio: AudioBuffer;
  range: { start: number; end: number };
  shape: Shape;
}

/** The last step: makes the video, shows it, and offers it for saving. */
export class ExportPanel {
  readonly #form = find<HTMLFormElement>('export-form');
  readonly #working = find('exporting');
  readonly #done = find('exported');
  readonly #result = find<HTMLVideoElement>('result');
  #job: AbortController | null = null;
  #url = '';

  constructor(
    private readonly prepare: () => Exportable | null,
    /** Told when an export starts and stops, so the preview can make way. */
    private readonly onBusy: (busy: boolean) => void,
    private readonly say: (message: string) => void,
  ) {
    this.#form.addEventListener('submit', (event) => {
      event.preventDefault();
      void this.#run();
    });
    find('cancel').addEventListener('click', () => this.#job?.abort());
  }

  get isBusy(): boolean {
    return this.#job !== null;
  }

  /** Stops any work and throws the finished video away. */
  reset(): void {
    this.#job?.abort();
    this.#done.hidden = true;
    if (!this.#url) return;
    this.#result.removeAttribute('src');
    this.#result.load();
    find('download').removeAttribute('href');
    URL.revokeObjectURL(this.#url);
    this.#url = '';
  }

  async #run(): Promise<void> {
    const wanted = this.prepare();
    if (!wanted || this.#job) return;
    this.reset();
    const job = new AbortController();
    this.#job = job;
    const choices = new FormData(this.#form);
    const fps = choices.get('fps') === '60' ? 60 : 30;
    const scale = choices.get('size') === 'small' ? SMALLER : 1;
    const { width, height } = SHAPES[wanted.shape];
    const began = performance.now();
    const bar = find('progress') as unknown as HTMLProgressElement;
    const text = find('progress-text');
    this.#form.hidden = true;
    bar.value = 0;
    text.textContent = '';
    this.#working.hidden = false;
    this.onBusy(true);
    this.say('Making your video.');
    try {
      const video = await exportEdit(wanted.production, {
        audio: wanted.audio,
        range: wanted.range,
        width: width * scale,
        height: height * scale,
        fps,
        signal: job.signal,
        onProgress: (share) => {
          bar.value = share;
          const spent = (performance.now() - began) / 1000;
          if (share < 0.05) return; // Too early to tell.
          const seconds = Math.ceil((spent / share) * (1 - share));
          const left =
            seconds > 90
              ? `About ${Math.ceil(seconds / 60)} minutes left.`
              : `About ${seconds} seconds left.`;
          if (text.textContent !== left) text.textContent = left;
        },
      });
      this.#url = URL.createObjectURL(video.blob);
      this.#result.src = this.#url;
      const link = find<HTMLAnchorElement>('download');
      link.href = this.#url;
      link.download = `PulseCut edit.${video.extension}`;
      const isChoppy = video.paintedFps < fps * 0.8;
      find('result-note').textContent = [
        `${(video.blob.size / 1e6).toFixed(1)} MB, with nothing inside about your original files: no places, cameras or names.`,
        isChoppy
          ? `This device could only draw ${Math.round(video.paintedFps)} pictures a second, so it may look choppy. Try the smaller size.`
          : '',
        video.playsEverywhere
          ? ''
          : 'This browser makes a less common kind of video that some phones and apps refuse. Chrome, Edge and Safari can make the usual kind.',
      ]
        .filter(Boolean)
        .join(' ');
      this.#done.hidden = false;
      this.say('Your video is ready.');
    } catch (error) {
      if (job.signal.aborted) this.say('Export cancelled.');
      else this.say(PROBLEMS[error instanceof ExportError ? error.problem : 'failed']);
    } finally {
      this.#job = null;
      this.#form.hidden = false;
      this.#working.hidden = true;
      this.onBusy(false);
    }
  }
}
