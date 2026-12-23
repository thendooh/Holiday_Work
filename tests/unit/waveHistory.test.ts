import { describe, expect, it } from 'vitest';
import { POINTS, ROWS, WaveHistory } from '../../visualizer/src/waveHistory';

const tone = (loudness: number, phase = 0) =>
  Float32Array.from({ length: 2048 }, (_, i) => loudness * Math.sin(i / 60 + phase));
const settled = (sound: (step: number) => Float32Array, rate = 60) => {
  const wave = new WaveHistory();
  for (let step = 0; step < rate; step++) wave.push(sound(step), 1 / rate);
  return wave;
};
const newest = ({ data, head }: WaveHistory) => data.slice(head * POINTS, (head + 1) * POINTS);
const gap = (a: Float32Array, b: Float32Array) =>
  Math.max(...a.map((value, i) => Math.abs(value - b[i])));

describe('Afterglow ribbons', () => {
  it('hold still for a steady note, wherever in its swing it is caught', () => {
    const still = newest(settled(() => tone(0.5)));
    const shifting = newest(settled((step) => tone(0.5, step * 1.7)));
    expect(gap(still, shifting)).toBeLessThan(0.15);
  });

  it('are as tall for quiet songs as for loud ones', () => {
    expect(gap(newest(settled(() => tone(0.08))), newest(settled(() => tone(0.9))))).toBeLessThan(
      0.05,
    );
    expect(Math.max(...newest(settled(() => tone(0))))).toBe(0);
  });

  it('flow at the same speed on fast and slow screens', () => {
    const rows = [30, 60, 144].map((rate) => {
      const wave = settled(() => tone(0.5), rate);
      return wave.head + wave.fraction;
    });
    for (const row of rows) expect(row).toBeCloseTo(60 % ROWS, 5);
  });
});
