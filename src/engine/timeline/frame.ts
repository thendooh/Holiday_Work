import type { SongAnalysis } from '../audio/types';
import { AT_REST, combine, type Camera } from './camera';
import { impactAt, type ImpactSettings } from './impact';
import { footageUsed, type SpeedCurve } from './speedCurve';
import { transitionCamera, transitionSpan, type Transition } from './transitions';

/** One clip on screen between two cuts. Times are seconds in the song. */
export interface Shot {
  /** Which clip, by position in the project's list. */
  clip: number;
  start: number;
  end: number;
  /** Footage time at `start`. */
  sourceIn: number;
  speed: SpeedCurve;
  /** How this shot arrives. */
  transition: Transition;
  isPhoto: boolean;
  /** The instant of footage this shot is built around, and when in the song it plays. */
  lands: { at: number; source: number } | null;
}

export interface Edit {
  /** In time order, each starting where the last ends. */
  shots: Shot[];
  impact: ImpactSettings;
}

export interface Layer {
  clip: number;
  /** Position of its shot in the edit. */
  shot: number;
  sourceTime: number;
  /** The camera as the shutter opens and closes. The picture smears between the two. */
  from: Camera;
  to: Camera;
  opacity: number;
}

/** Everything needed to paint one frame. */
export interface Frame {
  /** Bottom to top. */
  layers: Layer[];
  flash: number;
  rgb: number;
}

/** Longer than a real camera's, because generous blur is what makes a whip feel fast. */
const SHUTTER = 1 / 36;
/** Share of a cross-zoom, either side of the cut, spent dissolving. */
const DISSOLVE = 0.4;

/** Which instant of its footage a shot shows. Transitions may look a little past either end. */
export const sourceTimeAt = (shot: Shot, time: number): number =>
  Math.max(0, shot.sourceIn + footageUsed(shot.speed, time - shot.start, shot.end - shot.start));

/** Works out one frame of the edit. Pure: the same time always gives the same frame. */
export function describeFrame({ shots, impact }: Edit, song: SongAnalysis, time: number): Frame {
  if (!shots.length) return { layers: [], flash: 0, rgb: 0 };
  let current = 0;
  while (current + 1 < shots.length && shots[current + 1].start <= time) current++;

  const effects = impactAt(song, time, impact);
  const layerOf = (index: number, opacity: number): Layer => {
    const shot = shots[index];
    const sourceTime = shot.isPhoto ? 0 : sourceTimeAt(shot, time);
    // Keep the shutter on this shot's own side of the cut, so blur is as strong right at the cut.
    const isArriving = time < (shot.start + shot.end) / 2;
    const opens = isArriving ? time : time - SHUTTER;
    const aim = (at: number): Camera => combine(cameraOf(shots, index, at), effects.camera);
    return {
      clip: shot.clip,
      shot: index,
      sourceTime,
      from: aim(opens),
      to: aim(opens + SHUTTER),
      opacity,
    };
  };

  const layers = [layerOf(current, 1)];
  const upcoming = dissolveAt(shots, current + 1, time);
  if (upcoming > 0) layers.push(layerOf(current + 1, upcoming));
  const arriving = dissolveAt(shots, current, time);
  if (arriving < 1) {
    layers[0].opacity = arriving;
    layers.unshift(layerOf(current - 1, 1));
  }
  return { layers, flash: effects.flash, rgb: effects.rgb };
}

function spanInto(shots: Shot[], index: number): ReturnType<typeof transitionSpan> {
  const previous = shots[index - 1];
  const shot = shots[index];
  return transitionSpan(shot.transition, previous.end - previous.start, shot.end - shot.start);
}

/** How visible a shot is as it arrives: 0 before, 1 after, in between during a dissolve. */
function dissolveAt(shots: Shot[], index: number, time: number): number {
  const shot = shots[index];
  if (!shot) return 0;
  if (index === 0) return 1;
  if (shot.transition.kind !== 'cross-zoom') return time >= shot.start ? 1 : 0;
  const half = DISSOLVE * spanInto(shots, index).out;
  const progress = Math.min(1, Math.max(0, (time - shot.start + half) / (2 * half)));
  return progress * progress * (3 - 2 * progress);
}

function cameraOf(shots: Shot[], index: number, time: number): Camera {
  const shot = shots[index];
  const next = shots[index + 1];
  const moves = [shot.isPhoto ? photoDrift(shot, index, time) : AT_REST];
  if (index > 0) {
    const span = spanInto(shots, index);
    if (time - shot.start < span.in) {
      moves.push(transitionCamera(shot.transition, span, 'in', time - shot.start));
    }
  }
  if (next) {
    const span = spanInto(shots, index + 1);
    if (next.start - time < span.out) {
      moves.push(transitionCamera(next.transition, span, 'out', time - next.start));
    }
  }
  return combine(...moves);
}

/** A slow push in with a slight sideways slide, so stills feel filmed. */
function photoDrift(shot: Shot, index: number, time: number): Camera {
  const elapsed = Math.max(0, time - shot.start);
  const progress = elapsed / (elapsed + 4); // Fast enough to notice, and never runs away.
  const side = index % 2 ? 1 : -1;
  return { x: side * 0.06 * (progress - 0.2), y: 0, zoom: 1.03 + 0.2 * progress, angle: 0 };
}
