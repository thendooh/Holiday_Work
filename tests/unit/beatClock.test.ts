import { describe, expect, it } from 'vitest';
import { feelAt } from '../../src/engine/timeline/beatClock';
import type { Beat, SongAnalysis } from '../../src/engine/audio/types';

/** 120 bpm. Beat 4 (2.0 s) is a kick and the drop, beat 5 (2.5 s) a snare. */
const song: SongAnalysis = {
  duration: 5,
  bpm: 120,
  steadyTempo: true,
  confidence: 1,
  beats: Array.from({ length: 10 }, (_, index) => ({
    index,
    time: index / 2,
    beatInBar: (index % 4) as Beat['beatInBar'],
    energy: index < 4 ? 0.2 : 1,
  })),
  hits: [
    { time: 2, kind: 'kick', strength: 1, beatIndex: 4, onBeat: true },
    { time: 2.5, kind: 'snare', strength: 0.8, beatIndex: 5, onBeat: true },
  ],
  drops: [{ time: 2, beatIndex: 4, strength: 0.9, buildUpStart: 1 }],
  highlights: [],
};

describe('feelAt', () => {
  it('knows how far through the beat we are', () => {
    expect(feelAt(song, 1).beatPhase).toBeCloseTo(0);
    expect(feelAt(song, 1.25).beatPhase).toBeCloseTo(0.5);
    expect(feelAt(song, 1.25).beatIndex).toBe(2);
  });

  it('hits a kick at full force on its exact moment, then lets go', () => {
    expect(feelAt(song, 1.999).kick).toBe(0);
    expect(feelAt(song, 2).kick).toBe(1);
    expect(feelAt(song, 2.1).kick).toBeGreaterThan(feelAt(song, 2.2).kick);
    expect(feelAt(song, 3.5).kick).toBeLessThan(0.02);
  });

  it('keeps kicks and snares apart', () => {
    expect(feelAt(song, 2.5).snare).toBeCloseTo(0.8);
    expect(feelAt(song, 2).snare).toBe(0);
  });

  it('winds up tension through the build-up and releases it at the drop', () => {
    expect(feelAt(song, 0.9).tension).toBe(0);
    expect(feelAt(song, 1.5).tension).toBeCloseTo(0.5);
    expect(feelAt(song, 1.99).tension).toBeGreaterThan(0.95);
    expect(feelAt(song, 2).tension).toBe(0);
    expect(feelAt(song, 2).drop).toBeCloseTo(0.9);
  });

  it('gives the same answer in any order, so seeking and exporting match playback', () => {
    const late = feelAt(song, 2.3);
    feelAt(song, 0.1);
    expect(feelAt(song, 2.3)).toEqual(late);
  });

  it('stays calm outside the song and for songs without a beat', () => {
    const still = { beatPhase: 0, kick: 0, snare: 0, drop: 0, tension: 0 };
    expect(feelAt(song, -1)).toMatchObject(still);
    expect(feelAt({ ...song, beats: [], hits: [], drops: [] }, 2)).toMatchObject(still);
  });
});
