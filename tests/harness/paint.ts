/** Runs inside the browser: paints frames with the real renderer and reads the pixels back. */
import { pictureOf, type ClipSource } from '../../src/engine/render/clipSource';
import { Renderer } from '../../src/engine/render/renderer';
import { describeFrame, type Edit, type Frame, type Shot } from '../../src/engine/timeline/frame';
import type { SongAnalysis } from '../../src/engine/audio/types';
import { FEELS, type MotionFeel } from '../../src/engine/timeline/motionFeel';
import { STEADY } from '../../src/engine/timeline/speedCurve';
import { TRANSITION_KINDS } from '../../src/engine/timeline/transitions';

const SONG: SongAnalysis = {
  duration: 8,
  bpm: 120,
  steadyTempo: true,
  confidence: 1,
  beats: Array.from({ length: 16 }, (_, index) => ({
    index,
    time: index / 2,
    beatInBar: (index % 4) as 0 | 1 | 2 | 3,
    energy: 1,
  })),
  hits: [{ time: 4, kind: 'kick', strength: 1, beatIndex: 8, onBeat: true }],
  drops: [{ time: 4, beatIndex: 8, strength: 1, buildUpStart: 2 }],
  highlights: [],
};
const QUIET = { shake: 0, pump: 0, flash: 0, rgb: 0, keepTasteful: true };
const WILD = { shake: 1, pump: 1, flash: 0, rgb: 1, keepTasteful: false };

const PLAIN = {
  id: '',
  name: '',
  isPhoto: false,
  duration: 8,
  moments: [4],
  drift: { x: 0, y: 0 },
};

function still(width: number, height: number, colors: string[]): ClipSource {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  // One color fills the clip. Four fill its quarters: top left, top right, bottom left, bottom right.
  colors.forEach((color, i) => {
    ctx.fillStyle = color;
    const [w, h] = colors.length === 1 ? [width, height] : [width / 2, height / 2];
    ctx.fillRect((i % 2) * w, Math.floor(i / 2) * h, w, h);
  });
  return { ...PLAIN, width, height, frameAt: () => canvas };
}

function setUp(width: number, height: number) {
  const canvas = document.createElement('canvas');
  const renderer = new Renderer(canvas);
  renderer.resize(width, height);
  const gl = canvas.getContext('webgl2')!;
  const paint = (frame: Frame, clips: ClipSource[]): Uint8Array => {
    renderer.render(frame, (layer) => pictureOf(clips[layer.clip], layer.sourceTime));
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  };
  /** Color at a place measured from the top left, 0..1. */
  const colorAt = (pixels: Uint8Array, x: number, y: number): number[] => {
    const at = (Math.floor((1 - y) * height) * width + Math.floor(x * width)) * 4;
    return [...pixels.slice(at, at + 3)];
  };
  return { paint, colorAt };
}

const twoShots = (kind: Shot['transition']['kind'], feel: MotionFeel, impact = QUIET): Edit => ({
  shots: [0, 4].map((start, clip) => ({
    clip,
    start,
    end: start + 4,
    sourceIn: 0,
    speed: STEADY,
    transition: { kind, feel },
    isPhoto: false,
    lands: null,
  })),
  impact,
});

/** The darkest pixel seen anywhere in every transition, in every frame shape, shaking hard. */
export function darkestPixel(): number {
  const clips = [still(90, 160, ['#fff']), still(160, 90, ['#fff'])];
  let darkest = 255;
  for (const [width, height] of [
    [54, 96],
    [72, 90],
    [96, 54],
  ]) {
    const { paint } = setUp(width, height);
    for (const kind of TRANSITION_KINDS) {
      for (const feel of Object.keys(FEELS) as MotionFeel[]) {
        const edit = twoShots(kind, feel, WILD);
        for (const offset of [-0.3, -0.1, -0.03, -0.001, 0, 0.02, 0.06, 0.12, 0.2, 0.4]) {
          const pixels = paint(describeFrame(edit, SONG, 4 + offset), clips);
          for (let i = 0; i < pixels.length; i++) darkest = Math.min(darkest, pixels[i]);
        }
      }
    }
  }
  return darkest;
}

/** Colors near the four corners of an untouched frame, in reading order. */
export function cornersAtRest(): number[][] {
  const clip = still(160, 90, ['#f00', '#0f0', '#00f', '#ff0']);
  const { paint, colorAt } = setUp(96, 54);
  const pixels = paint(describeFrame(twoShots('cut', 'snappy'), SONG, 2), [clip, clip]);
  return [
    [0.1, 0.1],
    [0.9, 0.1],
    [0.1, 0.9],
    [0.9, 0.9],
  ].map(([x, y]) => colorAt(pixels, x, y));
}

/** Whether a frame looks identical after the renderer has been busy with other frames. */
export function repeatsExactly(): boolean {
  const clips = [
    still(90, 160, ['#f00', '#0f0', '#00f', '#ff0']),
    still(160, 90, ['#0ff', '#f0f', '#fff', '#777']),
  ];
  const { paint } = setUp(54, 96);
  const edit = twoShots('spin', 'punchy', WILD);
  const first = paint(describeFrame(edit, SONG, 4.05), clips);
  paint(describeFrame(edit, SONG, 1), clips);
  paint(describeFrame(edit, SONG, 3.95), clips);
  return paint(describeFrame(edit, SONG, 4.05), clips).every((v, i) => v === first[i]);
}

/** The Monk Skin Tone scale: ten tones from light to deep, made to represent everyone. */
const SKIN = [
  '#f6ede4',
  '#f3e7db',
  '#f7ead0',
  '#eadaba',
  '#d7bd96',
  '#a07e56',
  '#825c43',
  '#604134',
  '#3a312a',
  '#292420',
];

/** A face lit from one side, against a wall of the same tone or a bright window. */
function portrait(skin: string, background: string): ClipSource {
  const canvas = new OffscreenCanvas(64, 64);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = skin;
  ctx.fillRect(16, 16, 32, 32);
  ctx.fillStyle = 'rgb(0 0 0 / .15)';
  ctx.fillRect(32, 16, 16, 32);
  return { ...PLAIN, width: 64, height: 64, frameAt: () => canvas };
}

/** Every skin tone, lit and shaded, at rest and at the height of the drop. */
export function skinThroughTheDrop(keepTasteful: boolean) {
  const { paint, colorAt } = setUp(64, 64);
  const full = { shake: 0, pump: 0, flash: 1, rgb: 1, keepTasteful };
  return SKIN.flatMap((skin) =>
    [skin, '#fff'].map((background) => {
      const clips = [portrait(skin, background)];
      const at = (impact: typeof full, time: number) => {
        const edit = { ...twoShots('cut', 'snappy', impact) };
        const frame = describeFrame({ ...edit, shots: [{ ...edit.shots[0], end: 8 }] }, SONG, time);
        const pixels = paint(frame, clips);
        return { lit: colorAt(pixels, 0.36, 0.5), shaded: colorAt(pixels, 0.64, 0.5) };
      };
      return { skin, background, rest: at(QUIET, 4), drop: at(full, 4) };
    }),
  );
}
