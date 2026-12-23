/** Plays one song. Its position comes from the audio hardware clock, never from a timer. */
export class Player {
  readonly context = new AudioContext();
  /** Tap for visuals that react to the live sound. */
  readonly analyser = this.context.createAnalyser();
  #audio: AudioBuffer | null = null;
  #source: AudioBufferSourceNode | null = null;
  #startedAt = 0;
  #position = 0;

  constructor(private readonly onChange: () => void) {
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.72;
    this.analyser.connect(this.context.destination);
  }

  get playing(): boolean {
    return this.#source !== null;
  }

  /** Seconds into the song, as heard: what reaches the speakers now left the clock a bit earlier. */
  get time(): number {
    if (!this.#source) return this.#position;
    const heard = this.context.currentTime - (this.context.outputLatency || 0) - this.#startedAt;
    return Math.min(Math.max(heard, this.#position), this.#audio?.duration ?? 0);
  }

  load(audio: AudioBuffer): void {
    this.pause();
    this.#audio = audio;
    this.#position = 0;
  }

  /** Lets go of the song, so the browser can free its memory. */
  unload(): void {
    this.pause();
    this.#audio = null;
    this.#position = 0;
  }

  async play(from = this.#position): Promise<void> {
    const audio = this.#audio;
    if (!audio) return;
    this.#stop();
    await this.context.resume();
    if (this.#source || audio !== this.#audio) return; // Another press got here first.
    this.#position = from >= audio.duration - 0.05 ? 0 : Math.max(0, from);
    const source = this.context.createBufferSource();
    source.buffer = audio;
    source.connect(this.analyser);
    source.onended = () => {
      if (this.#source !== source) return;
      this.#stop();
      this.#position = 0;
      this.onChange();
    };
    this.#startedAt = this.context.currentTime - this.#position;
    source.start(0, this.#position);
    this.#source = source;
    this.onChange();
  }

  pause(): void {
    this.#position = this.time;
    this.#stop();
    this.onChange();
  }

  seek(time: number): void {
    if (this.playing) void this.play(time);
    else this.#position = Math.max(0, time);
  }

  #stop(): void {
    const source = this.#source;
    this.#source = null;
    source?.stop();
    source?.disconnect();
  }
}
