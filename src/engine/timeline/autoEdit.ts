import type { Beat, SongAnalysis } from '../audio/types';
import { feelAt } from './beatClock';
import type { Edit, Shot } from './frame';
import type { ImpactSettings } from './impact';
import { landingRoom, landMoment } from './landing';
import { STEADY } from './speedCurve';
import type { Transition, TransitionKind } from './transitions';

/** What the auto-edit needs to know about a clip. */
export interface ClipFacts {
  id: string;
  isPhoto: boolean;
  /** Seconds. 0 for photos. */
  duration: number;
  /** Its liveliest instants, best first. */
  moments: readonly number[];
  /** Which way the picture tends to move, as a share of its size. Negative x is to the left. */
  drift: { x: number; y: number };
}

export interface AutoEditOptions {
  /** Each number gives a different cut. The same number always gives the same one. */
  variation: number;
  /** Moments chosen by the person, by clip id. */
  pins: Readonly<Record<string, number>>;
  impact: ImpactSettings;
}

type Mood = 'calm' | 'build' | 'lively' | 'drop';
interface Slot {
  start: number;
  end: number;
  mood: Mood;
  energy: number;
}

/** How long a shot should feel, in seconds. Real footage needs time to read, even on a drop. */
const PACE: Record<Mood, number> = { calm: 3.4, build: 1.9, lively: 1.5, drop: 0.95 };
/** Bars that count as "the drop" before the pace eases again. */
const DROP_BARS = 8;
/** Every so many quick shots, one runs twice as long, so the eye can rest. */
const BREATHE_EVERY = 5;
/** Longer shots play at normal speed. Speed ramps are for quick ones. */
const LONGEST_RAMP = 2.6;
/** Slower than this is noticeable, so another beat is tried first. */
const COMFORTABLE = 0.45;
/** Movement smaller than this is camera shake, not a direction. */
const REAL_DRIFT = 0.04;

/** Cuts clips to one part of a song. */
export function autoEdit(
  song: SongAnalysis,
  clips: readonly ClipFacts[],
  range: { start: number; end: number },
  { variation, pins, impact }: AutoEditOptions,
): Edit {
  if (!clips.length) return { shots: [], impact };
  const slots = planSlots(song, range, variation);
  const casting = castClips(slots, clips, pins, variation);
  const shots = slots.map((slot, i): Shot => {
    const { clip, moment } = casting[i];
    const base = { clip, start: slot.start, end: slot.end, isPhoto: clips[clip].isPhoto };
    const transition: Transition = { kind: 'cut', feel: 'snappy' };
    if (moment === null) return { ...base, transition, sourceIn: 0, speed: STEADY, lands: null };
    const length = slot.end - slot.start;
    const footage = { duration: clips[clip].duration, moment, length };
    const landsAt = chooseLanding(song, slot, footage);
    const style = length <= LONGEST_RAMP ? 'ramp' : 'steady';
    return {
      ...base,
      transition,
      ...landMoment({ ...footage, landsAt, style }),
      lands: { at: slot.start + landsAt, source: moment },
    };
  });
  addTransitions(shots, slots, clips, variation);
  // Adding the start back can miss a beat by a rounding error, so point at the beat itself.
  for (const { lands } of shots) {
    if (lands)
      lands.at = song.beats.find((b) => Math.abs(b.time - lands.at) < 1e-6)?.time ?? lands.at;
  }
  return { shots, impact };
}

