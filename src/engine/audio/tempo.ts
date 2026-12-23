import { meanBetween, peakNear, percentile, refinePeak, sampleAt } from './math';

export interface BeatGrid {
  bpm: number;
  /** True when one fixed tempo explains the song as well as a free-moving one. */
  steady: boolean;
  /** 0..1. How strongly the song repeats at the beat. */
  confidence: number;
  /** Beat times in seconds, covering the whole song, silent stretches included. */
  beats: number[];
}

const MIN_BPM = 60;
const MAX_BPM = 190;
/** Listeners tap along nearest to this tempo; it settles half-time/double-time ties. */
const PREFERRED_BPM = 118;
const PREFERENCE_WIDTH = 0.75; // octaves
const MIN_SECONDS = 4;
/** How firmly the tracker holds its tempo from one beat to the next. */
const TIGHTNESS = 100;
/**
 * A fixed grid must catch this share of what the flexible tracker catches to be believed. Steady
 * songs score 0.66 or more (the flexible tracker wanders after stray notes in quiet passages, so
 * it always catches a little extra). A drummer drifting by 2% scores about 0.4.
 */
const STEADY_SHARE = 0.6;
/** The "and" must be drummed this much more often than the beat before we swap them. */
const SHIFT_MARGIN = 1.2;
const DOUBLING_SHARE = 0.7;
/** Few songs are felt slower than this, so less evidence is needed to double them. */
const SLUGGISH_BPM = 80;
const CRAWLING_DOUBLING_SHARE = 0.55;
/** Beats this close to the shortest allowed (above roughly 150 bpm) may be double time. */
const DOUBTFUL = 1.25;
/** Seconds. Beats further than this from their attacks would start to look late. */
const STEADY_DRIFT = 0.012;

/**
 * Finds the beat in an onset envelope (a curve that peaks at every attack).
 *
 * `accents` marks where recognizable drums play. Loud bass and hats often fall between beats, so
 * loudness alone cannot tell the beat from the "and" after it; kicks and snares can.
 *
 * Returns null when there is nothing to follow.
 */
export function trackBeats(
  envelope: Float32Array,
  frameRate: number,
  accents: Float32Array = new Float32Array(envelope.length),
): BeatGrid | null {
  if (envelope.length < MIN_SECONDS * frameRate) return null;
  const novelty = emphasizePeaks(envelope, frameRate);
  if (!novelty) return null;

  const estimate = estimatePeriod(novelty, frameRate);
  const free = followBeats(novelty, estimate.period);
  if (free.length < 4) return null;

  const averagePeriod = (free.at(-1)! - free[0]) / (free.length - 1);
  const grid = fitGrid(novelty, averagePeriod);
  const fits = grid.score >= STEADY_SHARE * caught(novelty, free);
  const drift = fits ? measureDrift(novelty, grid.frames) : [];
  // Even a good fit can hide a live drummer leaning a hair ahead or behind for bars at a time.
  // A machine-made song agrees with its grid nearly everywhere; one stray synth part is no drift.
  const onGrid = drift.filter((offset) => Math.abs(offset) < STEADY_DRIFT * frameRate);
  const steady = fits && onGrid.length >= drift.length / 2;
  const found = steady
    ? grid.frames
    : fits
      ? grid.frames.map((frame, i) => frame + drift[i])
      : free.map((frame) => settle(novelty, frame));
  const frames = matchDrums(found, accents, (60 * frameRate) / MAX_BPM);

  const spacing = (frames.at(-1)! - frames[0]) / (frames.length - 1);
  return {
    bpm: (60 * frameRate) / spacing,
    steady,
    confidence: estimate.confidence,
    beats: coverSong(frames, envelope.length).map((frame) => frame / frameRate),
  };
}

/** How far the attacks around each beat sit from it, in frames, averaged over nearby beats. */
function measureDrift(novelty: Float32Array, beats: number[]): number[] {
  const offsets = beats.map((beat) => {
    const peak = peakNear(novelty, beat, 5);
    const weight = novelty[peak] > 0.3 ? novelty[peak] : 0;
    return { weight, value: refinePeak(novelty, peak) - beat };
  });
  return beats.map((_, i) => {
    let sum = 0;
    let weights = 0;
    for (const { weight, value } of offsets.slice(Math.max(0, i - 6), i + 7)) {
      sum += weight * value;
      weights += weight;
    }
    // Without several clear attacks nearby there is no evidence of drift.
    return weights > 2 ? sum / weights : 0;
  });
}

