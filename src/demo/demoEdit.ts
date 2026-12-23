import type { SongAnalysis } from '../engine/audio/types';
import type { ClipSource } from '../engine/render/clipSource';
import type { Edit, Shot } from '../engine/timeline/frame';
import type { ImpactSettings } from '../engine/timeline/impact';
import { RAMP_TO_MOMENT, sourceInFor, STEADY } from '../engine/timeline/speedCurve';
import type { Transition } from '../engine/timeline/transitions';

/** Calm moves for calm music, big moves for the drop. Each list shows off its transitions in turn. */
const CALM: Transition[] = [
  { kind: 'cross-zoom', feel: 'silky' },
  { kind: 'pan-left', feel: 'silky' },
  { kind: 'zoom-in', feel: 'silky' },
];
const LIVELY: Transition[] = [
  { kind: 'pan-left', feel: 'snappy' },
  { kind: 'zoom-in', feel: 'snappy' },
  { kind: 'cut', feel: 'snappy' },
  { kind: 'spin', feel: 'punchy' },
  { kind: 'pan-up', feel: 'snappy' },
  { kind: 'zoom-out', feel: 'punchy' },
  { kind: 'cut', feel: 'snappy' },
  { kind: 'pan-right', feel: 'punchy' },
];
const INTO_DROP: Transition = { kind: 'zoom-in', feel: 'punchy' };
/** The slowest part of RAMP_TO_MOMENT, where the best moment belongs. */
const MOMENT_SHARE = 0.45;

/**
 * Cuts the demo clips to a song by simple rules, to show the motion engine at work. The real
 * auto-edit, which studies the clips too, replaces this in Milestone 3.
 */
export function buildDemoEdit(
  song: SongAnalysis,
  clips: readonly Pick<ClipSource, 'isPhoto' | 'moment'>[],
  impact: ImpactSettings,
): Edit {
  const cuts = findCuts(song);
  const drops = new Set(song.drops.map((drop) => drop.time));
  let calmCount = 0;
  let livelyCount = 0;
  const shots = cuts.map((start, i): Shot => {
    const end = cuts[i + 1] ?? song.duration;
    const clip = i % clips.length;
    const { isPhoto, moment } = clips[clip];
    const transition = drops.has(start)
      ? INTO_DROP
      : isLively(song, start)
        ? LIVELY[livelyCount++ % LIVELY.length]
        : CALM[calmCount++ % CALM.length];

    const length = end - start;
    const target = start + MOMENT_SHARE * length;
    const beat = song.beats
      .filter(({ time }) => time > start + 0.2 * length && time < start + 0.8 * length)
      .sort((a, b) => Math.abs(a.time - target) - Math.abs(b.time - target))[0];
    const ramps = !isPhoto && beat !== undefined && length < 3;
    const speed = ramps ? RAMP_TO_MOMENT : STEADY;
    const landsAt = beat ? beat.time - start : length / 2;
    return {
      clip,
      start,
      end,
      sourceIn: isPhoto ? 0 : sourceInFor(speed, moment, landsAt, length),
      speed,
      transition,
      isPhoto,
    };
  });
  return { shots, impact };
}

/** The sixteen bars after a drop, or anywhere loud in a song that has none. */
function isLively(song: SongAnalysis, time: number): boolean {
  const bars = 16 * 4 * (60 / (song.bpm || 120));
  if (song.drops.length) {
    return song.drops.some((drop) => time >= drop.time - 1e-6 && time < drop.time + bars);
  }
  const beat = song.beats.find((b) => b.time >= time);
  return (beat?.energy ?? 0) > 0.7;
}

function findCuts(song: SongAnalysis): number[] {
  const { beats, drops, duration } = song;
  if (beats.length < 8) {
    return Array.from({ length: Math.max(1, Math.ceil(duration / 3)) }, (_, i) => i * 3);
  }
  const cuts = [0];
  let i = beats.findIndex((beat) => beat.beatInBar === 0 && beat.time > 1);
  while (i >= 0 && i < beats.length && beats[i].time < duration - 1) {
    cuts.push(beats[i].time);
    const nextDrop = drops.find((drop) => drop.beatIndex > i);
    const untilDrop = nextDrop ? nextDrop.beatIndex - i : Infinity;
    // Long holds, then shorter ones as the drop gets close, then quick cuts.
    const hold = isLively(song, beats[i].time) ? (cuts.length % 5 === 0 ? 4 : 2) : 8;
    const wanted = untilDrop <= 16 && hold === 8 ? 4 : hold;
    i += Math.min(wanted, untilDrop);
  }
  return cuts;
}
