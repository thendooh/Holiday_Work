import { TIMBRE_BANDS, type Features } from './features';
import { clamp01, meanBetween, percentile } from './math';
import type { Beat, Drop, Hit } from './types';

const BAR = 4;
/** Half an analysis window, in frames. */
const LOOKAHEAD = 2;
const FAINTEST = -60;
const decibels = (power: number): number => 10 * Math.log10(power + 10 ** (FAINTEST / 10));

/** The song summarized once per beat. */
export interface BeatProfile {
  /** Loudness and bass level in dB, relative to the song's own loud passages. */
  loudness: number[];
  bass: number[];
  /** How busy the high end is: hats, rolls, risers. This is what tension is made of. */
  tension: number[];
  /** Overall intensity, 0..1. */
  energy: number[];
  /** How much the harmony and tone change on arriving at this beat. */
  change: number[];
}

export function profileBeats(features: Features, beatTimes: number[]): BeatProfile {
  const { frameRate, frames, power, flux, timbre } = features;
  const edges = beatTimes.map((time) => Math.round(time * frameRate));
  edges.push(Math.min(frames, 2 * edges.at(-1)! - (edges.at(-2) ?? 0)));
  // Each frame sees a little way ahead, so a beat's last frames already hear the next beat.
  const perBeat = (curve: Float32Array): number[] =>
    beatTimes.map((_, i) => meanBetween(curve, edges[i], edges[i + 1] - LOOKAHEAD));

  const loudness = perBeat(power.full).map(decibels);
  const rawBass = perBeat(power.low).map(decibels);
  // Below this the ear hears no bass at all, and differences between faint rumbles mean nothing.
  const noBass = percentile(rawBass, 0.95) - 30;
  const bass = rawBass.map((level) => Math.max(level, noBass));
  const airFlux = perBeat(flux.air);
  const snapFlux = perBeat(flux.snap);
  const snapLevel = perBeat(power.snap).map(decibels);
  const airMax = Math.max(1e-6, percentile(airFlux, 0.95));
  const snapMax = Math.max(1e-6, percentile(snapFlux, 0.95));
  const levelTop = percentile(snapLevel, 0.95);
  const tension = beatTimes.map(
    (_, i) =>
      (clamp01(airFlux[i] / airMax) +
        clamp01(snapFlux[i] / snapMax) +
        clamp01(1 + (snapLevel[i] - levelTop) / 30)) /
      3,
  );

  const scale = (values: number[]): ((value: number) => number) => {
    const top = percentile(values, 0.95);
    // At least 12 dB of range, so a song that never changes reads as evenly full.
    const range = Math.max(12, top - percentile(values, 0.05));
    return (value) => clamp01(1 - (top - value) / range);
  };
  const loudScale = scale(loudness);
  const bassScale = scale(bass);
  const energy = beatTimes.map(
    (_, i) => 0.5 * loudScale(loudness[i]) + 0.3 * bassScale(bass[i]) + 0.2 * tension[i],
  );

  const colors = beatTimes.map((_, i) => {
    const mean = new Float32Array(TIMBRE_BANDS);
    const width = Math.max(1, edges[i + 1] - edges[i]);
    for (let f = edges[i]; f < Math.min(frames, edges[i + 1]); f++) {
      for (let b = 0; b < TIMBRE_BANDS; b++) mean[b] += timbre[f * TIMBRE_BANDS + b] / width;
    }
    return mean;
  });
  const change = colors.map((color, i) =>
    i ? color.reduce((sum, v, b) => sum + Math.abs(v - colors[i - 1][b]), 0) / TIMBRE_BANDS : 0,
  );
  return { loudness, bass, tension, energy, change };
}

/** Beats needed on each side to judge a drop. */
const BEFORE = 8;
const AFTER = 8;
const MIN_DROP_SCORE = 0.45;
/** Drops closer together than this are one drop. */
const MIN_SPACING = 16;
const MAX_BUILD_UP = 32;
/** dB below the song's loud passages. */
const AUDIBLE = -45;

/**
 * A drop is where bass and drums crash in, stay in, and were set up by rising tension.
 * All three matter: without the last, any verse entering after a quiet intro would qualify.
 */
