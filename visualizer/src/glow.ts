import { useProgram } from '../../src/engine/render/program';
import type { Feel } from '../../src/engine/timeline/beatClock';
import type { Scene } from './scenes';
import {
  DEVELOP,
  GAS,
  GROW,
  JOIN,
  NOISE,
  RIBBON,
  RIBBON_POINTS,
  RIBBON_VERTEX,
  SHRINK,
} from './shaders';
import { POINTS, ROWS, type WaveHistory } from './waveHistory';

const NOISE_SIZE = 64;
/** Gas is soft, so it is painted small. Its fine detail comes from averaging frames. */
const MOST_GAS_PIXELS = 720;
const BLOOM_LEVELS = 6;
const STRANDS = 64;
const RIBBONS = 3;

/** What the picture should express right now. Everything is already smoothed. */
export interface Mood extends Pick<Feel, 'drop' | 'tension' | 'energy'> {
  beat: number;
  sparkle: number;
}

interface Target {
  frame: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}
type Uniforms = ReturnType<typeof useProgram>;
interface Program {
  program: WebGLProgram;
  uniform: Uniforms;
}
type ProgramName = 'gas' | 'ribbon' | 'join' | 'shrink' | 'grow' | 'develop';
type Value = number | readonly number[] | { texture: WebGLTexture; volume?: boolean };

