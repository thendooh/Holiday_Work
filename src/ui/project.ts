import type { SongAnalysis } from '../engine/audio/types';
import type { Production } from '../engine/render/editPainter';
import type { ClipSource } from '../engine/render/clipSource';
import { autoEdit } from '../engine/timeline/autoEdit';
import type { MotionFeel } from '../engine/timeline/motionFeel';
import type { Shape } from '../engine/timeline/shapes';
import type { TransitionKind } from '../engine/timeline/transitions';

/** Everything a person can decide, as plain data, so that undo simply swaps one for another. */
export interface Project {
  /** Empty means "use the samples". */
  clipIds: readonly string[];
  pins: Readonly<Record<string, number>>;
  range: { start: number; end: number };
  variation: number;
  look: Look;
}
export interface Look {
  shape: Shape;
  transition: TransitionKind | '';
  feel: MotionFeel | '';
  impact: boolean;
  rgb: boolean;
  keepTasteful: boolean;
}

export const NEW_PROJECT: Project = {
  clipIds: [],
  pins: {},
  range: { start: 0, end: 1 },
  variation: 0,
  look: {
    shape: 'tall',
    transition: '',
    feel: '',
    impact: true,
    rgb: false,
    keepTasteful: true,
  },
};

/** The part of a song to start with: the best one found, or simply the beginning. */
export const firstPart = ({ highlights, duration }: SongAnalysis): Project['range'] => {
  const { start, end } = highlights[0] ?? { start: 0, end: Math.min(duration, 30) };
  return { start, end };
};

/** Turns the decisions into an edit. */
export function produce(
  { pins, range, variation, look }: Project,
  song: SongAnalysis,
  clips: readonly ClipSource[],
): Production {
  const amount = look.impact ? 1 : 0;
  const edit = autoEdit(song, clips, range, {
    variation,
    pins,
    impact: {
      shake: amount,
      pump: amount,
      flash: amount,
      rgb: look.rgb ? 1 : 0,
      keepTasteful: look.keepTasteful,
    },
  });
  for (const { transition } of edit.shots) {
    if (look.transition) transition.kind = look.transition;
    if (look.feel) transition.feel = look.feel;
  }
  return { song, edit, clips };
}
