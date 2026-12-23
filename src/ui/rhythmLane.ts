import type { SongAnalysis } from '../engine/audio/types';
import { lastAtOrBefore } from '../engine/timeline/beatClock';
import { prepareCanvas } from './canvas';
import { COLORS } from './palette';

const SECONDS_SHOWN = 8;
/** "Now" sits left of centre, because what is coming matters more than what has gone. */
const NOW = 0.3;

/**
 * The song scrolling past a fixed "now" line. Every hit has its own shape as well as its own
 * color: tall bars are heavy hits, diamonds are snaps, dots are steady beats.
 */
export function drawRhythmLane(canvas: HTMLCanvasElement, song: SongAnalysis, time: number): void {
  const { ctx, width, height } = prepareCanvas(canvas);
  ctx.clearRect(0, 0, width, height);
  const middle = height / 2;
  const start = time - NOW * SECONDS_SHOWN;
  const end = start + SECONDS_SHOWN;
  const toX = (at: number): number => ((at - start) / SECONDS_SHOWN) * width;

  for (const drop of song.drops) {
    if (drop.time < start || drop.buildUpStart > end) continue;
    const from = toX(drop.buildUpStart);
    const to = toX(drop.time);
    // The build-up is a wedge that opens towards the drop.
    const rising = ctx.createLinearGradient(from, 0, to, 0);
    rising.addColorStop(0, `${COLORS.drop}00`);
    rising.addColorStop(1, `${COLORS.drop}66`);
    ctx.fillStyle = rising;
    ctx.beginPath();
    ctx.moveTo(from, middle);
    ctx.lineTo(to, 0);
    ctx.lineTo(to, height);
    ctx.fill();
    ctx.fillStyle = COLORS.drop;
    ctx.fillRect(to - 1.5, 0, 3, height);
  }

  const first = Math.max(0, lastAtOrBefore(song.hits, start));
  for (let i = first; i < song.hits.length && song.hits[i].time <= end; i++) {
    const hit = song.hits[i];
    const x = toX(hit.time);
    const since = time - hit.time;
    const glow = since >= 0 ? Math.exp(-since / 0.15) : 0;
    ctx.globalAlpha = since > 0.02 ? 0.35 + 0.65 * glow : 1;
    ctx.fillStyle = COLORS[hit.kind];
    ctx.beginPath();
    if (hit.kind === 'kick') {
      const half = (0.18 + 0.2 * hit.strength + 0.08 * glow) * height;
      ctx.roundRect(x - 4 - glow, middle - half, 8 + 2 * glow, half * 2, 4);
    } else if (hit.kind === 'snare') {
      const size = (0.09 + 0.08 * hit.strength + 0.05 * glow) * height;
      ctx.moveTo(x, middle - size);
      ctx.lineTo(x + size * 0.8, middle);
      ctx.lineTo(x, middle + size);
      ctx.lineTo(x - size * 0.8, middle);
    } else {
      ctx.arc(x, middle, 3 + 3 * glow, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = COLORS.ink;
  ctx.fillRect(NOW * width - 1, 0, 2, height);
}