/** Paints nebulas and ribbons with real, unlimited light, then photographs them. */
export class Glow {
  readonly #gl: WebGL2RenderingContext;
  #programs!: Record<ProgramName, Program>;
  #noise!: WebGLTexture;
  #wave!: WebGLTexture;
  #targets: Target[] = [];
  #size = '';
  #frame = 0;
  #flow = 40;
  #clock = 0;
  #turn = 0;
  /** 1 paints every pixel. Falls on devices that cannot keep up. */
  #sharpness = 1;
  #slowness = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL 2 is not available');
    this.#gl = gl;
    this.#prepare();
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      this.#targets = [];
      this.#size = '';
      this.#prepare();
    });
  }

  draw(scene: BlendedScene, wave: WaveHistory, mood: Mood, dt: number): void {
    const gl = this.#gl;
    if (gl.isContextLost()) return;
    this.#keepUp(dt);
    this.#resize();
    this.#frame++;
    this.#clock += dt;
    this.#flow += dt * (0.55 + 1.6 * mood.energy + 2.2 * mood.drop);
    this.#turn += dt * (0.035 + 0.05 * mood.energy + 0.22 * mood.drop);

    gl.bindTexture(gl.TEXTURE_2D, this.#wave);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, POINTS, ROWS, gl.RED, gl.FLOAT, wave.data);

    // The camera drifts around the cloud, leans in through a build-up and falls back at the drop.
    const yaw = 0.5 * Math.sin(this.#turn);
    const pitch = 0.22 * Math.sin(this.#turn * 0.7 + 1);
    const roll = 0.14 * Math.sin(this.#turn * 0.45);
    const camera = rotation(yaw, pitch, roll);
    const away = 2.55 - 0.4 * mood.tension + 0.18 * mood.drop - 0.05 * mood.beat;
    const eye = [-camera[6] * away, -camera[7] * away, -camera[8] * away];

    const [gasA, gasB, ribbons, joined, ...blooms] = this.#targets;
    const [before, now] = this.#frame % 2 ? [gasA, gasB] : [gasB, gasA];
    this.#paint('gas', now, {
      uNoise: { texture: this.#noise, volume: true },
      uBefore: before,
      uFlow: this.#flow,
      uFrame: this.#frame,
      uPush: 1.6 * mood.drop + 0.5 * mood.energy,
      uFullness: scene.fullness + 0.05 * mood.drop,
      uStringy: scene.stringy,
      uFresh: this.#frame < 3 ? 1 : 1 - Math.exp(-dt / 0.09),
      uThin: scene.thin,
      uDense: scene.dense,
      uLamp: scene.lamp,
      uPlace: scene.place,
      uCamera: camera,
      uEye: eye,
    });

    gl.bindFramebuffer(gl.FRAMEBUFFER, ribbons.frame);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.#set('ribbon', ribbons, {
      uWave: { texture: this.#wave },
      uFlow: this.#flow,
      uHead: wave.head,
      uFraction: wave.fraction,
      uSwing: 0.55 + 0.35 * mood.energy + 0.3 * mood.beat + 0.35 * mood.drop,
      uSpread: 1 - 0.55 * mood.tension + 0.5 * mood.drop,
      uWidth: Math.max(1, Math.min(ribbons.width, ribbons.height) / 760),
      uCamera: camera,
      uEye: eye,
      uStart: scene.ribbonStart,
      uEnd: scene.ribbonEnd,
      uGlow: 0.6 + 0.25 * mood.energy + 0.45 * mood.beat + 0.5 * mood.drop,
    });
    gl.uniform1fv(this.#programs.ribbon.uniform('uFigure'), scene.figures);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * RIBBON_POINTS, STRANDS * RIBBONS);
    gl.disable(gl.BLEND);

    // Blur the ribbons alone first: that is the light they throw on the gas.
    this.#blur(ribbons, blooms, 0.7);
    this.#paint('join', joined, {
      uGas: now,
      uRibbons: ribbons,
      uAura: blooms[2],
      uClock: this.#clock,
      uBeat: mood.beat,
      uSparkle: mood.sparkle,
      uDensity: Math.max(1, Math.min(joined.width, joined.height) / 800),
      uDrift: [yaw * 0.9, -pitch * 0.9],
    });
    this.#blur(joined, blooms, 0.85);
    this.#paint('develop', null, {
      uScene: joined,
      uGlow: blooms[0],
      uClock: this.#clock,
      uBloom: 0.16 + 0.06 * mood.drop,
      uExposure: 1.5 * (1 - 0.3 * mood.tension) * (1 + 0.25 * mood.drop),
    });
  }

  /** Shrinks a picture step by step and adds the steps back up: a wide, smooth, cheap glow. */
  #blur(from: Target, levels: Target[], share: number): void {
    const gl = this.#gl;
    levels.forEach((level, i) => {
      const source = levels[i - 1] ?? from;
      this.#paint('shrink', level, {
        uPicture: source,
        uTexel: [1 / source.width, 1 / source.height],
        uTame: i === 0 ? 1 : 0,
      });
    });
    gl.enable(gl.BLEND);
    // Each level keeps most of itself, so the sum stays about as bright as the original.
    gl.blendColor(0, 0, 0, 1 - 0.5 * share);
    gl.blendFunc(gl.ONE, gl.CONSTANT_ALPHA);
    for (let i = levels.length - 1; i > 0; i--) {
      this.#paint('grow', levels[i - 1], {
        uPicture: levels[i],
        uTexel: [1 / levels[i].width, 1 / levels[i].height],
        uShare: 0.5 * share,
      });
    }
    gl.disable(gl.BLEND);
  }

  #set(
    name: ProgramName,
    { width, height }: { width: number; height: number },
    values: Record<string, Value>,
  ): void {
    const gl = this.#gl;
    const { program, uniform } = this.#programs[name];
    gl.useProgram(program);
    gl.viewport(0, 0, width, height);
    gl.uniform2f(uniform('uPixels'), width, height);
    let unit = 0;
    for (const [key, value] of Object.entries(values)) {
      const at = uniform(key);
      if (typeof value === 'number') gl.uniform1f(at, value);
      else if ('texture' in value) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(value.volume ? gl.TEXTURE_3D : gl.TEXTURE_2D, value.texture);
        gl.uniform1i(at, unit++);
      } else if (value.length === 2) gl.uniform2fv(at, value);
      else if (value.length === 3) gl.uniform3fv(at, value);
      else gl.uniformMatrix3fv(at, false, value);
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  #paint(name: ProgramName, target: Target | null, values: Record<string, Value>): void {
    const gl = this.#gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null);
    this.#set(name, target ?? this.canvas, values);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  #prepare(): void {
    const gl = this.#gl;
    if (
      !gl.getExtension('EXT_color_buffer_float') &&
      !gl.getExtension('EXT_color_buffer_half_float')
    ) {
      throw new Error('This graphics chip cannot paint with unlimited light');
    }
    const compile = (fragment: string, vertex?: string): Program => {
      const uniform = useProgram(gl, fragment, vertex);
      return { program: gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram, uniform };
    };
    this.#noise = this.#makeNoise(compile(NOISE));
    this.#wave = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.#wave);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, POINTS, ROWS);
    this.#smooth(gl.TEXTURE_2D);
    this.#programs = {
      gas: compile(GAS),
      ribbon: compile(RIBBON, RIBBON_VERTEX),
      join: compile(JOIN),
      shrink: compile(SHRINK),
      grow: compile(GROW),
      develop: compile(DEVELOP),
    };
  }

  #makeNoise({ uniform }: Program): WebGLTexture {
    const gl = this.#gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, texture);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.viewport(0, 0, NOISE_SIZE, NOISE_SIZE);
    gl.uniform1f(uniform('uSize'), NOISE_SIZE);
    for (let slice = 0; slice < NOISE_SIZE; slice++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, slice);
      gl.uniform1f(uniform('uSlice'), slice);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.deleteFramebuffer(frame);
    return texture;
  }

  #smooth(kind: number): void {
    const gl = this.#gl;
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  #resize(): void {
    const { canvas } = this;
    const scale = Math.min(devicePixelRatio || 1, 2) * this.#sharpness;
    const width = Math.max(2, Math.round(canvas.clientWidth * scale));
    const height = Math.max(2, Math.round(canvas.clientHeight * scale));
    const size = `${width}x${height}`;
    if (size === this.#size) return;
    this.#size = size;
    canvas.width = width;
    canvas.height = height;
    const gl = this.#gl;
    for (const { frame, texture } of this.#targets) {
      gl.deleteFramebuffer(frame);
      gl.deleteTexture(texture);
    }
    const make = (w: number, h: number): Target => {
      const target = {
        frame: gl.createFramebuffer(),
        texture: gl.createTexture(),
        width: Math.max(1, Math.round(w)),
        height: Math.max(1, Math.round(h)),
      };
      gl.bindTexture(gl.TEXTURE_2D, target.texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, target.width, target.height);
      this.#smooth(gl.TEXTURE_2D);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        target.texture,
        0,
      );
      return target;
    };
    const gas = Math.min(0.5, (MOST_GAS_PIXELS * this.#sharpness) / Math.max(width, height));
    this.#targets = [
      make(width * gas, height * gas),
      make(width * gas, height * gas),
      make(width, height),
      make(width, height),
      ...Array.from({ length: BLOOM_LEVELS }, (_, i) =>
        make(width / 2 ** (i + 1), height / 2 ** (i + 1)),
      ),
    ];
    this.#frame = 0;
  }

  /** Trades sharpness for smoothness on slower devices, a little at a time. */
  #keepUp(dt: number): void {
    this.#slowness += ((dt > 0.021 ? 1 : 0) - this.#slowness) * 0.02;
    if (this.#slowness < 0.6 || this.#sharpness <= 0.4) return;
    this.#sharpness = Math.max(0.4, this.#sharpness * 0.85);
    this.#slowness = 0;
  }
}