/** Moves the beat by half, or changes its speed, when that is plainly where the drums are. */
function matchDrums(frames: number[], accents: Float32Array, shortestPeriod: number): number[] {
  const between = (a: number[], share: number): number[] =>
    a.slice(1).map((frame, i) => a[i] + share * (frame - a[i]));
  const drummed = (a: number[]): number =>
    a.reduce((sum, frame) => sum + accents[Math.round(frame)], 0) / a.length;

  const shifted = between(frames, 0.5);
  const onBeat = drummed(frames);
  const best = drummed(shifted) > SHIFT_MARGIN * onBeat ? shifted : frames;

  // Two speeds can fit the same song. The faster one is right only if its extra beats are drummed
  // nearly as often as the rest: true for drum and bass, false for hats ticking twice per beat.
  const spacing = (frames.at(-1)! - frames[0]) / (frames.length - 1);
  if (spacing < DOUBTFUL * shortestPeriod) {
    const [evens, odds] = [0, 1].map((side) => best.filter((_, i) => i % 2 === side));
    const slow = drummed(odds) > drummed(evens) ? odds : evens;
    return drummed(best) > DOUBLING_SHARE * drummed(slow) ? best : slow;
  }
  if (spacing / 2 < shortestPeriod) return best;
  const doubled = [...frames, ...shifted].sort((a, b) => a - b);
  const doubledShifted = between(doubled, 0.5);
  const fast = drummed(doubledShifted) > SHIFT_MARGIN * drummed(doubled) ? doubledShifted : doubled;
  const isCrawling = spacing > shortestPeriod * (MAX_BPM / SLUGGISH_BPM);
  const share = isCrawling ? CRAWLING_DOUBLING_SHARE : DOUBLING_SHARE;
  return drummed(fast) > share * drummed(best) ? fast : best;
}

/** Average onset strength at the beats, forgiving the rounding of time into frames. */
const caught = (novelty: Float32Array, frames: number[]): number =>
  frames.reduce((sum, frame) => sum + novelty[peakNear(novelty, frame, 1)], 0) / frames.length;

/** Removes the slow-moving background, softens spikes, and scales to unit variance. */
function emphasizePeaks(envelope: Float32Array, frameRate: number): Float32Array | null {
  const n = envelope.length;
  const running = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) running[i + 1] = running[i] + envelope[i];
  const reach = Math.round(frameRate * 0.4);
  const sharp = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const from = Math.max(0, i - reach);
    const to = Math.min(n, i + reach + 1);
    sharp[i] = Math.max(0, envelope[i] - (running[to] - running[from]) / (to - from));
  }
  const out = new Float32Array(n);
  let sumSquares = 0;
  for (let i = 0; i < n; i++) {
    out[i] = 0.5 * sharp[i] + 0.25 * ((sharp[i - 1] ?? 0) + (sharp[i + 1] ?? 0));
    sumSquares += out[i] ** 2;
  }
  const scale = Math.sqrt(sumSquares / n);
  if (scale < 1e-6) return null;
  for (let i = 0; i < n; i++) out[i] /= scale;
  return out;
}

/** Scores every plausible beat length by how well the song matches itself one beat later. */
function estimatePeriod(
  novelty: Float32Array,
  frameRate: number,
): { period: number; confidence: number } {
  const longest = Math.ceil((4 * 60 * frameRate) / MIN_BPM) + 2;
  const mean = meanBetween(novelty, 0, novelty.length);
  const similarity = new Float32Array(longest + 1);
  for (let lag = 0; lag <= longest && lag < novelty.length; lag++) {
    let sum = 0;
    for (let i = lag; i < novelty.length; i++) {
      sum += (novelty[i] - mean) * (novelty[i - lag] - mean);
    }
    similarity[lag] = sum / (novelty.length - lag);
  }
  const best = { period: 0, score: -Infinity, similarity: 0 };
  const from = (60 * frameRate) / MAX_BPM;
  const to = (60 * frameRate) / MIN_BPM;
  for (let period = from; period <= to; period += 0.1) {
    // Music that repeats every beat also repeats every two, and most of all every bar.
    const support =
      sampleAt(similarity, period) +
      0.7 * sampleAt(similarity, 2 * period) +
      sampleAt(similarity, 4 * period);
    const octaves = Math.log2((60 * frameRate) / period / PREFERRED_BPM);
    const score = support * Math.exp(-0.5 * (octaves / PREFERENCE_WIDTH) ** 2);
    if (score > best.score) Object.assign(best, { period, score, similarity: support / 2.7 });
  }
  const confidence = Math.min(1, Math.max(0, best.similarity / (similarity[0] || 1)));
  return { period: best.period, confidence };
}

