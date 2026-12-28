import { describe, expect, it } from 'vitest';
import { DEMO_SONG } from '../../src/demo/demoSong';
import { produceDemo } from '../../src/demo/demoTrack';
import { renderTrack } from '../../src/demo/synthTrack';
import { analyzeSong } from '../../src/engine/audio/analyzeSong';

const { left, right, sampleRate } = produceDemo(DEMO_SONG);
const { truth } = renderTrack(DEMO_SONG);
const mono = left.map((value, i) => (value + right[i]) / 2);
const half = Float32Array.from(
  { length: mono.length >> 1 },
  (_, i) => (mono[2 * i] + mono[2 * i + 1]) / 2,
);
const rms = (part: Float32Array): number =>
  Math.sqrt(part.reduce((sum, value) => sum + value * value, 0) / part.length);
const between = (from: number, to: number): Float32Array =>
  mono.slice(from * sampleRate, to * sampleRate);

describe('the demo track', () => {
  it('is heard as 128 beats a minute with one drop, exactly where it was written', () => {
    const song = analyzeSong({ samples: half, sampleRate: sampleRate / 2 });
    expect(song.bpm).toBeCloseTo(128, 0);
    expect(song.drops).toHaveLength(1);
    expect(Math.abs(song.drops[0].time - truth.drops[0])).toBeLessThan(1 / 60);
  });

  it('has kicks that are heard as kicks, and nothing else is', () => {
    const song = analyzeSong({ samples: half, sampleRate: sampleRate / 2 });
    const [drop] = truth.drops;
    const inDrop = (at: number): boolean => at > drop - 0.05 && at < drop + 14.9;
    const kicks = truth.kicks.filter(inDrop);
    const heard = song.hits.filter((h) => h.kind === 'kick' && inDrop(h.time)).map((h) => h.time);
    const near = (at: number, others: number[]): boolean =>
      others.some((other) => Math.abs(other - at) < 0.04);
    // A kick and a clap at the same instant are one hit, and calling it a clap is fair.
    const alone = kicks.filter((at) => !near(at, truth.snares));
    expect(alone.filter((at) => near(at, heard)).length / alone.length).toBeGreaterThan(0.95);
    expect(heard.filter((at) => !near(at, kicks))).toEqual([]);
  });

  it('is described as calm where it is calm', () => {
    const song = analyzeSong({ samples: half, sampleRate: sampleRate / 2 });
    const opening = song.highlights.find(({ start }) => start < 1);
    expect(opening?.score ?? 0).toBeLessThan(0.3);
  });

  it('is a clean master: never clips, never sits off centre, ends in silence', () => {
    for (const side of [left, right]) {
      expect(side.every((value) => Math.abs(value) < 1)).toBe(true);
      expect(Math.abs(side.reduce((sum, value) => sum + value, 0) / side.length)).toBeLessThan(
        0.002,
      );
      expect(Math.abs(side.at(-1)!)).toBeLessThan(0.001);
    }
  });

  it('holds its breath before the drop, then opens up', () => {
    const [drop] = truth.drops;
    const breath = rms(between(drop - 0.2, drop - 0.02));
    expect(rms(between(drop, drop + 4))).toBeGreaterThan(3 * breath);
    expect(rms(between(drop, drop + 4))).toBeGreaterThan(1.8 * rms(between(1, 5)));
  });

  it('is properly stereo, but keeps its weight in the middle', () => {
    const side = left.map((value, i) => (value - right[i]) / 2);
    expect(rms(side)).toBeGreaterThan(0.08 * rms(mono));
    expect(rms(side)).toBeLessThan(0.6 * rms(mono));
  });
});
