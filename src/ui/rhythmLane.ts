import type { SongAnalysis } from '../engine/audio/types';
import { lastAtOrBefore } from '../engine/timeline/beatClock';
import { prepareCanvas } from './canvas';
import { COLORS } from './palette';

const SECONDS_SHOWN = 8;
/** "Now" sits left of centre, because what is coming matters more than what has gone. */
const NOW = 0.3;

/**
 * The song scrolling past a fixed "now" line. Every hit is told apart by height as well as by
 * brightness: tall lines are heavy hits, short ones are snaps, ticks are steady beats.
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
    // The build-up brightens towards the drop.
    const rising = ctx.createLinearGradient(from, 0, to, 0);
    rising.addColorStop(0, `${COLORS.drop}00`);
    rising.addColorStop(1, `${COLORS.drop}40`);
    ctx.fillStyle = rising;
    ctx.fillRect(from, 0, to - from, height);
    ctx.fillStyle = COLORS.drop;
    ctx.fillRect(to - 1, 0, 2, height);
  }

  const first = Math.max(0, lastAtOrBefore(song.hits, start));
  for (let i = first; i < song.hits.length && song.hits[i].time <= end; i++) {
    const hit = song.hits[i];
    const x = toX(hit.time);
    const since = time - hit.time;
    const glow = since >= 0 ? Math.exp(-since / 0.15) : 0;
    ctx.globalAlpha = since > 0.02 ? 0.35 + 0.65 * glow : 1;
    ctx.fillStyle = COLORS[hit.kind];
    const share = { kick: 0.3 + 0.12 * hit.strength, snare: 0.17, pulse: 0.05 }[hit.kind];
    const half = (share + 0.05 * glow) * height;
    const wide = hit.kind === 'kick' ? 2 : 1.5;
    ctx.fillRect(x - wide / 2, middle - half, wide, half * 2);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = COLORS.ink;
  ctx.fillRect(NOW * width - 0.5, 0, 1, height);
}
