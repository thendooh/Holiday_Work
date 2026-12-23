import { prepareCanvas } from './canvas';
import { COLORS } from './palette';

/**
 * The picture on the first screen: a song drawn as one line that builds, breaks and drops, with
 * the cuts it would get underneath. It explains the product before a word is read.
 */
export function drawOverture(canvas: HTMLCanvasElement): void {
  const { ctx, width, height } = prepareCanvas(canvas);
  ctx.clearRect(0, 0, width, height);
  const drop = 0.56;
  const floor = height * 0.72;
  // Loudness across the song: a calm start, a climb, a held breath, then everything.
  const level = (u: number): number => {
    if (u < 0.3) return 0.18 + 0.05 * Math.sin((0.3 - u) * 42);
    if (u < drop - 0.03) return 0.18 + 0.42 * ((u - 0.3) / (drop - 0.33)) ** 1.7;
    if (u < drop) return 0.08;
    return 0.86 - 0.28 * (u - drop) + 0.05 * Math.sin(u * 60);
  };
  const beat = 1 / 64;
  ctx.fillStyle = '#36383b';
  ctx.beginPath();
  ctx.moveTo(0, floor);
  for (let x = 0; x <= width; x++) ctx.lineTo(x, floor - level(x / width) * floor);
  ctx.lineTo(width, floor);
  ctx.fill();
  for (let i = 0; i < 64; i++) {
    const u = i * beat;
    const isLoud = u >= drop;
    if (!isLoud && i % 4) continue;
    const isKick = i % 2 === 0;
    const tall = level(u) * floor * (isKick ? 1 : 0.55);
    ctx.fillStyle = isLoud ? (isKick ? COLORS.kick : COLORS.snare) : COLORS.pulse;
    ctx.fillRect(u * width, floor - tall, isKick ? 3 : 2, tall);
  }
  ctx.fillStyle = COLORS.drop;
  ctx.fillRect(drop * width - 2, 0, 4, height);
  // The cuts: long when it is calm, quick after the drop.
  const cuts = [0, 0.17, 0.32, 0.42, 0.49, drop, 0.6, 0.64, 0.68, 0.72, 0.8, 0.84, 0.88, 0.92, 1];
  cuts.slice(1).forEach((end, i) => {
    const shade = 34 + ((i * 37) % 30);
    ctx.fillStyle = `hsl(210 3% ${shade}%)`;
    ctx.fillRect(cuts[i] * width, floor + 6, (end - cuts[i]) * width - 3, height - floor - 6);
  });
}
