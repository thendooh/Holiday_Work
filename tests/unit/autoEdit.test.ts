import { describe, expect, it } from 'vitest';
import { analyzeSong } from '../../src/engine/audio/analyzeSong';
import { DEMO_SONG } from '../../src/demo/demoSong';
import { renderTrack } from '../../src/demo/synthTrack';
import { autoEdit, type ClipFacts } from '../../src/engine/timeline/autoEdit';
import { footageUsed } from '../../src/engine/timeline/speedCurve';
import { TASTEFUL } from '../../src/engine/timeline/impact';
import { randomFixtures } from '../fixtures';

const song = analyzeSong(renderTrack(DEMO_SONG));
const drop = song.drops[0].time;
const range = song.highlights[0];
const clip = (id: string, extra: Partial<ClipFacts> = {}): ClipFacts => ({
  id,
  isPhoto: false,
  duration: 8,
  moments: [4, 6, 2],
  drift: { x: 0, y: 0 },
  ...extra,
});
const clips = ['a', 'b', 'c', 'd'].map((id) => clip(id));
clips.push(clip('photo', { isPhoto: true, duration: 0, moments: [] }));
const edit = (options: Partial<Parameters<typeof autoEdit>[3]> = {}, list = clips, over = song) =>
  autoEdit(over, list, range, { variation: 0, pins: {}, impact: TASTEFUL, ...options }).shots;
const length = (shot: { start: number; end: number }) => shot.end - shot.start;
const landingError = (shot: ReturnType<typeof edit>[number]) =>
  Math.abs(
    shot.sourceIn +
      footageUsed(shot.speed, shot.lands!.at - shot.start, length(shot)) -
      shot.lands!.source,
  );

describe('auto-edit', () => {
  it('fills the chosen part exactly, without gaps or a clip twice in a row', () => {
    for (let variation = 0; variation < 8; variation++) {
      const shots = edit({ variation });
      expect(shots[0].start).toBe(range.start);
      expect(shots.at(-1)!.end).toBe(range.end);
      shots.slice(1).forEach((shot, i) => {
        expect(shot.start).toBe(shots[i].end);
        expect(shot.clip).not.toBe(shots[i].clip);
        expect(length(shot)).toBeGreaterThan(0.4);
      });
    }
  });

  it('cuts only on beats, and exactly on the drop', () => {
    const beats = new Set(song.beats.map((beat) => beat.time));
    const shots = edit();
    expect(shots.slice(1).every((shot) => beats.has(shot.start))).toBe(true);
    expect(shots.some((shot) => shot.start === drop)).toBe(true);
  });

  it('holds its breath before the drop and cuts quickly after it', () => {
    const shots = edit();
    const mean = (list: typeof shots) => list.reduce((sum, s) => sum + length(s), 0) / list.length;
    const before = shots.filter((shot) => shot.end <= drop);
    const after = shots.filter((shot) => shot.start >= drop && shot.start < drop + 6);
    expect(mean(before)).toBeGreaterThan(1.7 * mean(after));
    expect(mean(after)).toBeGreaterThan(0.7); // Quick, but a real moment stays readable.
  });

  it('lands the moment of every video shot on a beat', () => {
    const beats = song.beats.map((beat) => beat.time);
    const videos = edit().filter((shot) => !shot.isPhoto);
    expect(videos.length).toBeGreaterThan(5);
    for (const shot of videos) {
      expect(beats).toContain(shot.lands!.at);
      expect(landingError(shot)).toBeLessThan(1 / 60);
    }
  });

  it('gives a pinned moment the drop, and always uses it', () => {
    const shots = edit({ pins: { c: 5.3 } });
    const star = shots.find((shot) => shot.start === drop)!;
    expect(clips[star.clip].id).toBe('c');
    expect(star.lands!.source).toBe(5.3);
    expect(landingError(star)).toBeLessThan(1 / 60);
  });

  it('uses every clip, and every pinned one even when there are too many clips', () => {
    expect(new Set(edit().map((shot) => shot.clip)).size).toBe(clips.length);
    const many = Array.from({ length: 60 }, (_, i) => clip(`m${i}`));
    const pins = { m3: 1, m41: 2, m59: 7 };
    const used = edit({ pins }, many).map((shot) => [many[shot.clip].id, shot.lands!.source]);
    for (const pin of Object.entries(pins)) expect(used).toContainEqual(pin);
  });

  it('shows different moments when a clip comes back', () => {
    const shots = edit({}, clips.slice(0, 2)).filter((shot) => shot.clip === 0);
    expect(new Set(shots.map((shot) => shot.lands!.source)).size).toBeGreaterThan(1);
  });

  it('offers a genuinely different cut each time, and the same one for the same number', () => {
    const key = (variation: number) =>
      edit({ variation })
        .map((s) => `${s.clip}@${s.start.toFixed(2)}`)
        .join();
    expect(key(3)).toBe(key(3));
    expect(new Set([0, 1, 2, 3].map(key)).size).toBe(4);
  });

  it('follows the movement in a clip out into the next one', () => {
    const moving = clips.map((c) => ({ ...c, drift: { x: -0.1, y: 0 } }));
    const kinds = edit({}, moving).map((shot) => shot.transition.kind);
    expect(kinds).toContain('pan-left');
    expect(kinds).not.toContain('pan-right');
  });

  it('stays restrained: no spins, never two loud moves in a row doing opposite things', () => {
    const opposite: Record<string, string> = {
      'pan-left': 'pan-right',
      'pan-right': 'pan-left',
      'pan-up': 'pan-down',
      'pan-down': 'pan-up',
      'zoom-in': 'zoom-out',
      'zoom-out': 'zoom-in',
    };
    for (let variation = 0; variation < 8; variation++) {
      const kinds = edit({ variation }).map((shot) => shot.transition.kind);
      expect(kinds).not.toContain('spin');
      kinds.slice(1).forEach((kind, i) => expect(kind).not.toBe(opposite[kinds[i]]));
      expect(kinds.filter((kind) => kind === 'cut').length).toBeGreaterThan(kinds.length * 0.3);
    }
  });

  it('copes with one clip, only photos, tiny clips and songs without a beat', () => {
    const silent = { ...song, beats: [], hits: [], drops: [], highlights: [], bpm: 0 };
    const tiny = [clip('t', { duration: 0.3, moments: [0.01] }), clip('u')];
    const cases = [
      edit({}, clips.slice(0, 1)),
      edit({}, clips.slice(4)),
      edit({}, tiny),
      edit({}, clips, silent),
    ];
    for (const shots of cases) {
      expect(shots.at(-1)!.end).toBe(range.end);
      expect(shots.length).toBeGreaterThan(3);
      for (const shot of shots) if (shot.lands) expect(landingError(shot)).toBeLessThan(1 / 60);
    }
    expect(edit({}, [])).toEqual([]);
  });

  it('works at any tempo, on songs it has never met', () => {
    for (const { spec } of randomFixtures(6, 4242)) {
      const other = analyzeSong(renderTrack(spec));
      const part = other.highlights[0];
      const { shots } = autoEdit(other, clips, part, { variation: 0, pins: {}, impact: TASTEFUL });
      shots.slice(1, -1).forEach((shot) => {
        expect(length(shot)).toBeGreaterThan(0.55);
        expect(length(shot)).toBeLessThan(6.5);
      });
      if (part.dropTime !== null) expect(shots.some((s) => s.start === part.dropTime)).toBe(true);
    }
  });
});
