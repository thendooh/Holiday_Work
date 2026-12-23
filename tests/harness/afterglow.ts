/** Runs inside the browser: photographs one Afterglow scene, with a made-up sound. */
import { blendScenes, Glow, toBlended, type Mood } from '../../visualizer/src/glow';
import { SCENES } from '../../visualizer/src/scenes';
import { WaveHistory } from '../../visualizer/src/waveHistory';

const CALM: Mood = { beat: 0.35, sparkle: 0.3, energy: 0.6, drop: 0, tension: 0 };

export function photograph(
  index: number,
  { frames = 14, melt = 0, mood = {} as Partial<Mood> } = {},
): void {
  document.body.style.cssText = 'margin:0;background:#000';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100vw;height:100vh';
  document.body.replaceChildren(canvas);
  const glow = new Glow(canvas);
  const wave = new WaveHistory();
  const sound = new Float32Array(2048);
  const next = SCENES[(index + 1) % SCENES.length];
  const scene = blendScenes(toBlended(SCENES[index]), toBlended(next), melt);
  // Fill the ribbons with a second of sound before taking the picture.
  for (let step = 0; step < 70 + frames; step++) {
    const t = step / 60;
    for (let i = 0; i < sound.length; i++) {
      const u = i / sound.length;
      sound[i] =
        0.3 * Math.sin(u * 23 + t * 3) * (0.7 + 0.3 * Math.sin(t * 9)) +
        0.16 * Math.sin(u * 61 - t * 5) +
        0.07 * Math.sin(u * 143 + t * 11);
    }
    wave.push(sound, 1 / 60);
    if (step >= 70) glow.draw(scene, wave, { ...CALM, ...mood }, 1 / 60);
  }
}
