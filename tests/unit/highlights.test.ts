import { describe, expect, it } from 'vitest';
import { findHighlights } from '../../src/engine/audio/highlights';
import type { Beat, Drop } from '../../src/engine/audio/types';

/** 120 bpm: a beat every half second, a bar every two seconds. */
const beatsFor = (duration: number, energy: (time: number) => number = () => 0.5): Beat[] =>
  Array.from({ length: duration * 2 }, (_, index) => ({
    index,
    time: index / 2,
    beatInBar: (index % 4) as Beat['beatInBar'],
    energy: energy(index / 2),
  }));
const dropAt = (time: number, buildUpStart: number, strength = 0.8): Drop => ({
  time,
  beatIndex: time * 2,
  strength,
  buildUpStart,
});

describe('highlight finder', () => {
  it('leads with the build-up and drop, leaving room for both', () => {
    const [best] = findHighlights(beatsFor(120), [dropAt(60, 52)], 120);
    expect(best.kind).toBe('build-and-drop');
    expect(best.dropTime).toBe(60);
    expect(60 - best.start).toBeGreaterThanOrEqual(4);
    expect(best.end - 60).toBeGreaterThanOrEqual(8);
  });

  it('suggests three separate windows of 15 to 30 seconds that start on a bar', () => {
    const windows = findHighlights(beatsFor(180), [dropAt(60, 52), dropAt(130, 120)], 180);
    expect(windows).toHaveLength(3);
    for (const w of windows) {
      expect(w.end - w.start).toBeGreaterThanOrEqual(15);
      expect(w.end - w.start).toBeLessThanOrEqual(30);
      expect(w.start % 2).toBeCloseTo(0, 6);
    }
    const ordered = [...windows].sort((a, b) => a.start - b.start);
    for (let i = 1; i < 3; i++) expect(ordered[i].start).toBeGreaterThanOrEqual(ordered[i - 1].end);
  });

  it('still offers three choices for a short song, overlapping them only as needed', () => {
    const windows = findHighlights(beatsFor(40), [], 40);
    expect(windows).toHaveLength(3);
    for (const [i, a] of windows.entries()) {
      for (const b of windows.slice(i + 1)) {
        const shared = Math.min(a.end, b.end) - Math.max(a.start, b.start);
        expect(shared).toBeLessThanOrEqual(Math.min(a.end - a.start, b.end - b.start) / 2);
      }
    }
  });

  it('ranks the more dramatic drop first', () => {
    const drops = [dropAt(40, 32, 0.4), dropAt(100, 92, 0.95)];
    expect(findHighlights(beatsFor(150), drops, 150)[0].dropTime).toBe(100);
  });

  it('falls back to the liveliest part when there is no drop', () => {
    const beats = beatsFor(120, (t) => (t >= 70 && t < 95 ? 1 : 0.2));
    const [best] = findHighlights(beats, [], 120);
    expect(best.kind).toBe('high-energy');
    expect(best.start).toBeGreaterThanOrEqual(66);
    expect(best.end).toBeLessThanOrEqual(99);
  });

  it('offers the whole clip when the audio is shorter than a highlight', () => {
    expect(findHighlights(beatsFor(9), [], 9)).toMatchObject([{ start: 0, end: 9 }]);
  });

  it('still suggests something when no beat was found', () => {
    const windows = findHighlights([], [], 100);
    expect(windows.length).toBeGreaterThan(0);
    for (const w of windows) expect(w.end - w.start).toBeLessThanOrEqual(30);
  });

  it('suggests nothing for empty audio', () => {
    expect(findHighlights([], [], 0)).toEqual([]);
  });
});
