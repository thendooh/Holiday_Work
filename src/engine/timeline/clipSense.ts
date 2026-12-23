/** Works out what is happening in a clip from a few tiny grey pictures of it. */

/** Closer than this, two "different" moments would look like the same one. */
const APART = 0.8;
const MOST_MOMENTS = 4;

/**
 * The liveliest instants of a clip, best first. `motion[i]` is how much the picture changed around
 * `times[i]`. It is only a guess at what matters, which is why people can pin their own.
 */
export function findMoments(
  times: readonly number[],
  motion: readonly number[],
  duration: number,
): number[] {
  const middle = duration / 2;
  const busiest = Math.max(...motion, 1e-6);
  const ranked = times
    .map((time, i) => {
      // Neighbors count too: lasting action beats a single flicker.
      const around = (motion[i - 1] ?? 0) * 0.25 + motion[i] * 0.5 + (motion[i + 1] ?? 0) * 0.25;
      // With little to choose between, the middle wins. People start filming early and stop late.
      const central = 1 - Math.abs(time - middle) / (middle || 1);
      return { time, score: around / busiest + 0.15 * central };
    })
    .sort((a, b) => b.score - a.score);
  const moments: number[] = [];
  for (const { time } of ranked) {
    if (moments.length === MOST_MOMENTS) break;
    if (moments.every((other) => Math.abs(other - time) >= APART)) moments.push(time);
  }
  return moments;
}

/** Largest movement looked for between two pictures, as a share of their size. */
const REACH = 0.2;

/**
 * Which way the whole picture moved between two square grey pictures, as a share of their size.
 * Reports no movement unless shifting explains the change much better than standing still.
 */
export function estimateDrift(
  before: Float32Array,
  after: Float32Array,
  size: number,
): { x: number; y: number } {
  const reach = Math.floor(size * REACH);
  const mismatch = (dx: number, dy: number): number => {
    let sum = 0;
    for (let y = reach; y < size - reach; y++) {
      for (let x = reach; x < size - reach; x++) {
        sum += Math.abs(after[y * size + x] - before[(y - dy) * size + x - dx]);
      }
    }
    return sum;
  };
  const still = mismatch(0, 0);
  let best = { x: 0, y: 0, cost: still * 0.7 };
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      const cost = mismatch(x, y);
      if (cost < best.cost) best = { x, y, cost };
    }
  }
  return { x: best.x / size, y: best.y / size };
}
