/** Playback speeds along a shot: `at` runs from 0 (its start) to 1 (its end). */
export type SpeedCurve = readonly { at: number; speed: number }[];

export const STEADY: SpeedCurve = [
  { at: 0, speed: 1 },
  { at: 1, speed: 1 },
];

/** Rushes in, lingers on the moment, and rushes out into the next shot. */
export const RAMP_TO_MOMENT: SpeedCurve = [
  { at: 0, speed: 1.9 },
  { at: 0.4, speed: 0.45 },
  { at: 0.65, speed: 0.55 },
  { at: 1, speed: 2 },
];

/**
 * Seconds of footage played after `time` seconds of a shot lasting `length`. Speeds blend smoothly
 * between points, and hold steady beyond both ends, where transitions borrow a little extra.
 */
export function footageUsed(curve: SpeedCurve, time: number, length: number): number {
  const position = time / length;
  if (position <= curve[0].at) return time * curve[0].speed;
  let used = 0;
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1];
    const b = curve[i];
    const width = b.at - a.at;
    const u = Math.min(1, (position - a.at) / width);
    // The exact area under a smoothstep from a.speed to b.speed.
    used += width * (a.speed * u + (b.speed - a.speed) * (u ** 3 - u ** 4 / 2));
    if (u < 1) return used * length;
  }
  const last = curve[curve.length - 1];
  return (used + (position - last.at) * last.speed) * length;
}

/** Where in the footage a shot must start for `moment` to play `at` seconds into it. */
export const sourceInFor = (
  curve: SpeedCurve,
  moment: number,
  at: number,
  length: number,
): number => moment - footageUsed(curve, at, length);
