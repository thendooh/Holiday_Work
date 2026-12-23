/** Points along a ribbon, and how many past waves it is woven from. */
export const POINTS = 256;
export const ROWS = 64;
/** Waves are kept at a fixed rate, so ribbons flow at the same speed on every screen. */
const ROWS_PER_SECOND = 60;
/** Share of the audio window searched for a place to start drawing. */
const SEARCH = 0.5;

/**
 * Turns raw sound into the line people remember from old media players, and remembers the last
 * second of it. Each strand of a ribbon shows one slightly older wave, so sound travels across it.
 */
export class WaveHistory {
  readonly data = new Float32Array(POINTS * ROWS);
  /** Row of the newest wave. */
  head = 0;
  /** How far we are towards the next row, 0..1. */
  fraction = 0;
  readonly #wave = new Float32Array(POINTS);
  #loudest = 0.05;

  /** Adds the sound of the last `dt` seconds. */
  push(samples: Float32Array, dt: number): void {
    const start = findStart(samples);
    const step = (samples.length * (1 - SEARCH)) / POINTS;
    let peak = 0;
    const fresh = new Float32Array(POINTS);
    for (let i = 0; i < POINTS; i++) {
      // Averaging overlapping stretches smooths the fizz out and leaves the body of the sound.
      let sum = 0;
      const from = Math.floor(start + i * step);
      const span = Math.ceil(step * 4);
      for (let k = 0; k < span; k++) sum += samples[from + k] ?? 0;
      fresh[i] = sum / span;
      peak = Math.max(peak, Math.abs(fresh[i]));
    }
    // Quiet songs deserve big ribbons too. The level adapts over a few seconds.
    this.#loudest = Math.max(0.03, peak, this.#loudest * Math.exp(-dt / 4));
    const blend = 1 - Math.exp(-dt / 0.035);
    for (let i = 0; i < POINTS; i++) {
      this.#wave[i] += (fresh[i] / this.#loudest - this.#wave[i]) * blend;
    }
    this.fraction += dt * ROWS_PER_SECOND;
    while (this.fraction >= 1) {
      this.fraction -= 1;
      this.head = (this.head + 1) % ROWS;
      this.data.set(this.#wave, this.head * POINTS);
    }
  }
}

/** Starts every wave at the same kind of place, a steep upward crossing, so the line holds still. */
function findStart(samples: Float32Array): number {
  let best = 0;
  let steepest = 0;
  const reach = 24;
  for (let i = reach; i < samples.length * SEARCH - reach; i++) {
    if (samples[i - 1] > 0 || samples[i] <= 0) continue;
    const rise = samples[i + reach] - samples[i - reach];
    if (rise > steepest) {
      steepest = rise;
      best = i;
    }
  }
  return best;
}