function planSlots(
  song: SongAnalysis,
  { start, end }: { start: number; end: number },
  variation: number,
): Slot[] {
  const beats = song.beats.filter((beat) => beat.time > start + 1e-3 && beat.time < end - 0.7);
  const cuts = [start];
  if (beats.length < 6) {
    for (let time = start + 2.5; time < end - 1.2; time += 2.5) cuts.push(time);
  } else {
    const period = (beats[beats.length - 1].time - beats[0].time) / (beats.length - 1);
    // Unless the part already starts on a beat, wait for the first bar line.
    const startsOnBeat = song.beats.some((beat) => Math.abs(beat.time - start) < 1e-3);
    let i = startsOnBeat
      ? -1
      : beats.findIndex((beat) => beat.beatInBar === 0 && beat.time > start + 0.7);
    if (i >= 0) cuts.push(beats[i].time);
    let quick = variation;
    for (;;) {
      const time = i < 0 ? start : beats[i].time;
      const mood = moodAt(song, time);
      let pace = PACE[mood];
      if (mood === 'drop' && ++quick % BREATHE_EVERY === 0) pace *= 2;
      let step = beatsFor(pace, period);
      const drop = beats.findIndex(
        (beat, k) => k > i && song.drops.some((d) => d.time === beat.time),
      );
      // Never leave a scrap of a shot in front of a drop.
      if (drop >= 0 && drop - i < step + 2) step = drop - i;
      i += step;
      if (i >= beats.length) break;
      cuts.push(beats[i].time);
    }
    if (cuts.length > 1 && end - cuts[cuts.length - 1] < Math.max(0.7, 1.5 * period)) cuts.pop();
  }
  return cuts.map((cut, i) => {
    const slotEnd = cuts[i + 1] ?? end;
    const energy = feelAt(song, (cut + slotEnd) / 2).energy;
    return { start: cut, end: slotEnd, mood: moodAt(song, cut), energy };
  });
}

/** 2, 4 or 8 beats, whichever comes closest. Those lengths always sound intentional. */
const beatsFor = (seconds: number, period: number): number =>
  [2, 4, 8].reduce((best, count) =>
    Math.abs(Math.log((count * period) / seconds)) < Math.abs(Math.log((best * period) / seconds))
      ? count
      : best,
  );

function moodAt(song: SongAnalysis, time: number): Mood {
  const { tension, energy } = feelAt(song, time + 1e-3);
  if (tension > 0) return tension > 0.4 ? 'build' : 'calm';
  const bars = DROP_BARS * 4 * (60 / (song.bpm || 120));
  if (song.drops.some((drop) => time >= drop.time - 1e-3 && time < drop.time + bars)) return 'drop';
  return energy > 0.7 ? 'lively' : 'calm';
}

/** Decides which clip plays when, and which of its moments. Keeps the order clips were added in. */
function castClips(
  slots: Slot[],
  clips: readonly ClipFacts[],
  pins: Readonly<Record<string, number>>,
  variation: number,
): { clip: number; moment: number | null }[] {
  const isPinned = (index: number): boolean => clips[index].id in pins;
  let cast = clips.map((_, i) => i);
  if (cast.length > slots.length) {
    // Too many clips: pinned ones first, then a different handful for each variation.
    const others = cast.filter((i) => !isPinned(i));
    const from = (variation * slots.length) % Math.max(1, others.length);
    cast = [...cast.filter(isPinned), ...others.slice(from), ...others.slice(0, from)]
      .slice(0, slots.length)
      .sort((a, b) => a - b);
  }

  // The drop belongs to a pinned moment if there is one.
  const importance = (slot: Slot): number => (slot.mood === 'drop' ? 1 : 0) + slot.energy;
  const dropSlot = slots.findIndex((slot) => slot.mood === 'drop');
  const starSlot =
    dropSlot >= 0
      ? dropSlot
      : slots.reduce((best, slot, i) => (importance(slot) > importance(slots[best]) ? i : best), 0);
  const candidates = cast.some(isPinned) ? cast.filter(isPinned) : cast;
  const star = cast.indexOf(candidates[variation % candidates.length]);
  const shift = (((star - starSlot) % cast.length) + cast.length) % cast.length;
  const clipFor = slots.map((_, i) => cast[(i + shift) % cast.length]);

  const result = clipFor.map((clip) => ({ clip, moment: null as number | null }));
  for (const clip of new Set(clipFor)) {
    const { id, isPhoto, moments, duration } = clips[clip];
    if (isPhoto) continue;
    const main = pins[id] ?? moments[0] ?? duration / 2;
    const others = moments.filter((moment) => Math.abs(moment - main) >= 0.8);
    const choices = [main, ...others];
    // Its best moment goes to its biggest slot. The rest take turns.
    result
      .map((_, i) => i)
      .filter((i) => clipFor[i] === clip)
      .sort(
        (a, b) =>
          Number(b === starSlot) - Number(a === starSlot) ||
          importance(slots[b]) - importance(slots[a]) ||
          a - b,
      )
      .forEach((slot, use) => (result[slot].moment = choices[use % choices.length]));
  }
  return result;
}