export function findDrops(profile: BeatProfile, beatTimes: number[]): Drop[] {
  const { bass, loudness, tension } = profile;
  const n = beatTimes.length;
  // Judged a bar at a time, because many grooves rest the bass on some beats of each bar.
  const barBass = bass.map((_, i) => meanBetween(bass, i, i + BAR));
  const fullBass = percentile(barBass, 0.85);

  const scoreAt = (i: number): number => {
    const before = meanBetween(bass, i - BEFORE, i);
    const jump = clamp01((meanBetween(bass, i, i + AFTER) - before) / 20);
    const lift = clamp01((meanBetween(loudness, i, i + 4) - meanBetween(loudness, i - 4, i)) / 12);
    const stays = Math.min(barBass[i], barBass[i + BAR]);
    const full = clamp01(1 - (fullBass - stays - 3) / 10);
    const build = Math.max(
      ...[8, 16, 32].map((reach) =>
        i >= reach
          ? meanBetween(tension, i - 4, i) - meanBetween(tension, i - reach, i - reach + 4)
          : 0,
      ),
    );
    if (jump < 0.2) return 0;
    return (0.7 * jump + 0.3 * lift) * full * (0.35 + 0.65 * clamp01(build / 0.3));
  };

  // Leading silence is not a build-up: the song has to be playing before it can drop.
  const firstAudible = loudness.findIndex((level) => level > AUDIBLE);
  const candidates = beatTimes
    .map((_, beatIndex) => ({ beatIndex, score: 0 }))
    .filter(({ beatIndex: i }) => i - BEFORE >= firstAudible && i + AFTER <= n)
    .filter(({ beatIndex }) => isSharpestEdge(bass, beatIndex))
    .map(({ beatIndex }) => ({ beatIndex, score: scoreAt(beatIndex) }))
    .filter(({ score }) => score >= MIN_DROP_SCORE)
    .sort((a, b) => b.score - a.score);

  const chosen: typeof candidates = [];
  for (const candidate of candidates) {
    const isNew = chosen.every((d) => Math.abs(d.beatIndex - candidate.beatIndex) >= MIN_SPACING);
    if (isNew) chosen.push(candidate);
  }
  return chosen
    .sort((a, b) => a.beatIndex - b.beatIndex)
    .map(({ beatIndex, score }) => ({
      time: beatTimes[beatIndex],
      beatIndex,
      strength: clamp01(score),
      buildUpStart: beatTimes[findBuildUp(bass, beatIndex)],
    }));
}

/** True where the bass steps up more abruptly than anywhere within a bar either side. */
function isSharpestEdge(bass: number[], beat: number): boolean {
  const step = (i: number): number =>
    meanBetween(bass, i, i + BAR) - meanBetween(bass, i - BAR, i) + 0.5 * (bass[i] - bass[i - 1]);
  const here = step(beat);
  if (here <= 0) return false;
  for (let i = beat - BAR; i <= beat + BAR; i++) if (i !== beat && step(i) > here) return false;
  return true;
}

/** Walks back from the drop, bar by bar, for as long as the bass stays held back. */
function findBuildUp(bass: number[], drop: number): number {
  const quiet = meanBetween(bass, drop - 4, drop);
  const heldBack = quiet + 0.25 * (meanBetween(bass, drop, drop + AFTER) - quiet);
  let start = Math.max(0, drop - 4);
  while (
    start - BAR >= 0 &&
    drop - start + BAR <= MAX_BUILD_UP &&
    meanBetween(bass, start - BAR, start) < heldBack
  ) {
    start -= BAR;
  }
  return start;
}

/** Works out which beat of each four is the "one". */
export function findBarStart(profile: BeatProfile, hits: Hit[], drops: Drop[]): number {
  const onBeat = hits.filter((hit) => hit.onBeat);
  const typicalChange = percentile(profile.change, 0.9) || 1;
  const votes = [0, 1, 2, 3].map((phase) => {
    let vote = 0;
    for (const hit of onBeat) {
      const position = (hit.beatIndex - phase + BAR) % BAR;
      if (hit.kind === 'snare') vote += position % 2 === 1 ? 1 : -1;
      if (hit.kind === 'kick') vote += position === 0 ? 0.6 : position === 2 ? 0.3 : 0;
    }
    vote /= Math.max(1, onBeat.length);
    const arrivals = profile.change.filter((_, i) => i % BAR === phase);
    vote += meanBetween(arrivals, 0, arrivals.length) / typicalChange;
    // Songs all but always drop on the one.
    for (const drop of drops) if (drop.beatIndex % BAR === phase) vote += drop.strength;
    return vote;
  });
  return votes.indexOf(Math.max(...votes));
}

export function describeBeats(beatTimes: number[], energy: number[], barStart: number): Beat[] {
  return beatTimes.map((time, index) => ({
    time,
    index,
    beatInBar: ((index - barStart + BAR) % BAR) as Beat['beatInBar'],
    energy: energy[index],
  }));
}
