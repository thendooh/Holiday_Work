import { describe, expect, it } from 'vitest';
import {
  footageUsed,
  RAMP_TO_MOMENT,
  sourceInFor,
  STEADY,
} from '../../src/engine/timeline/speedCurve';

describe('speed curves', () => {
  it('steady speed plays footage in real time', () => {
    expect(footageUsed(STEADY, 1.5, 3)).toBeCloseTo(1.5);
  });

  it('never runs backwards or jumps', () => {
    let previous = footageUsed(RAMP_TO_MOMENT, -0.5, 2);
    for (let t = -0.49; t < 2.5; t += 0.01) {
      const used = footageUsed(RAMP_TO_MOMENT, t, 2);
      expect(used).toBeGreaterThan(previous);
      expect(used - previous).toBeLessThan(0.03);
      previous = used;
    }
  });

  it('is slowest at the moment and faster on both sides', () => {
    const speed = (t: number) =>
      (footageUsed(RAMP_TO_MOMENT, t + 1e-3, 2) - footageUsed(RAMP_TO_MOMENT, t - 1e-3, 2)) / 2e-3;
    const slow = speed(2 * RAMP_TO_MOMENT[1].at);
    expect(slow).toBeLessThan(0.6);
    expect(speed(0.02)).toBeGreaterThan(1.3);
    expect(speed(1.98)).toBeGreaterThan(1.3);
  });

  it('puts a chosen moment of footage exactly where asked', () => {
    const from = sourceInFor(RAMP_TO_MOMENT, 4.2, 0.7, 2);
    expect(from + footageUsed(RAMP_TO_MOMENT, 0.7, 2)).toBeCloseTo(4.2, 9);
  });
});
