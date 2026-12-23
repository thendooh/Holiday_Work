import { renderTrack } from '../src/demo/synthTrack';
import { analyzeSong } from '../src/engine/audio/analyzeSong';
import { matchEvents, type Fixture } from './fixtures';

/** One 30 fps video frame: an error below this cannot be seen. */
export const FRAME = 1 / 30;

export function measure({ name, spec }: Fixture) {
  const track = renderTrack(spec);
  const song = analyzeSong(track);
  const { truth } = track;
  const times = (kind: string) => song.hits.filter((h) => h.kind === kind).map((h) => h.time);
  // Kick and snare together read as the snare, so those kicks are not expected separately.
  const loneKicks = truth.kicks.filter((k) => !truth.snares.some((s) => Math.abs(s - k) < 0.01));

  const beats = matchEvents(
    truth.beats,
    song.beats.map((b) => b.time),
    FRAME,
  );
  const absolute = beats.errors.map(Math.abs).sort((a, b) => a - b);
  return {
    name,
    bpm: truth.bpm,
    found: song.bpm,
    octave: Math.log2(song.bpm / truth.bpm),
    beats,
    medianMs: (absolute[absolute.length >> 1] ?? NaN) * 1000,
    worstMs: (absolute.at(-1) ?? NaN) * 1000,
    downbeats: matchEvents(
      truth.downbeats,
      song.beats.filter((b) => b.beatInBar === 0).map((b) => b.time),
      FRAME,
    ),
    kicks: matchEvents(loneKicks, times('kick'), FRAME),
    // Rolls count neither way: a snare label there is correct, but so is a plain beat.
    snares: matchEvents(
      truth.snares,
      times('snare').filter((s) => !truth.rolls.some((r) => Math.abs(r - s) < FRAME)),
      FRAME,
    ),
    expectedDrops: truth.drops,
    drops: song.drops,
    highlights: song.highlights,
  };
}
export type Measured = ReturnType<typeof measure>;

/** Prints a results table when run through `npm run accuracy`. */
export function printReport(results: Measured[]): void {
  if (process.env.npm_lifecycle_event !== 'accuracy') return;
  const pct = (value: number) => `${Math.round(value * 100)}%`;
  const rows = results.map((r) => ({
    song: r.name,
    bpm: `${r.bpm} > ${r.found.toFixed(2)}`,
    beats: pct(r.beats.f),
    'median ms': r.medianMs.toFixed(1),
    'worst ms': r.worstMs.toFixed(1),
    bars: pct(r.downbeats.f),
    kicks: pct(r.kicks.f),
    snares: pct(r.snares.f),
    drops: `${r.drops.length}/${r.expectedDrops.length}`,
  }));
  // eslint-disable-next-line no-console
  console.table(rows);
}
