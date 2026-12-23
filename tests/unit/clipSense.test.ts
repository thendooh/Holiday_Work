import { describe, expect, it } from 'vitest';
import { estimateDrift, findMoments } from '../../src/engine/timeline/clipSense';

const SIZE = 32;
const picture = (shiftX: number, shiftY: number) =>
  Float32Array.from({ length: SIZE * SIZE }, (_, i) => {
    const x = (i % SIZE) - shiftX;
    const y = Math.floor(i / SIZE) - shiftY;
    return 0.5 + 0.3 * Math.sin(x * 0.7) * Math.cos(y * 0.45) + 0.2 * Math.sin(x * 0.23 + y * 0.31);
  });

describe('clip sense', () => {
  it('finds the liveliest instants, best first and well apart', () => {
    const times = Array.from({ length: 21 }, (_, i) => i / 2);
    const motion = times.map(
      (t) => 0.05 + Math.exp(-((t - 7) ** 2)) + 0.6 * Math.exp(-((t - 2) ** 2)),
    );
    const moments = findMoments(times, motion, 10);
    expect(moments[0]).toBeCloseTo(7, 0);
    expect(moments[1]).toBeCloseTo(2, 0);
    moments.forEach((a, i) =>
      moments.slice(i + 1).forEach((b) => expect(Math.abs(a - b)).toBeGreaterThanOrEqual(0.8)),
    );
  });

  it('falls back to the middle of a clip where nothing moves', () => {
    expect(findMoments([0, 1, 2, 3, 4], [0, 0, 0, 0, 0], 4)[0]).toBeCloseTo(2);
  });

  it('sees which way the picture moves', () => {
    const { x, y } = estimateDrift(picture(0, 0), picture(-3, 1), SIZE);
    expect(x).toBeCloseTo(-3 / SIZE);
    expect(y).toBeCloseTo(1 / SIZE);
    expect(estimateDrift(picture(0, 0), picture(0, 0), SIZE)).toEqual({ x: 0, y: 0 });
  });
});
