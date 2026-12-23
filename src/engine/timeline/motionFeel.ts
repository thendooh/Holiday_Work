export type MotionFeel = 'snappy' | 'silky' | 'punchy';

interface FeelShape {
  label: string;
  hint: string;
  /** Seconds spent speeding up before the cut, and settling after it. */
  out: number;
  in: number;
  /** Higher waits longer and then goes harder. */
  power: number;
  /** How hard the arrival brakes, and how many radians it bounces through on the way. */
  brake: number;
  bounce: number;
}

/**
 * A move must cross the cut at one speed, or the eye sees a hitch. The speed going in is
 * `power / out` and the speed coming out is `brake / in`, so each row keeps those two equal.
 */
export const FEELS: Record<MotionFeel, FeelShape> = {
  snappy: {
    label: 'Snappy',
    hint: 'Quick and clean.',
    out: 0.18,
    in: 0.24,
    power: 3,
    brake: 4,
    bounce: 0,
  },
  silky: {
    label: 'Silky flow',
    hint: 'Slower and smoother, good for calm moments.',
    out: 0.35,
    in: 0.49,
    power: 2.5,
    brake: 3.5,
    bounce: 0,
  },
  punchy: {
    label: 'Punchy bounce',
    hint: 'Lands hard with a tiny bounce.',
    out: 0.16,
    in: 0.4,
    power: 4,
    brake: 10,
    bounce: 14,
  },
};

/** Speeding up towards the cut: 0 at the start, 1 at the cut. */
export const rush = (feel: MotionFeel, progress: number): number =>
  Math.max(0, progress) ** FEELS[feel].power;

/** Coming to rest after the cut: 0 at the cut, 1 when settled. */
export function settle(feel: MotionFeel, progress: number): number {
  const { brake, bounce } = FEELS[feel];
  if (bounce) return 1 - Math.exp(-brake * progress) * Math.cos(bounce * progress);
  return 1 - Math.max(0, 1 - progress) ** brake;
}
