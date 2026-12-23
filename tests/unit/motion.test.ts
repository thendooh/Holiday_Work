import { describe, expect, it } from 'vitest';
import { FEELS, rush, settle, type MotionFeel } from '../../src/engine/timeline/motionFeel';
import {
  TRANSITION_KINDS,
  transitionCamera,
  transitionSpan,
  type TransitionKind,
} from '../../src/engine/timeline/transitions';

const feels = Object.keys(FEELS) as MotionFeel[];
const moving = TRANSITION_KINDS.filter((kind) => kind !== 'cut');

describe('motion feels', () => {
  it.each(feels)('%s starts still, arrives exactly, and ends at rest', (feel) => {
    expect(rush(feel, 0)).toBe(0);
    expect(rush(feel, 1)).toBeCloseTo(1);
    expect(settle(feel, 0)).toBeCloseTo(0);
    expect(settle(feel, 1)).toBeCloseTo(1, 3);
    expect(Math.abs(settle(feel, 1) - settle(feel, 0.98))).toBeLessThan(0.005);
  });

  it('only Punchy bounce overshoots, and only a little', () => {
    const peak = (feel: MotionFeel) =>
      Math.max(...Array.from({ length: 200 }, (_, i) => settle(feel, i / 199)));
    expect(peak('snappy')).toBeLessThanOrEqual(1.0001);
    expect(peak('silky')).toBeLessThanOrEqual(1.0001);
    expect(peak('punchy')).toBeGreaterThan(1.02);
    // Any more reads as a cartoon spring.
    expect(peak('punchy')).toBeLessThan(1.06);
  });
});

describe.each(moving)('transition %s', (kind: TransitionKind) => {
  it.each(feels)('%s carries its speed straight through the cut', (feel) => {
    const span = transitionSpan({ kind, feel }, 10, 10);
    const at = (t: number, side: 'out' | 'in') => transitionCamera({ kind, feel }, span, side, t);
    const h = 1e-4;
    const speed = (side: 'out' | 'in', t: number) => {
      const a = at(t - h, side);
      const b = at(t + h, side);
      return [b.x - a.x, b.y - a.y, b.angle - a.angle, Math.log(b.zoom / a.zoom)].map(
        (v) => v / (2 * h),
      );
    };
    const before = speed('out', 0);
    const after = speed('in', 0);
    const fastest = Math.max(...before.map(Math.abs));
    expect(fastest).toBeGreaterThan(1);
    before.forEach((v, i) => expect(Math.abs(v - after[i])).toBeLessThan(0.05 * fastest));
  });

  it('leaves the picture alone outside its span', () => {
    const transition = { kind, feel: 'snappy' } as const;
    const span = transitionSpan(transition, 10, 10);
    const rest = { x: 0, y: 0, zoom: 1, angle: 0 };
    expect(transitionCamera(transition, span, 'out', -span.out)).toEqual(rest);
    const end = transitionCamera(transition, span, 'in', span.in);
    for (const [key, value] of Object.entries(rest)) {
      expect(end[key as keyof typeof end]).toBeCloseTo(value, 3);
    }
  });

  it('shrinks to fit very short shots', () => {
    const span = transitionSpan({ kind, feel: 'silky' }, 0.2, 0.3);
    expect(span.out).toBeLessThanOrEqual(0.1);
    expect(span.in).toBeLessThanOrEqual(0.15);
  });
});
