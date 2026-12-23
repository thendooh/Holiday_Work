/**
 * The break-room project: a love letter to the visualizers media players used to have.
 * It also shows at a glance whether the rhythm engine is right, since the big moves come from its
 * beats and drops while the fine texture comes from the live sound.
 */
import type { Feel } from '../engine/timeline/beatClock';
import { prepareCanvas } from '../ui/canvas';

interface Frame {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  /** Seconds since the previous frame. */
  dt: number;
  /** Seconds since the visualizer started, for slow drifting motion. */
  clock: number;
  feel: Feel;
  /** Loudness per band from bass to treble, 0..1. */
  bands: Float32Array;
  /** The sound wave right now, -1..1. */
  wave: Float32Array;
}
interface Scene {
  name: string;
  draw(frame: Frame): void;
}

const BANDS = 56;
const FOLDS = 7;
const TAU = Math.PI * 2;
const hsl = (hue: number, saturation: number, light: number, alpha = 1): string =>
  `hsl(${hue % 360} ${saturation}% ${light}% / ${alpha})`;

/** Spectrum bars with little caps that float down after each jump. */
function barsAndCaps(): Scene {
  const caps = new Float32Array(BANDS);
  const speed = new Float32Array(BANDS);
  return {
    name: 'Bars and caps',
    draw({ ctx, width, height, dt, feel, bands }) {
      ctx.fillStyle = '#100f1d';
      ctx.fillRect(0, 0, width, height);
      const floor = height * 0.74;
      const slot = width / (BANDS + 2);
      const lift = 1 + 0.12 * feel.kick;
      for (let i = 0; i < BANDS; i++) {
        const tall = Math.min(1, bands[i] * lift) * floor * 0.88 + 2;
        speed[i] += 520 * dt;
        caps[i] = Math.max(0, caps[i] - speed[i] * dt);
        if (tall > caps[i]) {
          caps[i] = tall;
          speed[i] = 0;
        }
        const x = slot * (i + 1);
        const hue = 18 + (i / BANDS) * 175;
        ctx.fillStyle = hsl(hue, 92, 68 + 10 * feel.kick);
        ctx.fillRect(x, floor - tall, slot * 0.72, tall);
        ctx.fillStyle = hsl(hue, 80, 60, 0.16);
        ctx.fillRect(x, floor + 4, slot * 0.72, tall * 0.3);
        ctx.fillStyle = hsl(48, 100, 86);
        ctx.fillRect(x, floor - caps[i] - 6, slot * 0.72, 3);
      }
    },
  };
}

/** Feeds each frame back into the next, slightly turned and enlarged, so light flows outward. */
function slowTide(): Scene {
  const echo = document.createElement('canvas');
  const echoCtx = echo.getContext('2d')!;
  return {
    name: 'Slow tide',
    draw({ ctx, width, height, dt, clock, feel, wave }) {
      const { canvas } = ctx;
      if (echo.width !== canvas.width || echo.height !== canvas.height) {
        echo.width = canvas.width;
        echo.height = canvas.height;
      }
      echoCtx.globalCompositeOperation = 'copy';
      echoCtx.drawImage(canvas, 0, 0);

      const frames = dt * 60;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, width, height);
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.rotate((0.004 + 0.012 * feel.snare) * Math.sin(clock * 0.21) * frames);
      const zoom = 1 + (0.009 + 0.03 * feel.kick + 0.03 * feel.drop) * frames;
      ctx.scale(zoom, zoom);
      ctx.globalAlpha = 0.955 ** frames;
      ctx.drawImage(echo, -width / 2, -height / 2, width, height);
      ctx.restore();
      // Fading alone stalls just above black, because colors are whole numbers. Taking a sliver
      // off every frame lets old light disappear completely.
      ctx.globalCompositeOperation = 'difference';
      ctx.fillStyle = 'rgb(2 2 2)';
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'source-over';

      const base = Math.min(width, height) * (0.2 + 0.07 * feel.kick - 0.09 * feel.tension);
      // Wander between sky blue and sunset, the long way round, skipping green.
      const hue = 285 + 90 * Math.sin(clock * 0.17) + 40 * feel.drop;
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.rotate(clock * 0.15);
      for (const [spin, tint, turn] of [
        [1, 0, 0],
        [-1, 55, Math.PI / 3],
      ]) {
        ctx.beginPath();
        const points = 180;
        for (let i = 0; i <= points; i++) {
          const angle = (i / points) * TAU;
          // Fold the wave so both ends meet and the ring closes.
          const fold = 1 - Math.abs((2 * i) / points - 1);
          const swell = wave[Math.floor(fold * (wave.length - 1))] * (0.35 + 0.35 * feel.energy);
          const petals = 0.12 * Math.sin(3 * angle + clock * 0.7 * spin);
          const radius = base * (1 + petals + swell);
          const at = spin * angle + turn;
          ctx.lineTo(radius * Math.cos(at) * 1.5, radius * Math.sin(at));
        }
        ctx.strokeStyle = hsl(hue + tint, 85, 66, 0.85);
        ctx.lineWidth = 2 + 4 * feel.kick;
        ctx.stroke();
      }
      ctx.restore();
    },
  };
}

