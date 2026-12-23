import { clamp01, meanBetween } from './math';
import type { Beat, Drop, Highlight } from './types';

const SHORTEST = 15;
const LONGEST = 30;
const MAX_HIGHLIGHTS = 3;
/** The drop feels best just before halfway: room to build, more room to enjoy it. */
const IDEAL_DROP_POSITION = 0.4;

/** Suggests the best parts of the song to edit to, best first. */
export function findHighlights(beats: Beat[], drops: Drop[], duration: number): Highlight[] {
  if (duration <= 0) return [];
  if (duration <= SHORTEST) {
    return [describe(0, duration, clamp01(averageEnergy(beats, 0, duration)), drops)];
  }

  const candidates: Highlight[] = [];
  const starts = barLines(beats, duration);
  for (const start of starts) {
    for (const end of [...starts, duration]) {
      const length = end - start;
      if (length < SHORTEST || length > LONGEST) continue;
      candidates.push(describe(start, end, scoreWindow(beats, drops, start, end), drops));
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  // Prefer separate parts of the song; let short songs reuse up to half a window for more choice.
  const chosen: Highlight[] = [];
  for (const allowedOverlap of [0, 0.5]) {
    for (const candidate of candidates) {
      if (chosen.length === MAX_HIGHLIGHTS) return chosen;
      if (chosen.every((other) => overlap(candidate, other) <= allowedOverlap)) {
        chosen.push(candidate);
      }
    }
  }
  return chosen;
}

/** Shared time as a fraction of the shorter window. */
function overlap(a: Highlight, b: Highlight): number {
  const shared = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  return Math.max(0, shared) / Math.min(a.end - a.start, b.end - b.start);
}

/** Places a window may start or end. Without a beat to go by, every two seconds will do. */
function barLines(beats: Beat[], duration: number): number[] {
  const bars = beats.filter((beat) => beat.beatInBar === 0).map((beat) => beat.time);
  if (bars.length > 1) return bars;
  return Array.from({ length: Math.ceil(duration / 2) }, (_, i) => i * 2);
}

function averageEnergy(beats: Beat[], start: number, end: number): number {
  const inside = beats.filter((beat) => beat.time >= start && beat.time < end);
  return meanBetween(
    inside.map((beat) => beat.energy),
    0,
    inside.length,
  );
}

const mainDrop = (drops: Drop[], start: number, end: number): Drop | undefined =>
  drops
    .filter((drop) => drop.time - start >= 4 && end - drop.time >= 7.5)
    .sort((a, b) => b.strength - a.strength)[0];

function scoreWindow(beats: Beat[], drops: Drop[], start: number, end: number): number {
  const drop = mainDrop(drops, start, end);
  if (!drop) return 0.5 * averageEnergy(beats, start, end);
  const offCentre = Math.abs((drop.time - start) / (end - start) - IDEAL_DROP_POSITION);
  const buildUpShown = clamp01((drop.time - start) / (drop.time - drop.buildUpStart));
  const payoff = averageEnergy(beats, drop.time, end);
  return (
    0.5 + 0.25 * drop.strength + 0.1 * buildUpShown + 0.1 * payoff + 0.05 * (1 - 2 * offCentre)
  );
}

function describe(start: number, end: number, score: number, drops: Drop[]): Highlight {
  const drop = mainDrop(drops, start, end);
  return {
    start,
    end,
    score: clamp01(score),
    kind: drop ? 'build-and-drop' : 'high-energy',
    dropTime: drop?.time ?? null,
  };
}
