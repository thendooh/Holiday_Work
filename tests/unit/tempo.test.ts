import { describe, expect, it } from 'vitest';
import { trackBeats } from '../../src/engine/audio/tempo';

const FRAME_RATE = 100;

/** A bare pulse train: one spike per beat, with nothing else to distract the tracker. */
function pulses(duration: number, times: number[]): Float32Array {
  const envelope = new Float32Array(duration * FRAME_RATE);
  for (const time of times) envelope[Math.round(time * FRAME_RATE)] = 1;
  return envelope;
}
const every = (period: number, from: number, to: number): number[] =>
  Array.from({ length: Math.floor((to - from) / period) }, (_, i) => from + i * period);

describe('beat tracking', () => {
  it.each([75, 90, 100, 120, 128, 150])('finds a steady %i bpm', (bpm) => {
    const grid = trackBeats(pulses(40, every(60 / bpm, 0.3, 39.5)), FRAME_RATE)!;
    expect(Math.abs(grid.bpm - bpm)).toBeLessThan(0.1);
    expect(grid.steady).toBe(true);
  });

  it('keeps counting evenly through a silent break', () => {
    const times = every(0.5, 0.2, 60).filter((t) => t < 20 || t > 30);
    const { beats } = trackBeats(pulses(60, times), FRAME_RATE)!;
    for (let i = 1; i < beats.length; i++) expect(beats[i] - beats[i - 1]).toBeCloseTo(0.5, 2);
  });

  it('covers the song from the first beat to the last', () => {
    const { beats } = trackBeats(pulses(30, every(0.5, 5, 25)), FRAME_RATE)!;
    expect(beats[0]).toBeLessThan(0.5);
    expect(beats.at(-1)).toBeGreaterThan(29.4);
  });

  it('follows a tempo that speeds up, and says it is not steady', () => {
    const times: number[] = [];
    for (let t = 0.2, i = 0; t < 59; t += 0.55 - 0.0008 * i, i++) times.push(t);
    const { beats, steady } = trackBeats(pulses(60, times), FRAME_RATE)!;
    expect(steady).toBe(false);
    const followed = times.filter((t) => beats.some((b) => Math.abs(b - t) < 0.03));
    expect(followed.length / times.length).toBeGreaterThan(0.9);
  });

  it('finds no beat in silence or in a clip too short to have one', () => {
    expect(trackBeats(new Float32Array(3000), FRAME_RATE)).toBeNull();
    expect(trackBeats(pulses(1, [0.1, 0.6]), FRAME_RATE)).toBeNull();
  });

  it('trusts the drums over louder sounds between beats', () => {
    const beats = every(0.5, 0.2, 39);
    const envelope = pulses(
      40,
      beats.map((t) => t + 0.25),
    );
    beats.forEach((t) => (envelope[Math.round(t * FRAME_RATE)] = 0.6));
    const drums = new Float32Array(envelope.length);
    beats.forEach((t) =>
      drums.fill(1, Math.round(t * FRAME_RATE) - 2, Math.round(t * FRAME_RATE) + 3),
    );
    const grid = trackBeats(envelope, FRAME_RATE, drums)!;
    expect(Math.abs((grid.beats[10] - 0.2) % 0.5)).toBeLessThan(0.02);
  });
});
