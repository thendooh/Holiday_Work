import type { Camera } from '../timeline/camera';
import type { Frame, Layer } from '../timeline/frame';
import type { Picture } from './clipSource';
import { fitClip } from './fit';
import { useProgram } from './program';
import { FRAGMENT } from './shaders';

const UNIFORMS = [
  'uPixels',
  'uSize',
  'uFrom',
  'uTo',
  'uSamples',
  'uDetail',
  'uOpacity',
  'uFlash',
  'uRgb',
] as const;

type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

const MOST_SAMPLES = 40;

/** Paints frames onto a canvas using the graphics chip. */
export class Renderer {
  readonly #gl: WebGL2RenderingContext;
  #uniforms!: Uniforms;
  #textures = new Map<object, WebGLTexture>();
  #lost = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) throw new Error('WebGL 2 is not available');
    this.#gl = gl;
    // Phones reclaim the graphics chip from pages in the background. Pick up where we left off.
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.#lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.#textures.clear();
      this.#setUp();
      this.#lost = false;
    });
    this.#setUp();
  }

  resize(width: number, height: number): void {
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
  }

  render(frame: Frame, pictureFor: (layer: Layer) => Picture | undefined): void {
    if (this.#lost) return;
    const gl = this.#gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const layer of frame.layers) {
      const picture = pictureFor(layer);
      if (picture) this.#paint(layer, picture, frame);
    }
  }

  /** Waits until the picture is really there. Reading a pixel is the only way that always works. */
  finish(): void {
    const gl = this.#gl;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** Gives the graphics chip back. The renderer cannot be used after this. */
  dispose(): void {
    this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** Frees graphics memory held for clips that are no longer in use. */
  forgetClips(): void {
    for (const texture of this.#textures.values()) this.#gl.deleteTexture(texture);
    this.#textures.clear();
  }

  #paint(layer: Layer, clip: Picture, { flash, rgb }: Frame): void {
    const gl = this.#gl;
    const u = this.#uniforms;
    const { width, height } = this.canvas;
    const size = fitClip(clip, width / height);
    this.#loadPicture(clip);

    gl.uniform2f(u.uPixels, width, height);
    gl.uniform2f(u.uSize, size.width, size.height);
    gl.uniform4f(u.uFrom, ...packed(layer.from));
    gl.uniform4f(u.uTo, ...packed(layer.to));
    const { samples, gap } = blurFor(layer, width, height);
    gl.uniform1i(u.uSamples, samples);
    const texelsPerPixel = clip.height / (size.height * height * layer.to.zoom);
    // Between widely spaced samples, a softer copy hides the steps.
    const softness = Math.max(1, gap / 3);
    gl.uniform1f(u.uDetail, Math.max(0, Math.log2(texelsPerPixel * softness)));
    gl.uniform1f(u.uOpacity, layer.opacity);
    gl.uniform1f(u.uFlash, flash);
    gl.uniform1f(u.uRgb, rgb);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  #loadPicture({ key, image, isStill }: Picture): void {
    const gl = this.#gl;
    let texture = this.#textures.get(key);
    if (texture) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      if (isStill) return; // Already loaded, and it never changes.
    } else {
      texture = gl.createTexture();
      this.#textures.set(key, texture);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  #setUp(): void {
    const gl = this.#gl;
    const uniform = useProgram(gl, FRAGMENT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 1);
    this.#uniforms = Object.fromEntries(UNIFORMS.map((name) => [name, uniform(name)])) as Uniforms;
  }
}

const packed = ({ x, y, zoom, angle }: Camera): [number, number, number, number] => [
  x,
  y,
  Math.log(zoom),
  angle,
];

/** Spends effort only where it shows: long smears need many samples, and a still picture one. */
function blurFor(
  { from, to }: Layer,
  width: number,
  height: number,
): { samples: number; gap: number } {
  const aspect = width / height;
  const corner = Math.hypot(aspect, 1) / 2;
  const smear =
    Math.hypot((to.x - from.x) * aspect, to.y - from.y) * Math.max(from.zoom, to.zoom) +
    corner * (Math.abs(Math.log(to.zoom / from.zoom)) + Math.abs(to.angle - from.angle));
  const needed = Math.ceil((smear * height) / 5);

  const samples = Math.min(MOST_SAMPLES, Math.max(1, needed));
  return { samples, gap: (smear * height) / samples };
}
