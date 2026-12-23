import type { Features } from './features';
import { clamp01, peakNear, percentile, refinePeak } from './math';
import type { Hit, HitKind } from './types';

/** How far, in frames, a drum may sit from its beat and still belong to it (35 ms). */
const BEAT_REACH = 3;
/** Shares of the song's typical strong kick or snare that a hit needs to count as one. */
const THRESHOLD = { kick: 0.5, snare: 0.77 };
/** Between beats, melodies and bass lines are easily mistaken for drums, so ask for more. */
const OFF_BEAT_THRESHOLD = { kick: 0.65, snare: 0.8 };
/** Below these, a song simply has no kick (or snare), and its strongest wobble is not one. */
const FLOOR = { kick: 0.05, snare: 0.04 };

/** Turns raw attack curves into "how kick-like / snare-like is this moment", 1 being typical. */
interface DrumMeter {
  kick(frame: number): number;
  snare(frame: number): number;
}

function createDrumMeter({ frames, frameRate, flux, crack }: Features): DrumMeter {
  const reader = (curve: Float32Array, floor: number): ((frame: number) => number) => {
    // The level of the song's clearest hits: the stronger ones among its top peaks, allowing for
    // drums that play in only part of the song.
    const peaks: number[] = [];
    for (let i = 0; i < frames; i++) {
      if (curve[i] > floor && peakNear(curve, i, BEAT_REACH) === i) peaks.push(curve[i]);
    }
    const strongest = peaks.sort((a, b) => b - a).slice(0, Math.ceil(frames / frameRate / 2));
    const typical = Math.max(floor / 0.5, percentile(strongest, 0.75));
    return (frame) => curve[peakNear(curve, frame, BEAT_REACH)] / typical;
  };
  return { kick: reader(flux.low, FLOOR.kick), snare: reader(crack, FLOOR.snare) };
}

function labelMoment(
  meter: DrumMeter,
  frame: number,
  threshold: typeof THRESHOLD,
): { kind: HitKind; strength: number } {
  const kick = meter.kick(frame);
  const snare = meter.snare(frame);
  // A snare on top of a kick is what the ear follows, so it wins.
  if (snare >= threshold.snare) return { kind: 'snare', strength: clamp01(snare) };
  if (kick >= threshold.kick) return { kind: 'kick', strength: clamp01(kick) };
  return { kind: 'pulse', strength: clamp01(Math.max(kick, snare) / 2) };
}

/**
 * Where a listener would stamp a foot: near 1 at a full kick or snare, and fading to 0 for hits
 * that only just qualify, since those are often bass notes in disguise.
 */
export function drumAccents(features: Features): Float32Array {
  const meter = createDrumMeter(features);
  return Float32Array.from({ length: features.frames }, (_, frame) => {
    const { kind, strength } = labelMoment(meter, frame, OFF_BEAT_THRESHOLD);
    return kind === 'pulse' ? 0 : clamp01(2 * strength - 1);
  });
}

/** Labels every beat, and every strong drum hit between beats. */
export function classifyHits(features: Features, beatTimes: number[]): Hit[] {
  const { frameRate, flux } = features;
  const meter = createDrumMeter(features);
  const beats = beatTimes.map((time) => time * frameRate);

  const hits: Hit[] = [];
  beats.forEach((beat, beatIndex) => {
    hits.push({
      time: beatTimes[beatIndex],
      ...labelMoment(meter, beat, THRESHOLD),
      beatIndex,
      onBeat: true,
    });
    if (beatIndex + 1 >= beats.length) return;

    // Search between this beat and the next, far enough out not to hear either of them again.
    const next = beats[beatIndex + 1];
    const margin = Math.max(2 * BEAT_REACH + 1, (next - beat) * 0.12);
    let last = -Infinity;
    for (let frame = Math.ceil(beat + margin); frame <= next - margin; frame++) {
      for (const curve of [flux.low, flux.snap]) {
        if (frame - last <= BEAT_REACH || peakNear(curve, frame, BEAT_REACH) !== frame) continue;
        const found = labelMoment(meter, frame, OFF_BEAT_THRESHOLD);
        if (found.kind === 'pulse') continue;
        const time = refinePeak(curve, frame) / frameRate;
        const nearest = frame - beat < next - frame ? beatIndex : beatIndex + 1;
        hits.push({ time, ...found, beatIndex: nearest, onBeat: false });
        last = frame;
      }
    }
  });
  return hits;
}
