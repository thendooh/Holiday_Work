import { describe, expect, it } from 'vitest';
import { analyzeSong } from '../../src/engine/audio/analyzeSong';
import { buildDemoEdit } from '../../src/demo/demoEdit';
import { DEMO_SONG } from '../../src/demo/demoSong';
import { renderTrack } from '../../src/demo/synthTrack';
import { footageUsed } from '../../src/engine/timeline/speedCurve';
import { TASTEFUL } from '../../src/engine/timeline/impact';

const song = analyzeSong(renderTrack(DEMO_SONG));
const clips = Array.from({ length: 6 }, (_, i) => ({
  isPhoto: i === 4,
  duration: i === 4 ? 0 : 8,
  moment: i === 4 ? 0 : 4,
}));
const { shots } = buildDemoEdit(song, clips, TASTEFUL);
const drop = song.drops[0].time;

describe('demo edit', () => {
  it('covers the whole song without gaps, never repeating a clip back to back', () => {
    expect(shots[0].start).toBe(0);
    expect(shots.at(-1)!.end).toBe(song.duration);
    shots.slice(1).forEach((shot, i) => {
      expect(shot.start).toBe(shots[i].end);
      expect(shot.clip).not.toBe(shots[i].clip);
    });
  });

  it('cuts on beats, including exactly on the drop', () => {
    const beats = new Set(song.beats.map((beat) => beat.time));
    expect(shots.slice(1).every((shot) => beats.has(shot.start))).toBe(true);
    expect(shots.some((shot) => shot.start === drop)).toBe(true);
  });

  it('is calm before the drop and quick after it', () => {
    const average = (list: typeof shots) =>
      list.reduce((sum, shot) => sum + shot.end - shot.start, 0) / list.length;
    const after = shots.filter((shot) => shot.start >= drop && shot.end < drop + 8);
    expect(average(shots.filter((shot) => shot.end <= drop))).toBeGreaterThan(1.7 * average(after));
  });

  it('puts each video’s best moment on a beat', () => {
    const ramped = shots.filter((shot) => shot.speed.length > 2);
    expect(ramped.length).toBeGreaterThan(4);
    for (const shot of ramped) {
      const errors = song.beats.map(({ time }) =>
        Math.abs(
          shot.sourceIn + footageUsed(shot.speed, time - shot.start, shot.end - shot.start) - 4,
        ),
      );
      expect(Math.min(...errors)).toBeLessThan(1e-6);
    }
  });

  it('never spins by default: that is a look to choose, not one to be given', () => {
    expect(shots.some((shot) => shot.transition.kind === 'spin')).toBe(false);
  });

  it('still works for a song with no beat', () => {
    const silent = { ...song, beats: [], hits: [], drops: [], highlights: [], bpm: 0 };
    const edit = buildDemoEdit(silent, clips, TASTEFUL);
    expect(edit.shots.length).toBeGreaterThan(3);
    expect(edit.shots.at(-1)!.end).toBe(song.duration);
  });
});
