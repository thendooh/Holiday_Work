import { describe, expect, it } from 'vitest';
import type { Beat, Hit, SongAnalysis } from '../../src/engine/audio/types';
import { describeFrame, type Edit, type Shot } from '../../src/engine/timeline/frame';
import { impactAt, TASTEFUL } from '../../src/engine/timeline/impact';
import { STEADY } from '../../src/engine/timeline/speedCurve';

const beats: Beat[] = Array.from({ length: 40 }, (_, index) => ({
  index,
  time: index / 2,
  beatInBar: (index % 4) as Beat['beatInBar'],
  energy: 1,
}));
const song: SongAnalysis = {
  duration: 20,
  bpm: 120,
  steadyTempo: true,
  confidence: 1,
  beats,
  hits: beats.map(({ time, index }): Hit => ({
    time,
    kind: index % 2 ? 'snare' : 'kick',
    strength: 1,
    beatIndex: index,
    onBeat: true,
  })),
  drops: [{ time: 8, beatIndex: 16, strength: 1, buildUpStart: 4 }],
  highlights: [],
};
const quiet = { ...song, hits: [], drops: [] };
const shot = (start: number, end: number, extra: Partial<Shot> = {}): Shot => ({
  clip: 0,
  start,
  end,
  sourceIn: 1,
  speed: STEADY,
  transition: { kind: 'cut', feel: 'snappy' },
  isPhoto: false,
  lands: null,
  ...extra,
});
const edit = (shots: Shot[]): Edit => ({ shots, impact: TASTEFUL });

describe('describeFrame', () => {
  it('shows the right clip at the right footage time, switching exactly on the cut', () => {
    const cut = edit([shot(2, 4), shot(4, 6, { clip: 1, sourceIn: 5 })]);
    expect(describeFrame(cut, quiet, 3).layers).toMatchObject([{ clip: 0, sourceTime: 2 }]);
    expect(describeFrame(cut, quiet, 3.9999).layers[0].clip).toBe(0);
    expect(describeFrame(cut, quiet, 4).layers).toMatchObject([{ clip: 1, sourceTime: 5 }]);
  });

  it('holds the camera still when nothing is happening', () => {
    const [layer] = describeFrame(edit([shot(0, 4)]), quiet, 2).layers;
    expect(layer.from).toEqual({ x: 0, y: 0, zoom: 1, angle: 0 });
    expect(layer.to).toEqual(layer.from);
  });

  it('blurs a whip with the camera’s real movement', () => {
    const whip = { kind: 'pan-left', feel: 'snappy' } as const;
    const { layers } = describeFrame(
      edit([shot(0, 4), shot(4, 8, { transition: whip })]),
      quiet,
      4,
    );
    expect(Math.abs(layers[0].to.x - layers[0].from.x)).toBeGreaterThan(0.1);
    expect(layers[0].to.y).toBe(layers[0].from.y);
  });

  it('dissolves a cross-zoom, always covering the frame', () => {
    const blend = { kind: 'cross-zoom', feel: 'silky' } as const;
    const project = edit([shot(0, 4), shot(4, 8, { clip: 1, transition: blend })]);
    const { layers } = describeFrame(project, quiet, 4);
    expect(layers.map((layer) => layer.clip)).toEqual([0, 1]);
    expect(layers[0].opacity).toBe(1);
    expect(layers[1].opacity).toBeCloseTo(0.5, 1);
  });

  it('keeps photos gently moving', () => {
    const photo = edit([shot(0, 4, { isPhoto: true })]);
    const zoomAt = (t: number) => describeFrame(photo, quiet, t).layers[0].to.zoom;
    expect(zoomAt(3)).toBeGreaterThan(zoomAt(1));
    expect(zoomAt(3.9)).toBeLessThan(1.2);
  });

  it('holds the first and last picture outside the edit, and is empty with no shots', () => {
    const one = edit([shot(2, 4)]);
    expect(describeFrame(one, quiet, 0).layers).toHaveLength(1);
    expect(describeFrame(one, quiet, 9).layers).toHaveLength(1);
    expect(describeFrame(edit([]), quiet, 1).layers).toEqual([]);
  });

  it('gives the same frame whatever was asked before', () => {
    const project = edit([shot(0, 8), shot(8, 12)]);
    const first = describeFrame(project, song, 8.05);
    describeFrame(project, song, 1);
    expect(describeFrame(project, song, 8.05)).toEqual(first);
  });
});

describe('impact effects', () => {
  const times = Array.from({ length: 2000 }, (_, i) => i / 100);

  it('shakes on a heavy hit and dies away before the next', () => {
    const size = (t: number) => {
      const { camera } = impactAt(song, t, TASTEFUL);
      return Math.hypot(camera.x, camera.y);
    };
    expect(Math.max(...[8.0, 8.02, 8.04, 8.06].map(size))).toBeGreaterThan(0.002);
    expect(size(8.95)).toBeLessThan(0.001);
  });

  // The limits are the product promise: a real phone video should look filmed, never cartoonish.
  // 0.005 is about 10 pixels of a 1920-pixel frame.
  it('stays within tasteful limits for the whole song', () => {
    for (const time of times) {
      const { camera, flash, rgb } = impactAt(song, time, { ...TASTEFUL, rgb: 1 });
      expect(Math.hypot(camera.x, camera.y)).toBeLessThanOrEqual(0.005);
      expect(Math.abs(camera.angle)).toBeLessThanOrEqual(0.003);
      expect(camera.zoom).toBeGreaterThanOrEqual(1);
      expect(camera.zoom).toBeLessThanOrEqual(1.025);
      expect(flash).toBeLessThanOrEqual(0.2);
      expect(rgb).toBeLessThanOrEqual(0.0015);
    }
  });

  it('never strobes: flashes come at most once a second', () => {
    const wild = { shake: 1, pump: 1, flash: 1, rgb: 1, keepTasteful: false };
    let rises = 0;
    let previous = 0;
    for (const time of times) {
      const { flash } = impactAt(song, time, wild);
      if (flash > previous + 0.01) rises++;
      previous = flash;
    }
    expect(rises).toBeGreaterThan(0);
    expect(rises).toBeLessThanOrEqual(20);
  });

  it('leaves the color split off unless asked for', () => {
    expect(times.every((time) => impactAt(song, time, TASTEFUL).rgb === 0)).toBe(true);
  });

  it('can be switched off completely', () => {
    const off = { shake: 0, pump: 0, flash: 0, rgb: 0, keepTasteful: true };
    expect(impactAt(song, 8, off)).toEqual({
      camera: { x: 0, y: 0, zoom: 1, angle: 0 },
      flash: 0,
      rgb: 0,
    });
  });
});
