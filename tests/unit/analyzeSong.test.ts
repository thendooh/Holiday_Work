import { describe, expect, it } from 'vitest';
import { renderTrack, seededRandom } from '../../src/demo/synthTrack';
import { DEMO_SONG } from '../../src/demo/demoSong';
import { ANALYSIS_SAMPLE_RATE, analyzeSong } from '../../src/engine/audio/analyzeSong';
import type { SongAnalysis } from '../../src/engine/audio/types';

const analyze = (samples: Float32Array): SongAnalysis =>
  analyzeSong({ samples, sampleRate: ANALYSIS_SAMPLE_RATE });
const demo = renderTrack(DEMO_SONG);
const demoAnalysis = analyze(demo.samples);

function expectValid(song: SongAnalysis): void {
  const unit = (value: number): void => {
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
  };
  const increasing = (times: number[]): void =>
    times.forEach((time, i) => {
      expect(time).toBeGreaterThanOrEqual(0);
      expect(time).toBeLessThanOrEqual(song.duration);
      if (i > 0) expect(time).toBeGreaterThan(times[i - 1]);
    });
  increasing(song.beats.map((b) => b.time));
  increasing(song.hits.map((h) => h.time));
  increasing(song.drops.map((d) => d.time));
  song.beats.forEach((beat, i) => {
    expect(beat.index).toBe(i);
    unit(beat.energy);
    if (i > 0) expect(beat.beatInBar).toBe((song.beats[i - 1].beatInBar + 1) % 4);
  });
  for (const hit of song.hits) unit(hit.strength);
  for (const drop of song.drops) {
    unit(drop.strength);
    expect(drop.buildUpStart).toBeLessThan(drop.time);
    expect(song.beats[drop.beatIndex].time).toBe(drop.time);
  }
  for (const h of song.highlights) {
    unit(h.score);
    expect(h.end).toBeGreaterThan(h.start);
    expect(h.end).toBeLessThanOrEqual(song.duration);
  }
  unit(song.confidence);
}

describe('song analysis', () => {
  it('returns well-formed data', () => {
    expectValid(demoAnalysis);
  });

  it('marks every beat with exactly one hit, so nothing is missing from the grid', () => {
    const marked = demoAnalysis.hits.filter((hit) => hit.onBeat).map((hit) => hit.beatIndex);
    expect(marked).toEqual(demoAnalysis.beats.map((beat) => beat.index));
  });

  it('survives a trip through JSON, so an analysis can be saved with a project', () => {
    expect(JSON.parse(JSON.stringify(demoAnalysis))).toEqual(demoAnalysis);
  });

  it('does not care how loud the file was mastered', () => {
    const quiet = analyze(demo.samples.map((v) => v * 0.03));
    expect(quiet.beats.length).toBe(demoAnalysis.beats.length);
    expect(quiet.drops.map((d) => d.beatIndex)).toEqual(demoAnalysis.drops.map((d) => d.beatIndex));
    expect(quiet.hits.map((h) => h.kind)).toEqual(demoAnalysis.hits.map((h) => h.kind));
  });

  it('moves everything along when silence is added to the front', () => {
    const shift = 2;
    const padded = new Float32Array(demo.samples.length + shift * ANALYSIS_SAMPLE_RATE);
    padded.set(demo.samples, shift * ANALYSIS_SAMPLE_RATE);
    const later = analyze(padded);
    expect(Math.abs(later.drops[0].time - demoAnalysis.drops[0].time - shift)).toBeLessThan(0.02);
  });

  it('starts the build-up where the drums drop away, not back in the groove before it', () => {
    const buildUpAt = demo.truth.downbeats[8];
    expect(Math.abs(demoAnalysis.drops[0].buildUpStart - buildUpAt)).toBeLessThan(0.05);
  });

  it('does not invent a drop in a groove that never changes', () => {
    const loop = renderTrack({
      bpm: 120,
      offset: 1,
      sections: [{ bars: 24, kick: 'x...x...x...x...', snare: '....x.......x...' }],
    });
    expect(analyze(loop.samples).drops).toEqual([]);
  });

  it.each([
    ['nothing at all', new Float32Array(0)],
    ['a single sample', new Float32Array(1)],
    ['pure silence', new Float32Array(ANALYSIS_SAMPLE_RATE * 20)],
    ['a constant offset', new Float32Array(ANALYSIS_SAMPLE_RATE * 20).fill(0.5)],
  ])('reports no beat for %s', (_, samples) => {
    const song = analyze(samples);
    expect(song).toMatchObject({ bpm: 0, beats: [], hits: [], drops: [], confidence: 0 });
    expectValid(song);
  });

  it('has low confidence in plain noise, and high confidence in a clear beat', () => {
    const random = seededRandom(5);
    const noise = Float32Array.from({ length: ANALYSIS_SAMPLE_RATE * 30 }, () => random() - 0.5);
    const song = analyze(noise);
    expectValid(song);
    expect(song.confidence).toBeLessThan(0.35);
    expect(song.drops).toEqual([]);
    expect(demoAnalysis.confidence).toBeGreaterThan(0.6);
  });

  it('copes with corrupt samples', () => {
    const samples = demo.samples.slice();
    samples[1000] = NaN;
    samples[50_000] = Infinity;
    const song = analyze(samples);
    expectValid(song);
    expect(Math.abs(song.bpm - 128)).toBeLessThan(0.2);
  });

  it('refuses audio at the wrong sample rate instead of getting the timing wrong', () => {
    expect(() => analyzeSong({ samples: new Float32Array(10), sampleRate: 44100 })).toThrow(
      /22050/,
    );
  });
});
