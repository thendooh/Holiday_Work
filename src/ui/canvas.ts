/** Matches a canvas to its on-screen size and returns a context measured in CSS pixels. */
export function prepareCanvas(
  canvas: HTMLCanvasElement,
  maxDensity = 2,
): { ctx: CanvasRenderingContext2D; width: number; height: number } {
  const density = Math.min(devicePixelRatio || 1, maxDensity);
  const { clientWidth: width, clientHeight: height } = canvas;
  const pixelWidth = Math.round(width * density);
  const pixelHeight = Math.round(height * density);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(density, 0, 0, density, 0, 0);
  return { ctx, width, height };
}