/** Kicks throw petals, snares throw sparks, and a build-up pulls the whole flower tight. */
function kickBloom(): Scene {
  interface Petal {
    angle: number;
    radius: number;
    speed: number;
    life: number;
    hue: number;
    spark: boolean;
  }
  let petals: Petal[] = [];
  let lastKick = 0;
  let lastSnare = 0;
  return {
    name: 'Kick bloom',
    draw({ ctx, width, height, dt, clock, feel, bands }) {
      ctx.fillStyle = `rgb(16 15 29 / ${1 - 0.0006 ** dt})`;
      ctx.fillRect(0, 0, width, height);
      const reach = Math.min(width, height) / 2;
      // A ring that grows between frames can only mean a fresh hit.
      if (feel.kick > lastKick + 0.05) {
        const count = 12 + Math.round(16 * feel.energy);
        for (let i = 0; i < count; i++) {
          petals.push({
            angle: (i / count) * TAU + clock * 0.4,
            radius: reach * 0.22,
            speed: reach * (0.9 + 0.9 * feel.kick + 1.4 * feel.drop),
            life: 1,
            hue: 14 + 28 * (i % 2) + 300 * feel.drop,
            spark: false,
          });
        }
      }
      if (feel.snare > lastSnare + 0.05) {
        for (let i = 0; i < 40; i++) {
          petals.push({
            angle: Math.random() * TAU,
            radius: reach * 0.3,
            speed: reach * (1 + 1.6 * Math.random()),
            life: 0.7,
            hue: 190,
            spark: true,
          });
        }
      }
      lastKick = feel.kick;
      lastSnare = feel.snare;

      ctx.save();
      ctx.translate(width / 2, height / 2);
      for (const petal of petals) {
        petal.radius += petal.speed * dt;
        petal.speed *= 0.12 ** dt;
        petal.life -= dt * 0.9;
        petal.angle += dt * 0.25;
        const x = Math.cos(petal.angle) * petal.radius;
        const y = Math.sin(petal.angle) * petal.radius;
        ctx.fillStyle = hsl(petal.hue, 95, 70, Math.max(0, petal.life) * 0.8);
        ctx.beginPath();
        if (petal.spark) ctx.arc(x, y, 1.8, 0, TAU);
        else ctx.ellipse(x, y, reach * 0.09 * petal.life + 1, reach * 0.028, petal.angle, 0, TAU);
        ctx.fill();
      }
      petals = petals.filter((petal) => petal.life > 0);

      const core = reach * (0.2 + 0.1 * feel.kick - 0.1 * feel.tension);
      ctx.beginPath();
      for (let i = 0; i <= 2 * BANDS; i++) {
        // Repeat the spectrum around the circle, mirrored each time, to make a many-petalled core.
        const lap = (i * FOLDS) / (2 * BANDS);
        const mirrored = 1 - Math.abs(2 * (lap % 1) - 1);
        const band = bands[Math.floor(mirrored * (BANDS - 1))];
        const angle = (i / (2 * BANDS)) * TAU + clock * 0.4;
        const radius = core * (1 + 0.7 * band);
        ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      }
      ctx.fillStyle = hsl(250 + 60 * feel.tension, 50, 30 + 14 * feel.kick);
      ctx.strokeStyle = hsl(44, 100, 74);
      ctx.lineWidth = 2 + 3 * feel.tension;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    },
  };
}

export class Visualizer {
  readonly #scenes = [barsAndCaps(), slowTide(), kickBloom()];
  readonly #frequencies: Float32Array<ArrayBuffer>;
  readonly #wave: Float32Array<ArrayBuffer>;
  readonly #bands = new Float32Array(BANDS);
  #current = 0;
  #clock = 0;
  #last = performance.now();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly analyser: AnalyserNode,
  ) {
    this.#frequencies = new Float32Array(analyser.frequencyBinCount);
    this.#wave = new Float32Array(1024);
  }

  get sceneName(): string {
    return this.#scenes[this.#current].name;
  }

  nextScene(): void {
    this.#current = (this.#current + 1) % this.#scenes.length;
    const { ctx, width, height } = prepareCanvas(this.canvas, 1.5);
    ctx.clearRect(0, 0, width, height); // Scenes paint over their own past, not each other's.
  }

  draw(feel: Feel): void {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.#last) / 1000);
    this.#last = now;
    this.#clock += dt;
    this.analyser.getFloatFrequencyData(this.#frequencies);
    this.analyser.getFloatTimeDomainData(this.#wave);
    this.#measureBands();
    this.#scenes[this.#current].draw({
      ...prepareCanvas(this.canvas, 1.5),
      dt,
      clock: this.#clock,
      feel,
      bands: this.#bands,
      wave: this.#wave,
    });
  }

  /** Groups frequencies the way hearing does: evenly per octave, with a lift for the highs. */
  #measureBands(): void {
    const binHz = this.analyser.context.sampleRate / this.analyser.fftSize;
    for (let i = 0; i < BANDS; i++) {
      const from = 40 * 2 ** ((i / BANDS) * 8.2);
      const to = 40 * 2 ** (((i + 1) / BANDS) * 8.2);
      let loudest = -120;
      for (let bin = Math.floor(from / binHz); bin <= Math.floor(to / binHz); bin++) {
        loudest = Math.max(loudest, this.#frequencies[bin] ?? -120);
      }
      this.#bands[i] = Math.min(1, Math.max(0, (loudest + 82 + (i / BANDS) * 14) / 68));
    }
  }
}
