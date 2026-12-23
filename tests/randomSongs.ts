import { afterAll, describe, expect, it } from 'vitest';
import { randomFixtures } from './fixtures';
import { FRAME, measure, printReport, type Measured } from './measure';

/** Songs with random tempo, groove, offset and arrangement. One seed per file, so they run in parallel. */
export function describeRandomSongs(seed: number): void {
  describe(`random songs, seed ${seed}`, () => {
    const results = randomFixtures(12, seed).map(measure);
    afterAll(() => printReport(results));
    const share = (test: (r: Measured) => boolean) => results.filter(test).length / results.length;

    it('finds the exact tempo in at least 90%', () => {
      expect(share((r) => Math.abs(r.octave) < 0.001)).toBeGreaterThanOrEqual(0.9);
    });

    it('lands the drop within a frame in at least 90%', () => {
      expect(
        share(
          (r) => r.drops.length === 1 && Math.abs(r.drops[0].time - r.expectedDrops[0]) < FRAME,
        ),
      ).toBeGreaterThanOrEqual(0.9);
    });

    it('knows where the bar starts in at least 90%', () => {
      expect(share((r) => r.downbeats.f > 0.9)).toBeGreaterThanOrEqual(0.9);
    });
  });
}
