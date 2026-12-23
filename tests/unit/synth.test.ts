import { describe, expect, it } from 'vitest';
import { renderTrack } from '../../src/demo/synthTrack';

describe('synth track', () => {
  it('places beats at exactly the requested tempo and offset', () => {
    const { truth } = renderTrack({ bpm: 120, offset: 0.25, sections: [{ bars: 2 }] });
    expect(truth.beats).toHaveLength(8);
    truth.beats.forEach((time, i) => expect(time).toBeCloseTo(0.25 + i * 0.5, 9));
  });

  it('puts real sound at the kick times it reports', () => {
    const track = renderTrack({ bpm: 100, sections: [{ bars: 1, kick: 'x.......x.......' }] });
    expect(track.truth.kicks).toHaveLength(2);
    const at = Math.ceil(track.truth.kicks[1] * track.sampleRate);
    const peak = (from: number, to: number) =>
      track.samples.slice(from, to).reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    expect(peak(at - 200, at)).toBeLessThan(0.001);
    expect(peak(at, at + 200)).toBeGreaterThan(0.3);
  });

  it('renders identically every time', () => {
    const spec = { bpm: 128, sections: [{ bars: 1, snare: 'x...x...x...x...' }], seed: 3 };
    expect(renderTrack(spec).samples).toEqual(renderTrack(spec).samples);
  });
});
