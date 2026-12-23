/**
 * The promise PulseCut makes: cuts land on the beat. Every number here is measured against songs
 * whose true beat, kick, snare and drop times are known exactly. `npm run accuracy` prints them.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { FIXTURES, matchEvents } from '../fixtures';
import { FRAME, measure, printReport, type Measured } from '../measure';

const report: Measured[] = [];
afterAll(() => printReport(report));

describe.each(FIXTURES)('$name', (fixture) => {
  const result = measure(fixture);
  report.push(result);

  it('finds the tempo', () => {
    const error = fixture.octaveAmbiguous
      ? Math.abs(result.octave - Math.round(result.octave))
      : Math.abs(result.octave);
    expect(error).toBeLessThan(fixture.spec.drift ? 0.02 : 0.001);
  });

  it('puts beats on the beat, to within a video frame', () => {
    // Read at half or double time, every beat of the slower grid is still in the faster one.
    const { precision, recall, f } = result.beats;
    expect(fixture.octaveAmbiguous ? Math.max(precision, recall) : f).toBeGreaterThan(
      fixture.minBeatScore ?? 0.95,
    );
    expect(result.medianMs).toBeLessThan(10);
  });

  it('finds the drops, on the exact beat, and no false ones', () => {
    const { precision, recall } = matchEvents(
      result.expectedDrops,
      result.drops.map((d) => d.time),
      FRAME,
    );
    expect(result.drops.length).toBeLessThanOrEqual(result.expectedDrops.length);
    if (result.expectedDrops.length) {
      expect(recall).toBe(1);
      expect(precision).toBe(1);
      expect(result.highlights[0].kind).toBe('build-and-drop');
    }
  });

  it('tells kicks from snares', () => {
    expect(result.kicks.f).toBeGreaterThan(0.85);
    expect(result.snares.f).toBeGreaterThan(0.85);
  });
});