/** Picks the beat inside a shot where its moment should land, in seconds from the shot's start. */
function chooseLanding(
  song: SongAnalysis,
  { start, end }: Slot,
  footage: { duration: number; moment: number; length: number },
): number {
  const inside = song.beats.filter((beat) => beat.time >= start - 1e-6 && beat.time < end - 0.2);
  if (!inside.length) {
    // No beat to land on, so let the clip decide: as central as its footage allows.
    const share = Math.min(0.5, footage.moment / footage.duration);
    return footage.length * share;
  }
  const cost = (beat: Beat): number => {
    const landsAt = beat.time - start;
    const room = landingRoom({ ...footage, landsAt });
    const heavy = song.hits.some(
      (hit) => hit.kind === 'kick' && Math.abs(hit.time - beat.time) < 0.04,
    );
    return (
      Math.abs(landsAt / footage.length - 0.5) -
      (heavy ? 0.12 : 0) +
      Math.max(0, COMFORTABLE - room) * 20
    );
  };
  return inside.reduce((best, beat) => (cost(beat) < cost(best) ? beat : best)).time - start;
}

const OPPOSITE: Partial<Record<TransitionKind, TransitionKind>> = {
  'pan-left': 'pan-right',
  'pan-right': 'pan-left',
  'pan-up': 'pan-down',
  'pan-down': 'pan-up',
  'zoom-in': 'zoom-out',
  'zoom-out': 'zoom-in',
};

/**
 * Chooses transitions by mood. Plain cuts carry much of the edit, because a cut on the beat is
 * already exciting, and moves only feel special if they are not everywhere. Whips follow the
 * movement already in the outgoing clip, and never fight the move before them.
 */
function addTransitions(
  shots: Shot[],
  slots: Slot[],
  clips: readonly ClipFacts[],
  variation: number,
): void {
  let lastMove: TransitionKind = 'cut';
  let moves = variation;
  shots.forEach((shot, i) => {
    if (i === 0) return;
    const { mood } = slots[i];
    const entersDrop = mood === 'drop' && slots[i - 1].mood !== 'drop';
    const { drift } = clips[shots[i - 1].clip];
    let transition: Transition = { kind: 'cut', feel: 'snappy' };
    if (entersDrop) {
      transition = { kind: 'zoom-in', feel: 'punchy' };
    } else if (shots[i - 1].transition.kind === 'cut' || mood === 'calm') {
      const whip = directionOf(drift) ?? (moves % 4 === 0 ? 'pan-up' : 'pan-left');
      const options: Record<Mood, Transition[]> = {
        calm: [
          { kind: 'cross-zoom', feel: 'silky' },
          { kind: 'cut', feel: 'snappy' },
        ],
        build: [{ kind: whip, feel: 'silky' }],
        lively: [
          { kind: whip, feel: 'snappy' },
          { kind: 'zoom-in', feel: 'snappy' },
        ],
        drop: [
          { kind: whip, feel: 'snappy' },
          { kind: 'zoom-in', feel: 'snappy' },
          { kind: whip, feel: 'punchy' },
          { kind: 'zoom-out', feel: 'snappy' },
        ],
      };
      transition = options[mood][moves++ % options[mood].length];
    }
    if (OPPOSITE[lastMove] === transition.kind) transition = { kind: 'cut', feel: 'snappy' };
    if (transition.kind !== 'cut') lastMove = transition.kind;
    shot.transition = { ...transition };
  });
}

function directionOf({ x, y }: ClipFacts['drift']): TransitionKind | null {
  if (Math.max(Math.abs(x), Math.abs(y)) < REAL_DRIFT) return null;
  if (Math.abs(x) >= Math.abs(y)) return x < 0 ? 'pan-left' : 'pan-right';
  return y < 0 ? 'pan-up' : 'pan-down';
}
