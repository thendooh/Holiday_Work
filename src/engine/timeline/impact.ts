import type { SongAnalysis } from '../audio/types';
import { feelAt, lastAtOrBefore } from './beatClock';
import type { Camera } from './camera';

/** How much of each effect to use, 0..1. */
export interface ImpactSettings {
  shake: number;
  pump: number;
  flash: number;
  rgb: number;
  /** Caps everything at levels that flatter real footage and real faces. */
  keepTasteful: boolean;
}
export const TASTEFUL: ImpactSettings = {
  shake: 1,
  pump: 1,
  flash: 1,
  rgb: 0,
  keepTasteful: true,
};

export interface Impact {
  camera: Camera;
  /** Strength of the warm film flash, 0..1. */
  flash: number;
  /** Distance the red and blue pictures part, in frame heights. */
  rgb: number;
}

/** The most each effect may do with "Keep it tasteful" on. */
const LIMIT = { shake: 0.011, twist: 0.007, pump: 0.035, flash: 0.36, rgb: 0.0035 };
const WILD = 2.2;

/** Shake, zoom pump, flash and color split at one instant, all driven by the song. */
export function impactAt(song: SongAnalysis, time: number, settings: ImpactSettings): Impact {
  const feel = feelAt(song, time);
  const scale = settings.keepTasteful ? 1 : WILD;
  // Quiet passages stay calm even when a soft kick plays.
  const force = Math.min(1, feel.kick * feel.energy ** 2 * 0.65 + feel.drop * feel.kick * 0.6);

  // A decaying wobble measured from the hit itself. Each hit pushes in a new direction.
  const hit = song.hits[lastAtOrBefore(song.hits, time)];
  const since = hit ? time - hit.time : 0;
  const direction = (hit?.beatIndex ?? 0) * 2.4;
  const wobble = Math.cos(since * 2 * Math.PI * 9) * force * settings.shake * scale;
  return {
    camera: {
      x: Math.cos(direction) * wobble * LIMIT.shake + 0,
      y: Math.sin(direction) * wobble * LIMIT.shake + 0,
      angle: Math.sin(direction * 1.7) * wobble * LIMIT.twist + 0,
      zoom: 1 + force * settings.pump * scale * LIMIT.pump,
    },
    // Only drops flash. Flashing on every kick would strobe, which is unsafe for some viewers.
    flash: Math.min(1, feel.drop ** 2 * settings.flash * scale * LIMIT.flash),
    rgb: Math.max(feel.snare * feel.energy ** 2, feel.drop) * settings.rgb * scale * LIMIT.rgb,
  };
}
