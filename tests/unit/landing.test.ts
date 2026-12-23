import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../src/demo/synthTrack';
import { landMoment, landingRoom } from '../../src/engine/timeline/landing';
import { footageUsed } from '../../src/engine/timeline/speedCurve';

const FRAME = 1 / 60;

describe('pin the moment', () => {
  it('lands within a frame of the beat for any clip, moment and shot', () => {
    const random = seededRandom(5);
    for (let i = 0; i < 3000; i++) {
      const duration = 0.2 + 60 * random() ** 3;
      const moment = duration * random();
      const length = 0.3 + 6 * random();
      const landsAt = length * (0.05 + 0.9 * random());
      for (const style of ['ramp', 'steady'] as const) {
        const { sourceIn, speed } = landMoment({ duration, moment, length, landsAt, style });
        const playedAt = (t: number) => sourceIn + footageUsed(speed, t, length);
        // A moment too close to the very start needs a near-freeze to land. We never play slower
        // than a tenth of normal speed, so the auto-edit asks landingRoom first.
        if (landingRoom({ duration, moment, length, landsAt }) < 0.1) continue;
        expect(Math.abs(playedAt(landsAt) - moment)).toBeLessThan(FRAME);
        expect(playedAt(0)).toBeGreaterThanOrEqual(-1e-6);
        expect(playedAt(length)).toBeLessThanOrEqual(duration + 1e-6);
        speed.forEach((point) => expect(point.speed).toBeGreaterThanOrEqual(0.1));
      }
    }
  });

  it('rushes in, lingers on the moment, then whips out', () => {
    const { speed } = landMoment({
      duration: 20,
      moment: 10,
      length: 1,
      landsAt: 0.5,
      style: 'ramp',
    });
    const [before, at, after] = speed.map((point) => point.speed);
    expect(at).toBeLessThan(0.7);
    expect(before).toBeGreaterThan(1.3);
    expect(after).toBeGreaterThan(before);
  });
});
