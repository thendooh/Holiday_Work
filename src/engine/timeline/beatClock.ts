import type { HitKind, SongAnalysis } from '../audio/types';

/** What the music feels like at one instant. Everything is 0..1 except `beatIndex`. */
export interface Feel {
  /** The beat we are in, or -1 before the first. */
  beatIndex: number;
  /** 0 on the beat, approaching 1 just before the next. */
  beatPhase: number;
  energy: number;
  /** These jump up on a hit and then ring out. */
  kick: number;
  snare: number;
  drop: number;
  /** Climbs through a build-up and lets go at the drop. */
  tension: number;
}

/** Seconds for a hit to fade to about a third. */
const DECAY = { kick: 0.16, snare: 0.11, drop: 0.9 };

/**
 * Reads the song's feel at a given time. It keeps no memory between calls, so playing, seeking and
 * exporting frame by frame all give exactly the same picture.
 */
export function feelAt(song: SongAnalysis, time: number): Feel {
  const beatIndex = lastAtOrBefore(song.beats, time);
  const beat = song.beats[beatIndex];
  const next = song.beats[beatIndex + 1];
  const beatLength = next && beat ? next.time - beat.time : 60 / (song.bpm || 120);
  const beatPhase = beat ? Math.min(1, (time - beat.time) / beatLength) : 0;
  const energy = beat ? beat.energy + ((next ?? beat).energy - beat.energy) * beatPhase : 0;

  const dropIndex = lastAtOrBefore(song.drops, time);
  const past = song.drops[dropIndex];
  const coming = song.drops[dropIndex + 1];
  const tension =
    coming && time > coming.buildUpStart
      ? (time - coming.buildUpStart) / (coming.time - coming.buildUpStart)
      : 0;
  return {
    beatIndex,
    beatPhase,
    energy,
    kick: ringOf(song, 'kick', time, DECAY.kick),
    snare: ringOf(song, 'snare', time, DECAY.snare),
    drop: past ? past.strength * Math.exp((past.time - time) / DECAY.drop) : 0,
    tension,
  };
}

function ringOf(song: SongAnalysis, kind: HitKind, time: number, decay: number): number {
  let i = lastAtOrBefore(song.hits, time);
  while (i >= 0 && song.hits[i].kind !== kind && time - song.hits[i].time < 1) i--;
  const hit = song.hits[i];
  return hit?.kind === kind ? hit.strength * Math.exp((hit.time - time) / decay) : 0;
}

/** Index of the last item at or before `time`, or -1. Items must be in time order. */
export function lastAtOrBefore(items: readonly { time: number }[], time: number): number {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (items[middle].time <= time) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}