/** A scene, or anything on the way between two. */
export interface BlendedScene extends Omit<Scene, 'name' | 'figure'> {
  /** How much of each figure the ribbons draw. Adds up to 1. */
  figures: readonly number[];
}

export function blendScenes(from: BlendedScene, to: BlendedScene, share: number): BlendedScene {
  const mix = (a: number, b: number): number => a + (b - a) * share;
  const mixAll = <T extends readonly number[]>(a: T, b: T): T =>
    a.map((value, i) => mix(value, b[i])) as unknown as T;
  return {
    thin: mixAll(from.thin, to.thin),
    dense: mixAll(from.dense, to.dense),
    lamp: mixAll(from.lamp, to.lamp),
    place: mixAll(from.place, to.place),
    ribbonStart: mixAll(from.ribbonStart, to.ribbonStart),
    ribbonEnd: mixAll(from.ribbonEnd, to.ribbonEnd),
    fullness: mix(from.fullness, to.fullness),
    stringy: mix(from.stringy, to.stringy),
    figures: mixAll(from.figures, to.figures),
  };
}

export const toBlended = ({ name: _, figure, ...rest }: Scene): BlendedScene => ({
  ...rest,
  figures: [0, 1, 2, 3].map((i) => (i === figure ? 1 : 0)),
});

/** A camera turned by three angles, column by column. */
function rotation(yaw: number, pitch: number, roll: number): number[] {
  const [sy, cy, sp, cp, sr, cr] = [yaw, pitch, roll].flatMap((a) => [Math.sin(a), Math.cos(a)]);
  return [
    cy * cr + sy * sp * sr,
    cp * sr,
    -sy * cr + cy * sp * sr,
    -cy * sr + sy * sp * cr,
    cp * cr,
    sy * sr + cy * sp * cr,
    sy * cp,
    -sp,
    cy * cp,
  ];
}
