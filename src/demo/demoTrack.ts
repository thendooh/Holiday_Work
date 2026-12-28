/**
 * The demo song as people hear it: a slow-burning house track with a warm chord bed, deep drums and
 * room around them. It follows the same bars as the plain test version in `synthTrack.ts`, so the
 * drop still falls at a time that is known exactly.
 */
import { seededRandom, type TrackSpec } from './synthTrack';

export interface StereoTrack {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

const TAU = Math.PI * 2;
/** Am9, Fmaj9, C with a ninth, Em7, as notes above A1 (55 Hz). Close voicings sound warm. */
const CHORDS = [
  { root: 0, notes: [24, 27, 31, 34, 35] },
  { root: -4, notes: [24, 27, 31, 32, 34] },
  { root: 3, notes: [22, 27, 29, 31, 34] },
  { root: -5, notes: [22, 26, 29, 31, 34] },
];
const pitch = (semitones: number): number => 55 * 2 ** (semitones / 12);
/** A sparse figure on the offbeats: sixteenth in the bar, then which chord note. */
const KEYS = [
  [3, 2],
  [6, 4],
  [11, 3],
  [14, 1],
] as const;
/** The last two beats before the drop are left empty. */
const BREATH_BEATS = 2;

export function produceDemo(spec: TrackSpec, sampleRate = 44100): StereoTrack {
  const random = seededRandom(spec.seed ?? 1);
  const beat = 60 / spec.bpm;
  const bar = beat * 4;
  const offset = spec.offset ?? 0;
  const bars = spec.sections.reduce((sum, section) => sum + section.bars, 0);
  const tail = 2.5;
  const length = Math.ceil((offset + bars * bar + tail) * sampleRate);
  const buses = () => [new Float32Array(length), new Float32Array(length)] as const;
  /** Drums and bass stay dry. Chords and keys make room for the kick. The room gets a copy. */
  const drums = buses();
  const music = buses();
  const room = buses();
  const duck = new Float32Array(length).fill(1);

  const add = (
    bus: readonly [Float32Array, Float32Array],
    at: number,
    seconds: number,
    pan: number,
    voice: (t: number) => number,
    send = 0,
  ): void => {
    const first = Math.ceil(at * sampleRate);
    const last = Math.min(length, Math.floor((at + seconds) * sampleRate));
    const [l, r] = [Math.cos(((1 + pan) * Math.PI) / 4), Math.sin(((1 + pan) * Math.PI) / 4)];
    for (let i = first; i < last; i++) {
      const value = voice(i / sampleRate - at);
      bus[0][i] += value * l;
      bus[1][i] += value * r;
      if (send) {
        room[0][i] += value * l * send;
        room[1][i] += value * r * send;
      }
    }
  };
  /** Noise between two corner frequencies. */
  const noiseBand = (from: number, to: number): (() => number) => {
    const a = 1 - Math.exp((-TAU * to) / sampleRate);
    const b = 1 - Math.exp((-TAU * from) / sampleRate);
    let [top, low] = [0, 0];
    return () => {
      top += a * (random() * 2 - 1 - top);
      low += b * (top - low);
      return top - low;
    };
  };

  const kick = (at: number, gain: number): void => {
    const click = noiseBand(1500, 7000);
    add(drums, at, 0.42, 0, (t) => {
      const phase = TAU * (47 * t + (150 / 42) * (1 - Math.exp(-42 * t)));
      const body = Math.sin(phase) * Math.min(1, t / 0.001) * Math.exp(-7.5 * t);
      const fade = Math.min(1, (0.42 - t) / 0.03);
      return gain * fade * (Math.tanh(1.5 * body) + 0.5 * click() * Math.exp(-220 * t));
    });
    // Everything else dips for a moment, which is what makes a house track breathe.
    const first = Math.ceil(at * sampleRate);
    for (let i = 0; i < 0.34 * sampleRate && first + i < length; i++) {
      const t = i / sampleRate;
      duck[first + i] = Math.min(
        duck[first + i],
        1 - 0.72 * gain * Math.min(1, t / 0.004) * (1 - Math.min(1, t / 0.33)) ** 1.6,
      );
    }
  };
  const clap = (at: number, gain: number): void => {
    // Three hands, not quite together.
    for (const [late, pan] of [
      [0, 0],
      [0.007, -0.4],
      [0.013, 0.4],
    ]) {
      const noise = noiseBand(900, 5200);
      const ring = late === 0 ? 22 : 34;
      add(drums, at + late, 0.22, pan, (t) => gain * 0.85 * noise() * Math.exp(-ring * t), 0.3);
    }
    add(drums, at, 0.12, 0, (t) => gain * 0.3 * Math.sin(TAU * 185 * t) * Math.exp(-38 * t));
  };
  const hat = (at: number, gain: number, isOpen: boolean, pan: number): void => {
    const noise = noiseBand(7000, 15000);
    const ring = isOpen ? 20 : 75;
    add(drums, at, isOpen ? 0.2 : 0.06, pan, (t) => gain * 0.34 * noise() * Math.exp(-ring * t));
  };
  const bass = (at: number, seconds: number, note: number, gain: number): void => {
    const f = pitch(note);
    add(music, at, seconds, 0, (t) => {
      // A soft start, so that only the kick sounds like a kick.
      const shape = Math.min(1, t / 0.045) * Math.min(1, (seconds - t) / 0.03);
      const warm = Math.sin(TAU * f * t) + 0.32 * Math.sin(TAU * 2 * f * t) * Math.exp(-9 * t);
      return gain * shape * 0.52 * Math.tanh(1.3 * warm);
    });
  };
  /** An electric piano: a bell-like start that settles into a round tone, answered by echoes. */
  const key = (at: number, note: number, gain: number, pan: number): void => {
    const f = pitch(note);
    const seconds = 1.1;
    // Worked out once, then copied for each echo.
    const strike = Float32Array.from({ length: Math.ceil(seconds * sampleRate) }, (_, i) => {
      const t = i / sampleRate;
      const bell = 1.3 * Math.exp(-9 * t) * Math.sin(TAU * f * 2 * t);
      const shape = Math.min(1, t / 0.004) * Math.exp(-4.2 * t) * Math.min(1, (seconds - t) / 0.05);
      return shape * Math.sin(TAU * f * t + bell);
    });
    for (let echo = 0; echo < 4; echo++) {
      const level = gain * 0.13 * 0.5 ** echo;
      let i = 0;
      const when = at + echo * beat * 0.75;
      add(music, when, seconds, echo % 2 ? -pan : pan, () => level * strike[i++], 0.5);
    }
  };
  /** Three slightly detuned saws a note, through a low-pass filter that opens with `bright`. */
  const chord = (
    at: number,
    seconds: number,
    notes: readonly number[],
    gain: number,
    bright: (t: number) => number,
  ): void => {
    const count = notes.length * 3;
    const [steps, phases, toLeft, toRight] = [0, 1, 2, 3].map(() => new Float64Array(count));
    for (let v = 0; v < count; v++) {
      const [n, d] = [Math.floor(v / 3), v % 3];
      const pan = ((d - 1) * 0.75 + (n - 2) * 0.12) * 0.9;
      steps[v] = (pitch(notes[n]) * (1 + [-0.0035, 0.0005, 0.004][d])) / sampleRate;
      phases[v] = random();
      toLeft[v] = Math.cos(((1 + pan) * Math.PI) / 4);
      toRight[v] = Math.sin(((1 + pan) * Math.PI) / 4);
    }
    const begin = Math.ceil(at * sampleRate);
    const size = Math.min(length - begin, Math.floor(seconds * sampleRate));
    // One filter a side is the same as one a voice, because they would all move together.
    let [l1, l2, r1, r2, open] = [0, 0, 0, 0, 0];
    for (let i = 0; i < size; i++) {
      const t = i / sampleRate;
      // The filter moves slowly, so working it out now and then is enough.
      if (i % 64 === 0) open = 1 - Math.exp((-TAU * bright(t)) / sampleRate);
      let [l, r] = [0, 0];
      for (let v = 0; v < count; v++) {
        let phase = phases[v] + steps[v];
        if (phase >= 1) phase -= 1;
        phases[v] = phase;
        const saw = 2 * phase - 1;
        l += saw * toLeft[v];
        r += saw * toRight[v];
      }
      l1 += open * (l - l1);
      l2 += open * (l1 - l2);
      r1 += open * (r - r1);
      r2 += open * (r1 - r2);
      const level = gain * 0.05 * Math.min(1, t / 0.09) * Math.min(1, (seconds - t) / 0.25);
      music[0][begin + i] += level * l2;
      music[1][begin + i] += level * r2;
      room[0][begin + i] += 0.4 * level * l2;
      room[1][begin + i] += 0.4 * level * r2;
    }
  };

  let first = 0;
  for (const [index, section] of spec.sections.entries()) {
    const start = offset + first * bar;
    const end = start + section.bars * bar;
    const isBuild = section.riser === true;
    const isLast = index === spec.sections.length - 1;
    const stop = isBuild ? end - BREATH_BEATS * beat : end;
    for (let b = 0; b < section.bars; b++) {
      const at = start + b * bar;
      const { root, notes } = CHORDS[(first + b) % CHORDS.length];
      const hold = Math.min(bar + (isLast ? 0.6 : 0.2), stop - at + 0.05);
      if (section.pad && hold > 0.4) {
        const progress = (t: number): number => (b * bar + t) / (section.bars * bar);
        chord(at, hold, notes, section.drop ? 1.5 : isBuild ? 1.1 : 0.8, (t) =>
          section.drop ? 2300 : isBuild ? 500 + 3800 * progress(t) ** 2 : 480 + 160 * index,
        );
        if (!section.drop) bass(at, hold, root, isBuild ? 0.26 : 0.13);
      }
      for (const [sixteenth, note] of KEYS) {
        const when = at + (sixteenth * beat) / 4;
        if (section.lead && when < stop - 0.05 && (b % 2 === 0 || sixteenth > 5)) {
          key(when, notes[note] + (section.drop ? 12 : 0), 0.9, note % 2 ? 0.5 : -0.5);
        }
      }
      for (let s = 0; s < 16; s++) {
        const when = at + (s * beat) / 4;
        const human = 0.85 + 0.15 * random();
        if (section.kick?.[s] === 'x') kick(when, section.drop ? 1 : 0.7);
        if (section.snare?.[s] === 'x') clap(when, 1);
        if (section.hat?.[s] === 'x') hat(when, human, section.drop === true, 0.15);
        else if (section.drop && s % 2) hat(when, 0.4 * human, false, s % 4 === 1 ? -0.4 : 0.4);
        if (section.bass?.[s] === 'x') bass(when, beat * 0.23, root + (s % 8 === 7 ? 12 : 0), 1);
      }
    }
    if (isBuild) {
      const rise = noiseBand(500, 9000);
      const span = stop - start;
      add(
        music,
        start,
        span,
        0,
        (t) => 0.16 * rise() * (t / span) ** 2.4 * Math.min(1, (span - t) / 0.02),
        0.35,
      );
      // A soft roll that doubles, then stops dead for the breath.
      for (let b = 0; b < section.bars * 4 - BREATH_BEATS; b++) {
        const hits = b < 8 ? 1 : 2;
        for (let h = 0; h < hits; h++) clap(start + (b + h / hits) * beat, 0.12 + 0.022 * b);
      }
    }
    if (section.drop) {
      const wash = noiseBand(2500, 11000);
      add(drums, start, 2.6, 0, (t) => 0.2 * wash() * Math.exp(-1.7 * t), 0.5);
      add(drums, start, 1.1, 0, (t) => 0.3 * Math.sin(TAU * 36 * t) * Math.exp(-3.4 * t));
    }
    first += section.bars;
  }

  const wet = room.map((channel, side) => reverberate(channel, sampleRate, side));
  const out = [0, 1].map((side) => {
    const mixed = new Float32Array(length);
    let low = 0;
    // Below 24 Hz there is nothing to hear, only cones flapping.
    const rumble = 1 - Math.exp((-TAU * 24) / sampleRate);
    for (let i = 0; i < length; i++) {
      const value =
        drums[side][i] * 0.82 + (music[side][i] + wet[side][i] * 0.5) * (0.25 + 0.75 * duck[i]);
      low += rumble * (value - low);
      const fade = Math.min(1, (length - i) / (1.2 * sampleRate));
      // Gentle saturation holds the peaks together, as tape would.
      mixed[i] = 0.92 * Math.tanh(1.15 * (value - low)) * fade;
    }
    return mixed;
  });
  return { left: out[0], right: out[1], sampleRate };
}

/** A small hall: eight echoes of unrelated lengths that feed each other and lose their top end. */
function reverberate(input: Float32Array, sampleRate: number, side: number): Float32Array {
  const lines = [0.0297, 0.0371, 0.0411, 0.0437, 0.0533, 0.0617, 0.0683, 0.0797].map((seconds) => ({
    delay: new Float32Array(Math.round((seconds + side * 0.0013) * sampleRate)),
    at: 0,
    damped: 0,
  }));
  const out = new Float32Array(input.length);
  const seen = new Float32Array(lines.length);
  // Sound takes a moment to reach the walls. Without this gap, everything seems far away.
  const gap = Math.round(0.018 * sampleRate);
  for (let i = 0; i < input.length; i++) {
    let sum = 0;
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n];
      line.damped += 0.45 * (line.delay[line.at] - line.damped);
      seen[n] = line.damped;
      sum += line.damped;
    }
    const arriving = i >= gap ? input[i - gap] : 0;
    // A Householder mix: every echo feeds every other, and no energy is created.
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n];
      line.delay[line.at] = arriving + 0.86 * (seen[n] - sum / 4);
      line.at = (line.at + 1) % line.delay.length;
    }
    out[i] = sum * 0.3;
  }
  return out;
}
