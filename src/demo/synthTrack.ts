/**
 * A tiny drum machine and synth. It renders songs whose every beat, kick, snare and drop is known
 * exactly, which makes it both the soundtrack for Demo Mode and the ground truth for the tests.
 */

/** One bar of sixteenth notes, e.g. `x...x...x...x...`. `x` plays, `o` plays softly. */
export type Pattern = string;

export interface Section {
  bars: number;
  kick?: Pattern;
  snare?: Pattern;
  hat?: Pattern;
  bass?: Pattern;
  /** Sustained chord level, 0..1. */
  pad?: number;
  /** Plucked melody level, 0..1. */
  lead?: number;
  /** Rising noise sweep across the section. */
  riser?: boolean;
  /** Snare roll that doubles in speed towards the end of the section. */
  roll?: boolean;
  /** Marks the start of this section as a drop in the ground truth. */
  drop?: boolean;
}

export interface TrackSpec {
  bpm: number;
  sections: Section[];
  sampleRate?: number;
  /** Silence before the first beat, in seconds. */
  offset?: number;
  /** Peak tempo wander as a fraction, e.g. 0.02 for a loose live drummer. */
  drift?: number;
  /** Delay on every second sixteenth, as a fraction of a sixteenth. */
  swing?: number;
  /** Level of background hiss. */
  noise?: number;
  seed?: number;
}

export interface TrackTruth {
  bpm: number;
  beats: number[];
  downbeats: number[];
  kicks: number[];
  snares: number[];
  /** Soft snares inside build-up rolls. Hearing them as snares or as plain beats are both fair. */
  rolls: number[];
  drops: number[];
}

export interface RenderedTrack {
  samples: Float32Array;
  sampleRate: number;
  duration: number;
  truth: TrackTruth;
}

/** Small seeded generator (mulberry32), so every render is reproducible. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STEPS_PER_BAR = 16;
const TAU = Math.PI * 2;
/** Am - F - C - G, as root frequencies in Hz. */
const ROOTS = [55, 43.65, 65.41, 49];
const MINOR = [1, 1.2, 1.5];
const MAJOR = [1, 1.25, 1.5];
const MELODY = [4, 6, 8, 6, 5, 6, 9.6, 8];

