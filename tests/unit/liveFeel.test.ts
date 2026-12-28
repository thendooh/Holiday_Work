import { describe, expect, it } from 'vitest';
import { DEMO_SONG } from '../../src/demo/demoSong';
import { renderTrack, type TrackSpec } from '../../src/demo/synthTrack';
import { createSpectrumAnalyzer } from '../../src/engine/audio/fft';
import { LiveFeel } from '../../visualizer/src/liveFeel';

const SIZE = 1024;
const RATE = 44100;
/** A live hit is heard a little late. This is how late still feels like the same moment. */
const LATE = 0.08;
/** One frame of a 60 Hz screen. Nothing on screen can be timed more finely. */
const EARLY = 1 / 60;

/** Plays a song to a live listener, screen frame by screen frame, and notes what it reacts to. */
function listen(spec: TrackSpec, { fps = 60, volume = 1 } = {}) {
  const { samples, truth, duration } = renderTrack({ ...spec, sampleRate: RATE });
  const quiet = samples.map((sample) => sample * volume);
  const spectrumOf = createSpectrumAnalyzer(SIZE);
  const spectrum = new Float32Array(SIZE / 2 + 1);
  const live = new LiveFeel();
  const hits: Record<'kick' | 'snare', { time: number; strength: number }[]> = {
    kick: [],
    snare: [],
  };
  const drops: number[] = [];
  const energy: { time: number; value: number }[] = [];
  let before = { kick: 0, snare: 0, drop: 0 };
  for (let time = 0; time < duration; time += 1 / fps) {
    spectrumOf(quiet, Math.round(time * RATE) - SIZE, spectrum);
    const feel = live.hear(
      spectrum.map((value) => 20 * Math.log10(value)),
      RATE / SIZE,
      1 / fps,
    );
    for (const drum of ['kick', 'snare'] as const) {
      if (feel[drum] <= before[drum]) continue;
      // A hit shows at once and grows for a few frames. That is still one hit.
      const last = hits[drum].at(-1);
      if (last && time - last.time < 0.06) last.strength = Math.max(last.strength, feel[drum]);
      else hits[drum].push({ time, strength: feel[drum] });
    }
    if (feel.drop > before.drop) drops.push(time);
    energy.push({ time, value: feel.energy });
    before = { kick: feel.kick, snare: feel.snare, drop: feel.drop };
  }
  return { hits, drops, energy, truth };
}
const share = (found: number[], wanted: number[], early: number, late: number): number =>
  wanted.filter((at) => found.some((time) => time > at - early && time < at + late)).length /
  wanted.length;

const GROOVE: TrackSpec = {
  bpm: 110,
  seed: 3,
  sections: [
    {
      bars: 16,
      kick: 'x.......x.......',
      snare: '....x.......x...',
      hat: 'x.x.x.x.x.x.x.x.',
      bass: '..x...x...x...x.',
      pad: 0.4,
    },
  ],
};

const FOUR_ON_THE_FLOOR: TrackSpec = {
  bpm: 127,
  seed: 41,
  noise: 0.008,
  sections: [
    {
      bars: 12,
      kick: 'x...x...x...x...',
      snare: '....x.......x...',
      hat: '..x...x...x...x.',
      bass: '..xx..xx..xx..xx',
      lead: 0.5,
      pad: 0.6,
    },
  ],
};

describe('listening live', () => {
  it.each([
    ['at full volume on a fast screen', { fps: 60, volume: 1 }],
    ['with the volume low', { fps: 60, volume: 0.05 }],
    ['on a slow screen', { fps: 30, volume: 1 }],
    ['on a very fast screen', { fps: 144, volume: 1 }],
  ])('feels the kicks %s', (_, how) => {
    const { hits, truth } = listen(DEMO_SONG, how);
    const kicks = hits.kick.map(({ time }) => time);
    const strong = hits.kick.filter(({ strength }) => strength > 0.5).map(({ time }) => time);
    expect(share(kicks, truth.kicks, EARLY, LATE)).toBeGreaterThan(0.9);
    // And little else hits hard.
    expect(share(truth.kicks, strong, LATE, EARLY)).toBeGreaterThan(0.75);
  });

  /**
   * Off-beat bass and hats may give a soft pulse: they are part of the music too. What matters is
   * that real drums clearly hit harder.
   */
  it.each([
    ['kick', GROOVE],
    ['snare', GROOVE],
    ['kick', FOUR_ON_THE_FLOOR],
    ['snare', FOUR_ON_THE_FLOOR],
  ] as const)('feels every %s, harder than anything else', (drum, song) => {
    const { hits, truth } = listen(song);
    const wanted = drum === 'kick' ? truth.kicks : truth.snares;
    const isReal = ({ time }: { time: number }) =>
      wanted.some((at) => time > at - EARLY && time < at + LATE);
    const average = (list: { strength: number }[]) =>
      list.reduce((sum, { strength }) => sum + strength, 0) / list.length;
    const times = hits[drum].map(({ time }) => time);
    expect(share(times, wanted, EARLY, LATE)).toBeGreaterThan(0.95);
    expect(average(hits[drum].filter(isReal))).toBeGreaterThan(
      1.4 * average(hits[drum].filter((hit) => !isReal(hit))),
    );
  });

  it('feels the drop just as it lands, and only once', () => {
    const { drops, truth } = listen(DEMO_SONG);
    expect(drops).toHaveLength(1);
    expect(drops[0] - truth.drops[0]).toBeGreaterThan(0);
    expect(drops[0] - truth.drops[0]).toBeLessThan(0.5);
  });

  it('does not call a steady groove, or the start of a song, a drop', () => {
    expect(listen(GROOVE).drops).toEqual([]);
    expect(listen({ ...GROOVE, offset: 4 }).drops).toEqual([]);
  });

  it('has more energy after the drop than before it', () => {
    const { energy, truth } = listen(DEMO_SONG);
    const average = (from: number, to: number) => {
      const part = energy.filter(({ time }) => time >= from && time < to);
      return part.reduce((sum, { value }) => sum + value, 0) / part.length;
    };
    const [drop] = truth.drops;
    expect(average(drop + 2, drop + 10)).toBeGreaterThan(average(2, 7) + 0.2);
  });

  it('knows silence from music', () => {
    const live = new LiveFeel();
    const silence = new Float32Array(513).fill(-Infinity);
    for (let i = 0; i < 60; i++) {
      const feel = live.hear(silence, 43, 1 / 60);
      expect(feel).toMatchObject({ kick: 0, snare: 0, drop: 0, energy: 0, isSilent: true });
    }
    const tone = new Float32Array(513).fill(-100);
    tone[20] = -20;
    expect(live.hear(tone, 43, 1 / 60).isSilent).toBe(false);
  });
});
