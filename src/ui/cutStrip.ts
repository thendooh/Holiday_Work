import type { SongAnalysis } from '../engine/audio/types';
import type { Production } from '../engine/render/editPainter';
import type { Shot } from '../engine/timeline/frame';
import { feelAt } from '../engine/timeline/beatClock';
import { prepareCanvas } from './canvas';
import { COLORS } from './palette';

/** Share of the height given to the music. Pictures get the rest. */
const MUSIC = 0.44;
const GAP = 2;

/**
 * The whole edit at a glance: the music on top, and under it every shot as a picture as wide as it
 * is long. You can see that the cuts sit on the beats, and where each moment lands.
 */
export function drawCutStrip(
  canvas: HTMLCanvasElement,
  { song, edit, clips }: Production,
  range: { start: number; end: number },
  isPinned: (shot: Shot) => boolean,
): void {
  const { ctx, width, height } = prepareCanvas(canvas);
  ctx.clearRect(0, 0, width, height);
  const toX = (time: number): number => ((time - range.start) / (range.end - range.start)) * width;
  const top = height * MUSIC;
  drawMusic(ctx, song, range, width, top);

  for (const shot of edit.shots) {
    const clip = clips[shot.clip];
    const x = toX(shot.start);
    const w = Math.max(1, toX(shot.end) - x - GAP);
    const h = height - top;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, top, w, h);
    ctx.clip();
    if (clip) {
      const scale = Math.max(w / clip.width, h / clip.height);
      const [cw, ch] = [clip.width * scale, clip.height * scale];
      const picture = clip.frameAt(shot.lands?.source ?? 0) as CanvasImageSource;
      ctx.drawImage(picture, x + (w - cw) / 2, top + (h - ch) / 2, cw, ch);
    }
    ctx.restore();
    if (!shot.lands) continue;
    // A notch marks the beat where the shot's moment lands. Pinned ones are solid.
    const at = toX(shot.lands.at);
    ctx.beginPath();
    ctx.moveTo(at - 5, top);
    ctx.lineTo(at + 5, top);
    ctx.lineTo(at, top + 8);
    ctx.closePath();
    ctx.fillStyle = isPinned(shot) ? COLORS.ink : 'rgb(20 21 22 / 0.75)';
    ctx.fill();
  }
}

/** Loudness as a ridge, with a mark for each hit. */
function drawMusic(
  ctx: CanvasRenderingContext2D,
  song: SongAnalysis,
  { start, end }: { start: number; end: number },
  width: number,
  height: number,
): void {
  const floor = height - 6;
  const levelAt = (x: number): number => {
    const { energy, tension } = feelAt(song, start + (x / width) * (end - start));
    return 3 + (0.08 + 0.85 * energy ** 1.5 + 0.12 * tension) * (floor - 6);
  };
  ctx.beginPath();
  ctx.moveTo(0, floor);
  for (let x = 0; x <= width; x += 2) ctx.lineTo(x, floor - levelAt(x));
  ctx.lineTo(width, floor);
  ctx.fillStyle = '#3b3d40';
  ctx.fill();

  for (const hit of song.hits) {
    if (hit.time < start - 1e-3 || hit.time > end) continue;
    const x = ((hit.time - start) / (end - start)) * width;
    const level = levelAt(x);
    ctx.fillStyle = COLORS[hit.kind];
    if (hit.kind === 'kick') ctx.fillRect(x - 1, floor - level, 2.5, level);
    else if (hit.kind === 'snare') ctx.fillRect(x - 0.75, floor - level * 0.55, 1.5, level * 0.55);
  }
  for (const drop of song.drops) {
    if (drop.time < start || drop.time > end) continue;
    const x = ((drop.time - start) / (end - start)) * width;
    ctx.fillStyle = COLORS.drop;
    ctx.fillRect(x - 1.5, 0, 3, height);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 10, 5);
    ctx.lineTo(x, 10);
    ctx.fill();
  }
}