export function renderTrack(spec: TrackSpec): RenderedTrack {
  const sampleRate = spec.sampleRate ?? 22050;
  const random = seededRandom(spec.seed ?? 1);
  const totalBars = spec.sections.reduce((sum, section) => sum + section.bars, 0);
  const totalSteps = totalBars * STEPS_PER_BAR;

  // Step times come from integrating the (possibly wandering) tempo.
  const stepTimes = new Float64Array(totalSteps + 1);
  stepTimes[0] = spec.offset ?? 0;
  for (let step = 0; step < totalSteps; step++) {
    const wander = 1 + (spec.drift ?? 0) * Math.sin((TAU * step) / (STEPS_PER_BAR * 12));
    stepTimes[step + 1] = stepTimes[step] + 60 / (spec.bpm * wander) / 4;
  }
  const timeOf = (step: number): number => {
    const swung = step % 2 === 1 ? (spec.swing ?? 0) : 0;
    return stepTimes[step] + swung * (stepTimes[step + 1] - stepTimes[step]);
  };

  const duration = stepTimes[totalSteps] + 0.5;
  const out = new Float32Array(Math.ceil(duration * sampleRate));
  const truth: TrackTruth = {
    bpm: spec.bpm,
    beats: [],
    downbeats: [],
    kicks: [],
    snares: [],
    rolls: [],
    drops: [],
  };

  /** Adds a sound that lasts `length` seconds; `voice` maps seconds since onset to a sample. */
  const play = (at: number, length: number, voice: (t: number) => number): void => {
    const first = Math.ceil(at * sampleRate);
    const last = Math.min(out.length, Math.floor((at + length) * sampleRate));
    for (let i = first; i < last; i++) out[i] += voice(i / sampleRate - at);
  };
  /** White noise with the lows removed; the higher `cut` (0..1), the thinner the sound. */
  const highpassedNoise = (cut: number): (() => number) => {
    let low = 0;
    return () => {
      const white = random() * 2 - 1;
      low += (1 - cut) * (white - low);
      return white - low;
    };
  };

  const kick = (at: number, gain: number): void => {
    play(at, 0.28, (t) => {
      const phase = TAU * (48 * t + (110 / 35) * (1 - Math.exp(-35 * t)));
      const click = t < 0.004 ? (random() - 0.5) * 0.5 : 0;
      return gain * (Math.sin(phase) * Math.exp(-11 * t) + click);
    });
  };
  const snare = (at: number, gain: number): void => {
    const noise = highpassedNoise(0.45);
    play(at, 0.2, (t) => {
      const body = Math.sin(TAU * 190 * t) * Math.exp(-28 * t) * 0.5;
      return gain * (body + noise() * Math.exp(-20 * t) * 0.8);
    });
  };
  const hat = (at: number, gain: number): void => {
    const noise = highpassedNoise(0.97);
    let previous = 0;
    play(at, 0.05, (t) => {
      const value = noise();
      const bright = value - previous; // First difference: pushes energy to the very top.
      previous = value;
      return gain * bright * Math.exp(-70 * t) * 0.35;
    });
  };
  const bass = (at: number, length: number, root: number, gain: number): void => {
    play(at, length, (t) => {
      const envelope = Math.min(1, t / 0.008) * Math.min(1, (length - t) / 0.02);
      return gain * envelope * Math.tanh(1.6 * Math.sin(TAU * root * t)) * 0.4;
    });
  };
  const pluck = (at: number, frequency: number, gain: number): void => {
    play(at, 0.4, (t) => {
      const wave = Math.sin(TAU * frequency * t) + 0.4 * Math.sin(TAU * 2 * frequency * t);
      return gain * wave * Math.min(1, t / 0.003) * Math.exp(-8 * t) * 0.22;
    });
  };

  let bar = 0;
  for (const section of spec.sections) {
    const sectionStart = bar * STEPS_PER_BAR;
    const sectionSteps = section.bars * STEPS_PER_BAR;
    if (section.drop) truth.drops.push(stepTimes[sectionStart]);

    for (let local = 0; local < sectionSteps; local++) {
      const step = sectionStart + local;
      const inBar = local % STEPS_PER_BAR;
      const at = timeOf(step);
      const chord = Math.floor(step / STEPS_PER_BAR) % ROOTS.length;
      const level = (pattern: Pattern | undefined): number =>
        pattern?.[inBar] === 'x' ? 1 : pattern?.[inBar] === 'o' ? 0.45 : 0;

      if (step % 4 === 0) truth.beats.push(at);
      if (inBar === 0) truth.downbeats.push(at);
      if (level(section.kick)) {
        kick(at, level(section.kick));
        truth.kicks.push(at);
      }
      if (level(section.snare)) {
        snare(at, level(section.snare));
        truth.snares.push(at);
      }
      if (level(section.hat)) hat(at, level(section.hat));
      if (level(section.bass)) {
        bass(at, (stepTimes[step + 1] - stepTimes[step]) * 1.8, ROOTS[chord], level(section.bass));
      }
      if (section.lead && step % 2 === 0) {
        const note = MELODY[(step / 2) % MELODY.length];
        pluck(at, ROOTS[chord] * note, section.lead);
      }
      if (section.roll) {
        const progress = local / sectionSteps;
        const every = progress < 0.5 ? 4 : progress < 0.75 ? 2 : 1;
        if (local % every === 0) {
          snare(at, 0.25 + 0.35 * progress);
          truth.rolls.push(at);
        }
      }
      if (section.pad && inBar === 0) {
        const ratios = chord === 0 ? MINOR : MAJOR;
        const length = stepTimes[step + STEPS_PER_BAR] - stepTimes[step];
        play(stepTimes[step], length, (t) => {
          const envelope = Math.min(1, t / 0.12) * Math.min(1, (length - t) / 0.08);
          let sum = 0;
          for (const ratio of ratios) sum += Math.sin(TAU * ROOTS[chord] * 4 * ratio * t);
          return section.pad! * envelope * sum * 0.09;
        });
      }
    }
    if (section.riser) {
      const start = stepTimes[sectionStart];
      const length = stepTimes[sectionStart + sectionSteps] - start;
      const noise = highpassedNoise(0.7);
      play(start, length, (t) => noise() * 0.22 * (t / length) ** 2);
    }
    bar += section.bars;
  }

  if (spec.noise) {
    for (let i = 0; i < out.length; i++) out[i] += (random() * 2 - 1) * spec.noise;
  }
  let peak = 0;
  for (const sample of out) peak = Math.max(peak, Math.abs(sample));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] *= 0.9 / peak;

  return { samples: out, sampleRate, duration: out.length / sampleRate, truth };
}
