import { sourceInFor, type SpeedCurve } from './speedCurve';

interface Landing {
  /** Seconds of footage in the clip, and the instant in it that matters. */
  duration: number;
  moment: number;
  /** Seconds the shot lasts, and when in the shot the moment must play. */
  length: number;
  landsAt: number;
}

/** Slower than this looks frozen, and some browsers refuse to play it. */
export const SLOWEST = 0.1;
const STYLES = {
  // Rushes in, slows a little on the moment so the eye can catch it, then whips into the next clip.
  ramp: { before: 1.7, at: 0.55, after: 2 },
  steady: { before: 1, at: 1, after: 1 },
};

/**
 * The fastest steady speed the footage around the moment allows. Below 1, the clip is too short on
 * one side of the moment and must play in slow motion to fill the shot.
 */
export function landingRoom({ duration, moment, length, landsAt }: Landing): number {
  const before = landsAt > 0 ? moment / landsAt : Infinity;
  const after = length > landsAt ? (duration - moment) / (length - landsAt) : Infinity;
  return Math.min(before, after);
}

/**
 * Chooses where to start a clip, and how its speed changes, so that its moment plays exactly at
 * `landsAt` without running out of footage at either end.
 */
export function landMoment({ style, ...landing }: Landing & { style: keyof typeof STYLES }): {
  sourceIn: number;
  speed: SpeedCurve;
} {
  const { duration, moment, length, landsAt } = landing;
  const want = STYLES[style];
  const at = Math.max(SLOWEST, Math.min(want.at, landingRoom(landing)));
  // Speeds blend smoothly, so each side uses the average of its two speeds.
  const fit = (wanted: number, footage: number, time: number): number =>
    time > 0 ? Math.max(at, Math.min(wanted, (2 * footage) / time - at)) : at;
  const speed = [
    { at: 0, speed: fit(want.before, moment, landsAt) },
    { at: landsAt / length, speed: at },
    { at: 1, speed: fit(want.after, duration - moment, length - landsAt) },
  ].filter((point, i, all) => i === 0 || point.at > all[i - 1].at);
  if (landsAt <= 0) speed[0].speed = at;
  return { sourceIn: Math.max(0, sourceInFor(speed, moment, landsAt, length)), speed };
}
