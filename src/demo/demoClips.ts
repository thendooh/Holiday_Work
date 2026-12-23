/**
 * Six little animated scenes that stand in for someone's phone videos: a mix of tall and wide,
 * day and night, one of them a photo. Each builds up to one clear moment, as real clips do.
 */
import type { ClipSource } from '../engine/render/clipSource';

type Ctx = CanvasRenderingContext2D;
type Painter = (ctx: Ctx, w: number, h: number, t: number) => void;

const TAU = Math.PI * 2;
const MOMENT = 4;
const DURATION = 8;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** Repeatable "random" number for item `i`. */
const chance = (i: number, salt = 0): number => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
/** 0, then a smooth hop up to 1 and back, centred on the moment. */
const hop = (t: number, length: number): number =>
  Math.max(0, 1 - ((t - MOMENT) / (length / 2)) ** 2);

function sky(ctx: Ctx, w: number, h: number, ...colors: string[]): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
  ctx.fillStyle = gradient;
  ctx.fillRect(-w, -h, 3 * w, 3 * h);
}

function glow(ctx: Ctx, x: number, y: number, radius: number, rgb: string, strength = 1): void {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, `rgb(${rgb} / ${strength})`);
  gradient.addColorStop(0.25, `rgb(${rgb} / ${strength * 0.45})`);
  gradient.addColorStop(1, `rgb(${rgb} / 0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
}

function ridge(ctx: Ctx, w: number, h: number, base: number, tall: number, seed: number): void {
  ctx.beginPath();
  ctx.moveTo(-0.1 * w, 1.2 * h);
  for (let i = 0; i <= 80; i++) {
    const x = -0.1 + (i / 80) * 1.2;
    const wave =
      Math.sin(x * 5 + seed) * 0.5 +
      Math.sin(x * 11 + seed * 2.3) * 0.28 +
      Math.sin(x * 23 + seed * 4.1) * 0.1;
    ctx.lineTo(x * w, (base - tall * wave) * h);
  }
  ctx.lineTo(1.1 * w, 1.2 * h);
  ctx.fill();
}

interface Pose {
  /** Angles from straight down, in radians: [upper, lower]. */
  legs: [[number, number], [number, number]];
  arms: [[number, number], [number, number]];
  lean?: number;
}
const CHEER: Pose = {
  legs: [
    [-0.22, -0.18],
    [0.22, 0.18],
  ],
  arms: [
    [-2.45, -2.75],
    [2.45, 2.75],
  ],
};
const LEAP: Pose = {
  legs: [
    [-1.1, -1.9],
    [0.9, 0.35],
  ],
  arms: [
    [-2.4, -2.8],
    [2.3, 2.7],
  ],
  lean: 0.08,
};
const runPose = (stride: number): Pose => {
  const swing = Math.sin(stride);
  return {
    legs: [
      [swing * 0.8, swing * 0.8 - 0.5 - 0.5 * Math.cos(stride)],
      [-swing * 0.8, -swing * 0.8 - 0.5 + 0.5 * Math.cos(stride)],
    ],
    arms: [
      [-swing * 0.9, -swing * 0.9 + 1.1],
      [swing * 0.9, swing * 0.9 + 1.1],
    ],
    lean: 0.16,
  };
};

/** A person with their feet near (x, y), `tall` pixels high. */
function person(ctx: Ctx, x: number, y: number, tall: number, pose: Pose, color: string): void {
  ctx.save();
  ctx.translate(x, y - tall * 0.48);
  ctx.rotate(pose.lean ?? 0);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const limb = (fromY: number, [upper, lower]: [number, number], part: number, thick: number) => {
    const kneeX = Math.sin(upper) * part;
    const kneeY = fromY + Math.cos(upper) * part;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(0, fromY);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(kneeX + Math.sin(lower) * part, kneeY + Math.cos(lower) * part);
    ctx.stroke();
  };
  pose.legs.forEach((leg) => limb(0, leg, tall * 0.24, tall * 0.085));
  pose.arms.forEach((arm) => limb(-tall * 0.29, arm, tall * 0.165, tall * 0.055));
  ctx.lineWidth = tall * 0.15;
  ctx.beginPath();
  ctx.moveTo(0, -tall * 0.02);
  ctx.lineTo(0, -tall * 0.27);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -tall * 0.43, tall * 0.075, 0, TAU);
  ctx.fill();
  ctx.restore();
}

const beachLeap: Painter = (ctx, w, h, t) => {
  sky(ctx, w, h * 0.62, '#34406f', '#a4597c', '#f58b67', '#ffd08c');
  const sunX = w * 0.62;
  const sunY = h * 0.5;
  glow(ctx, sunX, sunY, w * 0.95, '255 214 140', 0.95);
  ctx.fillStyle = '#fff1c9';
  ctx.beginPath();
  ctx.arc(sunX, sunY, w * 0.11, 0, TAU);
  ctx.fill();

  const horizon = h * 0.555;
  const sea = ctx.createLinearGradient(0, horizon, 0, h * 0.76);
  sea.addColorStop(0, '#e98b6d');
  sea.addColorStop(1, '#40466f');
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, w, h * 0.25);
  for (let i = 0; i < 70; i++) {
    const depth = chance(i, 1) ** 1.6;
    const y = horizon + depth * h * 0.19;
    const spread = w * (0.1 + 0.45 * depth);
    const x = sunX + (chance(i, 2) - 0.5) * 2 * spread + Math.sin(t * 1.5 + i) * 6;
    ctx.fillStyle = `rgb(255 226 170 / ${0.25 + 0.5 * Math.abs(Math.sin(t * 2.2 + i * 1.7))})`;
    ctx.fillRect(x, y, w * (0.02 + 0.09 * depth), 2 + 3 * depth);
  }
  const shore = h * 0.755 + Math.sin(t * 0.9) * h * 0.008;
  const sand = ctx.createLinearGradient(0, shore, 0, h);
  sand.addColorStop(0, '#b97563');
  sand.addColorStop(0.35, '#7c4c55');
  sand.addColorStop(1, '#3c2a43');
  ctx.fillStyle = sand;
  ctx.beginPath();
  // The path runs well past the frame, so its outline shows only along the water.
  ctx.moveTo(-w, 2 * h);
  for (let i = -1; i <= 31; i++) {
    ctx.lineTo((i / 30) * w, shore + Math.sin(i * 0.7 + t) * h * 0.004);
  }
  ctx.lineTo(2 * w, 2 * h);
  ctx.fill();
  ctx.strokeStyle = 'rgb(255 236 214 / .75)';
  ctx.lineWidth = 5;
  ctx.stroke();

  const jump = hop(t, 0.95);
  const x = w * (0.42 + (t - MOMENT) * 0.17);
  const ground = h * 0.865;
  ctx.fillStyle = `rgb(40 24 48 / ${0.45 - 0.25 * jump})`;
  ctx.beginPath();
  ctx.ellipse(x, ground, w * (0.13 - 0.04 * jump), h * 0.007, 0, 0, TAU);
  ctx.fill();
  const pose = jump > 0.12 ? LEAP : t > MOMENT + 0.4 ? runPose(t * 11) : runPose(t * 13);
  person(ctx, x, ground - jump * h * 0.15, h * 0.23, pose, '#2a1b38');
};

const nightDrive: Painter = (ctx, w, h, t) => {
  sky(ctx, w, h, '#0c1030', '#2c1d55', '#7a2f6b', '#161229');
  const cx = w * (0.5 + 0.03 * Math.sin(t * 0.8));
  const cy = h * 0.46;
  glow(ctx, cx, cy, w * 0.7, '255 120 150', 0.55);
  ctx.fillStyle = '#17142b';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(w * 2.1, h * 1.05);
  ctx.lineTo(-w * 1.1, h * 1.05);
  ctx.fill();
  // Everything streams out of the vanishing point: far away is z = 1, beside us is near 0.
  const travel = t * 0.55;
  const depthOf = (i: number, count: number): number => 1 - ((((i / count + travel) % 1) + 1) % 1);
  for (let i = 0; i < 9; i++) {
    const z = 0.06 + depthOf(i, 9) ** 2;
    const scale = 0.07 / z;
    ctx.fillStyle = `rgb(255 226 160 / ${clamp01(scale * 1.6)})`;
    ctx.beginPath();
    ctx.moveTo(cx - 6 * scale, cy + h * 0.5 * scale);
    ctx.lineTo(cx + 6 * scale, cy + h * 0.5 * scale);
    ctx.lineTo(cx + 13 * scale, cy + h * 0.68 * scale);
    ctx.lineTo(cx - 13 * scale, cy + h * 0.68 * scale);
    ctx.fill();
  }
  for (let i = 0; i < 26; i++) {
    const z = 0.05 + depthOf(i, 26) ** 2;
    const scale = 0.06 / z;
    const side = i % 2 ? 1 : -1;
    const x = cx + side * w * (0.75 + 0.7 * chance(i, 4)) * scale;
    const y = cy - h * (0.1 + 0.55 * chance(i, 5)) * scale;
    const tint = ['120 220 255', '255 120 170', '255 200 110', '170 140 255'][i % 4];
    glow(ctx, x, y, w * 0.24 * scale + 5, tint, clamp01(0.35 + scale));
    ctx.fillStyle = `rgb(${tint} / .9)`;
    ctx.beginPath();
    ctx.arc(x, y, w * 0.026 * scale + 1.5, 0, TAU);
    ctx.fill();
  }
  // The moment: an arch of light sweeps over us.
  const gap = MOMENT + 0.15 - t;
  if (gap > 0.02 && gap < 3) {
    const radius = (w * 0.13) / gap;
    ctx.lineWidth = Math.min(w * 0.12, radius * 0.1);
    ctx.strokeStyle = `rgb(150 235 255 / ${clamp01(1.25 - gap / 3)})`;
    ctx.beginPath();
    ctx.arc(cx, cy + radius * 0.35, radius, Math.PI, 0);
    ctx.lineTo(cx + radius, cy + radius * 1.2);
    ctx.moveTo(cx - radius, cy + radius * 0.35);
    ctx.lineTo(cx - radius, cy + radius * 1.2);
    ctx.stroke();
  }
  glow(ctx, cx, cy, w * 1.4, '170 235 255', 0.55 * Math.exp(-(((t - MOMENT) / 0.18) ** 2)));
  ctx.fillStyle = '#0b0918';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 1.06, w * 0.8, h * 0.17, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#332a4d';
  ctx.lineWidth = w * 0.035;
  ctx.beginPath();
  ctx.arc(w * 0.3, h * 1.03, w * 0.2, Math.PI * 1.02, Math.PI * 1.98);
  ctx.stroke();
};

const roadTrip: Painter = (ctx, w, h, t) => {
  sky(ctx, w, h * 0.75, '#4fa3c7', '#a5d8d8', '#ffe3b0');
  glow(ctx, w * 0.78, h * 0.24, h * 0.6, '255 246 205', 0.95);
  for (let i = 0; i < 5; i++) {
    const x = (((chance(i, 7) * 1.5 - t * 0.02 * (1 + i * 0.3)) % 1.5) + 1.5) % 1.5;
    const y = h * (0.1 + 0.2 * chance(i, 8));
    ctx.fillStyle = 'rgb(255 255 255 / .75)';
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.ellipse((x - 0.2) * w + k * 38, y - (k % 2) * 13, 44, 20, 0, 0, TAU);
      ctx.fill();
    }
  }
  for (const [base, tall, seed, color] of [
    [0.56, 0.07, 1 + t * 0.12, '#87b7a5'],
    [0.65, 0.06, 4 + t * 0.3, '#5c9a72'],
    [0.75, 0.035, 2 + t * 0.7, '#3f7d53'],
  ] as const) {
    ctx.fillStyle = color;
    ridge(ctx, w, h, base, tall, seed);
  }
  ctx.fillStyle = '#4b4a5a';
  ctx.fillRect(0, h * 0.82, w, h * 0.18);
  ctx.fillStyle = '#f5e6b8';
  for (let i = 0; i < 9; i++) {
    ctx.fillRect(((((i / 8 - t * 0.9) % 1.125) + 1.125) % 1.125) * w - 60, h * 0.905, 90, 8);
  }
  // A bump in the road sends the van into the air.
  const jump = hop(t, 0.6);
  const s = h / 720;
  ctx.save();
  ctx.translate(w * 0.46, h * 0.885 - jump * h * 0.12 + Math.sin(t * 17) * 2 * s);
  ctx.rotate(-0.09 * jump * Math.sign(MOMENT + 0.05 - t) + Math.sin(t * 9) * 0.006);
  ctx.scale(s, s);
  ctx.fillStyle = '#ec6a4c';
  ctx.beginPath();
  ctx.roundRect(-190, -178, 370, 150, [58, 44, 18, 18]);
  ctx.fill();
  ctx.fillStyle = '#fff3dc';
  ctx.fillRect(-190, -98, 370, 24);
  ctx.fillStyle = '#28435c';
  for (const x of [-160, -72, 16]) {
    ctx.beginPath();
    ctx.roundRect(x, -160, 74, 54, 12);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.roundRect(106, -160, 60, 58, [10, 34, 10, 10]);
  ctx.fill();
  ctx.fillStyle = '#5fb0c4';
  ctx.beginPath();
  ctx.roundRect(-150, -212, 270, 17, 9);
  ctx.fill();
  ctx.fillStyle = '#fff0b8';
  ctx.beginPath();
  ctx.arc(170, -58, 13, 0, TAU);
  ctx.fill();
  for (const x of [-112, 104]) {
    ctx.fillStyle = '#22202e';
    ctx.beginPath();
    ctx.arc(x, -28 + 12 * jump, 39, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#e8e1d2';
    ctx.beginPath();
    ctx.arc(x, -28 + 12 * jump, 16, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
};

const sparklers: Painter = (ctx, w, h, t) => {
  sky(ctx, w, h, '#0f1636', '#25245a', '#5a3560', '#2a1b35');
  for (let i = 0; i < 14; i++) {
    const x = (i / 13) * 1.1 * w - 0.05 * w;
    const sag = Math.sin((i / 13) * Math.PI * 2) ** 2;
    glow(ctx, x, h * (0.16 + 0.05 * sag), w * 0.1, '255 200 120', 0.8);
    ctx.fillStyle = '#fff0cb';
    ctx.beginPath();
    ctx.arc(x, h * (0.16 + 0.05 * sag), 7, 0, TAU);
    ctx.fill();
  }
  const blast = t > MOMENT - 0.04 ? Math.exp(-(t - MOMENT) * 1.3) : 0;
  const warmth = 0.35 + 0.15 * Math.sin(t * 23) * Math.sin(t * 31) + 0.6 * clamp01(blast);
  const middle = { x: w * 0.5, y: h * 0.4 };
  glow(ctx, middle.x, middle.y, w * 0.9, '255 176 96', clamp01(warmth));

  const bob = (i: number): number => Math.abs(Math.sin(t * 4.2 + i * 1.3)) * h * 0.014;
  const cheering = clamp01((t - 3.2) * 1.8);
  const friends = [0.2, 0.5, 0.8];
  friends.forEach((x, i) => {
    const lift = 0.45 + 0.55 * cheering;
    const pose: Pose = {
      legs: CHEER.legs,
      arms: [
        [-2.55 * lift - 0.1, -2.9 * lift],
        [2.55 * lift + 0.1, 2.9 * lift],
      ],
    };
    const y = h * (0.95 + 0.02 * (i % 2)) - bob(i);
    const tall = h * (0.46 + 0.04 * (i % 2));
    person(ctx, x * w - 5, y - 4, tall, pose, `rgb(255 170 100 / ${0.35 + 0.4 * warmth})`);
    person(ctx, x * w, y, tall, pose, '#1b1430');
  });
  const spray = (ox: number, oy: number, count: number, reach: number, salt: number): void => {
    for (let i = 0; i < count; i++) {
      const life = (t * (1.6 + chance(i, salt)) + chance(i, salt + 1)) % 1;
      const angle = chance(i + Math.floor(t * 2.3) * 7, salt + 2) * TAU;
      const r = reach * (0.2 + life);
      ctx.strokeStyle = `rgb(255 ${200 + 50 * (1 - life)} ${130 + 100 * (1 - life)} / ${1 - life})`;
      ctx.lineWidth = 3.5 * (1 - life) + 0.5;
      ctx.beginPath();
      ctx.moveTo(ox + Math.cos(angle) * r * 0.65, oy + Math.sin(angle) * r * 0.65);
      ctx.lineTo(ox + Math.cos(angle) * r, oy + Math.sin(angle) * r + life * 12);
      ctx.stroke();
    }
    glow(ctx, ox, oy, reach * 0.8, '255 236 190', 0.9);
  };
  friends.slice(0, 2).forEach((x, i) => {
    const y = h * (0.95 + 0.02 * (i % 2)) - bob(i) - h * (0.42 + 0.13 * cheering);
    spray((x + 0.14 - 0.02 * cheering) * w, y, 34, w * 0.13, 10 + i * 5);
  });
  if (blast > 0.02) {
    const age = t - MOMENT + 0.04;
    for (let i = 0; i < 130; i++) {
      const angle = chance(i, 40) * TAU;
      const speed = (0.35 + 0.65 * chance(i, 41)) * w * 0.95;
      const r = speed * (1 - Math.exp(-age * 2.6));
      const x = middle.x + Math.cos(angle) * r;
      const y = middle.y * 0.85 + Math.sin(angle) * r + age * age * h * 0.05;
      const tint = ['255 214 120', '255 130 110', '130 220 255', '255 240 210'][i % 4];
      ctx.fillStyle = `rgb(${tint} / ${blast})`;
      ctx.beginPath();
      ctx.arc(x, y, 3 + 5 * blast * chance(i, 42), 0, TAU);
      ctx.fill();
    }
  }
};

const balloonDawn: Painter = (ctx, w, h, t) => {
  sky(ctx, w, h * 0.85, '#6f8fc9', '#c3a9d4', '#ffc9a8', '#fff0cf');
  glow(ctx, w * 0.25, h * 0.68, h * 0.8, '255 236 190', 0.9);
  for (const [base, tall, seed, color] of [
    [0.76, 0.05, 1.2, '#b395b9'],
    [0.84, 0.05, 3.4, '#7f6f9d'],
  ] as const) {
    ctx.fillStyle = color;
    ridge(ctx, w, h, base, tall, seed);
  }
  const balloon = (x: number, y: number, r: number, colors: string[], flare: number): void => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 0.7 + x) * 0.03);
    const outline = (): void => {
      ctx.beginPath();
      ctx.moveTo(-r * 0.2, r * 1.3);
      ctx.bezierCurveTo(-r * 0.5, r * 0.95, -r, r * 0.55, -r, 0);
      ctx.arc(0, 0, r, Math.PI, 0);
      ctx.bezierCurveTo(r, r * 0.55, r * 0.5, r * 0.95, r * 0.2, r * 1.3);
      ctx.closePath();
    };
    ctx.save();
    outline();
    ctx.clip();
    // Stripes narrow towards the sides, which makes the balloon look round.
    for (let i = 0; i < 8; i++) {
      const from = Math.sin((i / 8 - 0.5) * Math.PI) * r;
      const to = Math.sin(((i + 1) / 8 - 0.5) * Math.PI) * r;
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(from, -r, to - from + 1, r * 2.4);
    }
    const shade = ctx.createLinearGradient(-r, 0, r, 0);
    shade.addColorStop(0, 'rgb(255 240 200 / .35)');
    shade.addColorStop(1, 'rgb(50 20 70 / .4)');
    ctx.fillStyle = shade;
    ctx.fillRect(-r, -r, 2 * r, 2.4 * r);
    if (flare > 0) glow(ctx, 0, r * 0.9, r * 1.9, '255 220 130', 0.9 * flare);
    ctx.restore();
    ctx.strokeStyle = '#5a4038';
    ctx.lineWidth = Math.max(1, r * 0.018);
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(side * r * 0.19, r * 1.3);
      ctx.lineTo(side * r * 0.13, r * 1.62);
    }
    ctx.stroke();
    ctx.fillStyle = '#6d4632';
    ctx.beginPath();
    ctx.roundRect(-r * 0.15, r * 1.6, r * 0.3, r * 0.22, r * 0.04);
    ctx.fill();
    if (flare > 0) glow(ctx, 0, r * 1.42, r * 0.4, '255 235 170', flare);
    ctx.restore();
  };
  const flare = clamp01(1.4 * Math.exp(-(((t - MOMENT) / 0.45) ** 2)));
  const drift = t * 0.012;
  balloon(w * (0.16 + drift), h * 0.42, h * 0.07, ['#d2665f', '#f3d9b1'], 0);
  balloon(w * (0.36 + drift), h * 0.24, h * 0.05, ['#5b7fb5', '#eadfcb'], 0);
  balloon(w * (0.86 - drift), h * 0.33, h * 0.1, ['#4f9a94', '#f6e2ae'], 0);
  balloon(
    w * (0.58 + drift * 0.6),
    h * (0.46 - t * 0.014),
    h * 0.235,
    ['#e4573d', '#ffb84d', '#fff0d2', '#ffb84d'],
    flare,
  );
};

const summitPhoto: Painter = (ctx, w, h) => {
  sky(ctx, w, h, '#24467c', '#5f8fbd', '#f5c9a5', '#ffe6bf');
  glow(ctx, w * 0.3, h * 0.42, h * 0.9, '255 232 180', 0.95);
  for (const [base, tall, seed, color] of [
    [0.58, 0.09, 0.5, '#8ba6c4'],
    [0.68, 0.1, 2.7, '#5f7fa6'],
    [0.8, 0.09, 5.1, '#3f5c84'],
  ] as const) {
    ctx.fillStyle = color;
    ridge(ctx, w, h, base, tall, seed);
  }
  ctx.fillStyle = '#1f2f4d';
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h);
  for (const [x, y] of [
    [0.34, 0.88],
    [0.42, 0.83],
    [0.49, 0.715],
    [0.545, 0.69],
    [0.6, 0.705],
    [0.67, 0.81],
    [0.76, 0.86],
    [0.9, 1],
  ]) {
    ctx.lineTo(x * w, y * h);
  }
  ctx.fill();
  person(ctx, w * 0.545, h * 0.7, h * 0.3, CHEER, '#1f2f4d');
  ctx.fillStyle = '#e4573d';
  ctx.beginPath();
  ctx.roundRect(w * 0.545 - h * 0.034, h * 0.475, h * 0.068, h * 0.085, h * 0.014);
  ctx.fill();
};

function animated(name: string, width: number, height: number, paint: Painter): ClipSource {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return {
    id: `sample-${name}`,
    name,
    width,
    height,
    isPhoto: false,
    duration: DURATION,
    moments: [MOMENT, MOMENT + 1.8, MOMENT - 1.8],
    drift: { x: 0, y: 0 },
    frameAt(time) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      paint(ctx, width, height, time);
      return canvas;
    },
  };
}
const photo = (clip: ClipSource): ClipSource => ({
  ...clip,
  isPhoto: true,
  duration: 0,
  moments: [],
});

/** In viewing order: calm scenes and lively ones alternate. */
export const createDemoClips = (): ClipSource[] => [
  animated('Balloons', 1280, 720, balloonDawn),
  animated('Beach leap', 720, 1280, beachLeap),
  animated('Road trip', 1280, 720, roadTrip),
  animated('Night drive', 720, 1280, nightDrive),
  photo(animated('Summit', 1280, 720, summitPhoto)),
  animated('Sparklers', 720, 1280, sparklers),
];