/**
 * Dynamic programming (after Ellis, 2007): the chain of beats that catches the most onset
 * strength while keeping its spacing close to `period`.
 */
function followBeats(novelty: Float32Array, period: number): number[] {
  const n = novelty.length;
  const score = new Float64Array(n);
  const previous = new Int32Array(n).fill(-1);
  const nearest = Math.round(period / 2);
  const furthest = Math.round(period * 2);
  const penalty = Array.from(
    { length: furthest + 1 },
    (_, lag) => -TIGHTNESS * Math.log(Math.max(lag, 1) / period) ** 2,
  );
  for (let i = 0; i < n; i++) {
    let best = 0;
    for (let lag = nearest; lag <= furthest && lag <= i; lag++) {
      const candidate = score[i - lag] + penalty[lag];
      if (candidate > best) {
        best = candidate;
        previous[i] = i - lag;
      }
    }
    score[i] = novelty[i] + best;
  }
  let end = n - 1;
  for (let i = Math.max(0, n - Math.round(period)); i < n; i++) if (score[i] > score[end]) end = i;
  const beats: number[] = [];
  for (let i = end; i >= 0; i = previous[i]) beats.push(i);
  return beats.reverse();
}

interface Grid {
  /** Average onset strength per beat. */
  score: number;
  frames: number[];
}

/** Finds the single tempo and offset whose evenly spaced beats catch the most onset strength. */
function fitGrid(novelty: Float32Array, around: number): Grid {
  const n = novelty.length;
  const best = { period: around, phase: 0, score: -Infinity };
  // Step so finely that the last beat moves by at most half a frame between tries.
  const step = (0.5 * around) / n;
  for (let period = around * 0.985; period <= around * 1.015; period += step) {
    for (let phase = 0; phase < period; phase++) {
      let sum = 0;
      let count = 0;
      for (let at = phase; at < n; at += period, count++) sum += novelty[Math.round(at)] || 0;
      if (sum / count > best.score) Object.assign(best, { period, phase, score: sum / count });
    }
  }
  // Polish below one frame: a weighted straight-line fit through the attacks near each beat.
  let { period, phase } = best;
  for (let pass = 0; pass < 2; pass++) {
    let w = 0;
    let wx = 0;
    let wy = 0;
    let wxx = 0;
    let wxy = 0;
    for (let k = 0; phase + k * period < n; k++) {
      const peak = peakNear(novelty, phase + k * period, 3);
      const weight = novelty[peak];
      const y = refinePeak(novelty, peak);
      w += weight;
      wx += weight * k;
      wy += weight * y;
      wxx += weight * k * k;
      wxy += weight * k * y;
    }
    const spread = w * wxx - wx * wx;
    if (spread <= 0) break;
    period = (w * wxy - wx * wy) / spread;
    phase = (wy - period * wx) / w;
  }
  const frames: number[] = [];
  for (let at = phase; at < n; at += period) if (at >= 0) frames.push(at);
  return { score: caught(novelty, frames), frames };
}

/** Moves a beat onto the attack right beside it, if there is a clear one. */
function settle(novelty: Float32Array, frame: number): number {
  const peak = peakNear(novelty, frame, 2);
  return novelty[peak] > 1 ? refinePeak(novelty, peak) : frame;
}

/** Continues the beat out to both ends of the song. */
function coverSong(frames: number[], length: number): number[] {
  const typical = (from: number): number =>
    percentile(
      frames.slice(from, from + 9).flatMap((frame, i, all) => (i ? [frame - all[i - 1]] : [])),
      0.5,
    );
  const opening = typical(0);
  const closing = typical(Math.max(0, frames.length - 9));
  const out = [...frames];
  while (out[0] - opening >= 0) out.unshift(out[0] - opening);
  while (out.at(-1)! + closing < length) out.push(out.at(-1)! + closing);
  return out;
}
