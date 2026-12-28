import type { SongAnalysis } from '../engine/audio/types';
import type { Production } from '../engine/render/editPainter';
import { sourceTimeAt, type Shot } from '../engine/timeline/frame';
import { feelAt } from '../engine/timeline/beatClock';
import { prepareCanvas } from './canvas';
import { COLORS } from './palette';

/** Share of the height given to the music. Pictures get the rest. */
const MUSIC = 0.4;
const GAP = 1.5;

/**
 * The whole edit at a glance: the music on top, and under it every shot as a strip of film, as
 * wide as it is long. You can see that the cuts sit on the beats, and where each moment lands.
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
      // Pictures side by side in their own shape, each from the instant it stands over.
      const count = Math.max(1, Math.round(w / ((clip.width / clip.height) * h)));
      const cell = w / count;
      const scale = Math.max(cell / clip.width, h / clip.height);
      const [cw, ch] = [clip.width * scale, clip.height * scale];
      for (let i = 0; i < count; i++) {
        const at = shot.start + ((i + 0.5) / count) * (shot.end - shot.start);
        const picture = clip.frameAt(clip.isPhoto ? 0 : sourceTimeAt(shot, at));
        const left = x + i * cell;
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, cell + 0.5, h);
        ctx.clip();
        const [px, py] = [left + (cell - cw) / 2, top + (h - ch) / 2];
        ctx.drawImage(picture as CanvasImageSource, px, py, cw, ch);
        ctx.restore();
      }
    }
    ctx.restore();
    if (!shot.lands || !isPinned(shot)) continue;
    // A line through the film marks the beat where a pinned moment lands.
    const at = toX(shot.lands.at);
    ctx.fillStyle = 'rgb(0 0 0 / 0.5)';
    ctx.fillRect(at - 2, top, 4, height - top);
    ctx.fillStyle = COLORS.ink;
    ctx.fillRect(at - 1, top, 2, height - top);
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
  ctx.fillStyle = COLORS.ridge;
  ctx.fill();

  for (const hit of song.hits) {
    if (hit.time < start - 1e-3 || hit.time > end) continue;
    const x = ((hit.time - start) / (end - start)) * width;
    const level = levelAt(x);
    ctx.fillStyle = COLORS[hit.kind];
    if (hit.kind === 'kick') ctx.fillRect(x - 0.75, floor - level, 1.5, level);
    else if (hit.kind === 'snare') ctx.fillRect(x - 0.5, floor - level * 0.5, 1, level * 0.5);
  }
  for (const drop of song.drops) {
    if (drop.time < start || drop.time > end) continue;
    const x = ((drop.time - start) / (end - start)) * width;
    ctx.fillStyle = COLORS.drop;
    ctx.fillRect(x - 1, 0, 2, height);
    ctx.font = "600 12px 'Archivo Variable', sans-serif";
    ctx.textAlign = 'right';
    ctx.fillText('Drop', x - 7, 11);
  }
}
