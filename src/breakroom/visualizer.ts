/**
 * The break-room project: a love letter to the visualizers media players used to have. Glowing gas
 * clouds drift through space, swell with the bass, and bloom when the song drops. Everything eases
 * in and out, so a beat that is slightly off still looks like weather and not like a mistake.
 */
import type { Feel } from '../engine/timeline/beatClock';
import { useProgram } from '../engine/render/program';

type Color = [number, number, number];
interface Scene {
  name: string;
  /** Thin gas, dense gas, and the glow of its hottest parts. */
  colors: [Color, Color, Color];
  /** 0 billows, 1 hangs in tall curtains, 2 winds around the middle. */
  shape: 0 | 1 | 2;
}
const SCENES: Scene[] = [
  {
    name: 'Rose nebula',
    colors: [
      [0.16, 0.2, 0.62],
      [0.86, 0.2, 0.5],
      [1, 0.72, 0.5],
    ],
    shape: 0,
  },
  {
    name: 'Northern veil',
    colors: [
      [0.22, 0.12, 0.55],
      [0.05, 0.6, 0.58],
      [0.66, 1, 0.74],
    ],
    shape: 1,
  },
  {
    name: 'Ember spiral',
    colors: [
      [0.3, 0.1, 0.5],
      [0.88, 0.3, 0.14],
      [1, 0.86, 0.5],
    ],
    shape: 2,
  },
];

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uPixels;
uniform float uFlow;    // Moves on faster when the music is lively.
uniform float uClock;
uniform float uBass;
uniform float uSparkle;
uniform float uBloom;
uniform float uTension;
uniform vec3 uColors[3];
uniform int uShape;
out vec4 color;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// Layers of finer and finer noise. The turn between layers hides the grid.
float cloud(vec2 p) {
  float sum = 0.0;
  float size = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += size * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    size *= 0.5;
  }
  return sum;
}
float stars(vec2 p, float rarity) {
  vec2 cell = floor(p);
  float pick = hash(cell);
  if (pick < rarity) return 0.0;
  vec2 place = vec2(hash(cell + 3.1), hash(cell + 9.7)) * 0.6 + 0.2;
  float twinkle = 0.65 + 0.35 * sin(uClock * (1.0 + 3.0 * pick) + pick * 900.0);
  float d = length(fract(p) - place);
  return twinkle * (0.0016 / (d * d + 0.0016)) * smoothstep(0.35, 0.0, d);
}

