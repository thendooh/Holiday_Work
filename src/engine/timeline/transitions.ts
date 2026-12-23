import { AT_REST, type Camera } from './camera';
import { FEELS, rush, settle, type MotionFeel } from './motionFeel';

export const TRANSITION_KINDS = [
  'cut',
  'zoom-in',
  'zoom-out',
  'pan-left',
  'pan-right',
  'pan-up',
  'pan-down',
  'spin',
  'cross-zoom',
] as const;
export type TransitionKind = (typeof TRANSITION_KINDS)[number];

/** What each is called in the app. */
export const TRANSITION_LABELS: Record<TransitionKind, string> = {
  cut: 'Hard cut',
  'zoom-in': 'Zoom in',
  'zoom-out': 'Zoom out',
  'pan-left': 'Whip left',
  'pan-right': 'Whip right',
  'pan-up': 'Whip up',
  'pan-down': 'Whip down',
  spin: 'Spin',
  'cross-zoom': 'Soft zoom blend',
};

export interface Transition {
  kind: TransitionKind;
  feel: MotionFeel;
}

/** How long a transition takes on each side of its cut, in seconds. */
export interface TransitionSpan {
  out: number;
  in: number;
}

/** How far each move has travelled by the time it reaches the cut. */
const TRAVEL: Record<TransitionKind, { x?: number; y?: number; angle?: number; logZoom?: number }> =
  {
    cut: {},
    'zoom-in': { logZoom: Math.log(2.8) },
    'zoom-out': { logZoom: -Math.log(2.4) },
    // Named for the way the picture flies, so the camera goes the other way.
    'pan-left': { x: 1 },
    'pan-right': { x: -1 },
    'pan-up': { y: 1 },
    'pan-down': { y: -1 },
    spin: { angle: 1.9, logZoom: 0.15 },
    'cross-zoom': { logZoom: Math.log(1.7) },
  };
/** A shot always keeps some time to itself between its two transitions. */
const LARGEST_SHARE = 0.45;

/** Fits a transition into the shots around it, shortening both sides alike to keep the flow. */
export function transitionSpan(
  { kind, feel }: Transition,
  previousLength: number,
  nextLength: number,
): TransitionSpan {
  if (kind === 'cut') return { out: 0, in: 0 };
  const shape = FEELS[feel];
  const scale = Math.min(
    1,
    (LARGEST_SHARE * previousLength) / shape.out,
    (LARGEST_SHARE * nextLength) / shape.in,
  );
  return { out: shape.out * scale, in: shape.in * scale };
}

/**
 * The camera move at `time` seconds from the cut (negative is before it). The outgoing shot rushes
 * away, and the incoming shot arrives already moving the same way at the same speed.
 */
export function transitionCamera(
  { kind, feel }: Transition,
  span: TransitionSpan,
  side: 'out' | 'in',
  time: number,
): Camera {
  if (kind === 'cut') return AT_REST;
  const amount =
    side === 'out' ? rush(feel, 1 + time / span.out) : settle(feel, time / span.in) - 1;
  const { x = 0, y = 0, angle = 0, logZoom = 0 } = TRAVEL[kind];
  return {
    // Adding 0 turns -0 into 0.
    x: x * amount + 0,
    y: y * amount + 0,
    angle: angle * amount + 0,
    zoom: Math.exp(logZoom * amount),
  };
}