void main() {
  vec2 view = (gl_FragCoord.xy - 0.5 * uPixels) / uPixels.y;
  // Swelling with the bass, and drawing breath through a build-up.
  vec2 p = view * (1.0 - 0.07 * uBass - 0.12 * uBloom + 0.12 * uTension);
  float r = length(p);
  vec2 q = p * 2.1;
  if (uShape == 1) q = vec2(p.x * 3.4 + 0.5 * sin(p.y * 2.0 + uFlow * 0.5), p.y * 0.8);
  if (uShape == 2) {
    float turn = 1.5 / (r + 0.35) + uFlow * 0.16;
    q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p * 2.6;
  }

  // Clouds pushed around by other clouds: this is what makes it look like gas.
  float t = uFlow * 0.11;
  vec2 push = vec2(cloud(q + t), cloud(q + vec2(5.2, 1.3) - t));
  vec2 drag = vec2(cloud(q + 2.6 * push + vec2(1.7, 9.2) + 0.7 * t),
                   cloud(q + 2.6 * push + vec2(8.3, 2.8) - 0.5 * t));
  float gas = cloud(q + 2.8 * drag);
  float dense = smoothstep(0.3, 0.78, gas + 0.1 * uBass);
  float hot = smoothstep(0.5, 0.8, drag.x * 0.6 + gas * 0.55 + 0.08 * uBass);
  float dust = smoothstep(0.42, 0.68, cloud(q * 1.7 + 3.0 * push.yx - t));

  float reach = uShape == 1 ? smoothstep(0.75, 0.0, abs(p.y + 0.05)) : smoothstep(1.15, 0.1, r);
  vec3 light = mix(uColors[0], uColors[1], smoothstep(0.35, 0.7, drag.y + 0.15 * dense));
  vec3 result = vec3(0.012, 0.012, 0.035);
  result += light * dense * (0.35 + 0.65 * reach) * (0.75 + 0.45 * uBass);
  result += uColors[2] * hot * hot * reach * (0.55 + 0.6 * uBass + 0.5 * uBloom);
  result *= 1.0 - 0.6 * dust * (1.0 - hot);
  // A soft heart of light, brightest at the drop.
  // Its edges take the gas color: a pale glow over black looks like mud.
  if (uShape != 1) {
    result += mix(uColors[1], uColors[2], exp(-r * r * 40.0)) * exp(-r * r * 12.0) *
      (0.1 + 0.2 * uBass);
  }
  result += uColors[1] * exp(-r * r * 2.6) * 0.45 * uBloom;

  float sky = stars(view * 16.0 + uFlow * 0.02, 0.8) + 0.6 * stars(view * 34.0 + uFlow * 0.03, 0.82);
  result += vec3(0.85, 0.9, 1.0) * sky * (1.0 - 0.7 * dense) * (0.7 + 0.9 * uSparkle);

  result = 1.0 - exp(-1.35 * result);
  // A trace of noise stops wide gradients from banding.
  color = vec4(result + (hash(gl_FragCoord.xy + uClock) - 0.5) / 160.0, 1.0);
}`;

/** Clouds are soft, so painting fewer pixels is invisible and keeps phones cool. */
const SHARPNESS = 0.75;

export class Visualizer {
  readonly #gl: WebGL2RenderingContext | null;
  readonly #frequencies: Float32Array<ArrayBuffer>;
  #uniform: ReturnType<typeof useProgram> | null = null;
  #scene = 0;
  #clock = 0;
  #flow = 0;
  #bass = 0;
  #sparkle = 0;
  #last = performance.now();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly analyser: AnalyserNode,
  ) {
    this.#frequencies = new Float32Array(analyser.frequencyBinCount);
    this.#gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.#uniform = null;
    });
  }

  get sceneName(): string {
    return SCENES[this.#scene].name;
  }

  nextScene(): void {
    this.#scene = (this.#scene + 1) % SCENES.length;
  }

  draw(feel: Feel): void {
    const gl = this.#gl;
    if (!gl || gl.isContextLost()) return;
    this.#uniform ??= useProgram(gl, FRAGMENT);
    const uniform = this.#uniform;

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.#last) / 1000);
    this.#last = now;
    this.#clock += dt;
    this.#flow += dt * (0.12 + 1.1 * feel.energy + 1.6 * feel.drop);
    this.analyser.getFloatFrequencyData(this.#frequencies);
    this.#bass = ease(this.#bass, 0.5 * feel.kick + 0.6 * this.#loudness(35, 160), dt);
    this.#sparkle = ease(this.#sparkle, this.#loudness(5000, 11000) + 0.5 * feel.snare, dt);

    const { canvas } = this;
    const scale = Math.min(devicePixelRatio || 1, 1.5) * SHARPNESS;
    const width = Math.max(1, Math.round(canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const { colors, shape } = SCENES[this.#scene];
    gl.viewport(0, 0, width, height);
    gl.uniform2f(uniform('uPixels'), width, height);
    gl.uniform1f(uniform('uFlow'), this.#flow);
    gl.uniform1f(uniform('uClock'), this.#clock);
    gl.uniform1f(uniform('uBass'), this.#bass);
    gl.uniform1f(uniform('uSparkle'), this.#sparkle);
    gl.uniform1f(uniform('uBloom'), feel.drop);
    gl.uniform1f(uniform('uTension'), feel.tension);
    gl.uniform3fv(uniform('uColors'), colors.flat());
    gl.uniform1i(uniform('uShape'), shape);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Average loudness between two pitches, 0..1. */
  #loudness(fromHz: number, toHz: number): number {
    const binHz = this.analyser.context.sampleRate / this.analyser.fftSize;
    const from = Math.floor(fromHz / binHz);
    const to = Math.ceil(toHz / binHz);
    let sum = 0;
    // The analyser reports silence as -Infinity.
    for (let bin = from; bin <= to; bin++) sum += Math.max(-100, this.#frequencies[bin]);
    return Math.min(1, Math.max(0, (sum / (to - from + 1) + 85) / 60));
  }
}

/** Rises quickly and sinks slowly, like something with weight. */
const ease = (current: number, target: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-dt / (target > current ? 0.07 : 0.4)));
