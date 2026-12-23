import { createSpectrumAnalyzer } from './fft';
import { percentile } from './math';
import type { MonoAudio } from './types';

const FFT_SIZE = 1024;
const HOP = 256;
/** Attacks are measured against the spectrum two frames (23 ms) earlier. */
const FLUX_LAG = 2;
/** Quieter than this (about -80 dB) counts as silence. */
const SILENCE = 1e-4;
/** Frames after an attack at which `crack` listens again. */
const RING = 3;

/** Frequency ranges, in Hz, that separate the parts of a drum kit. */
const BANDS = {
  low: [30, 150], // kick, bass
  snap: [1500, 6000], // snare, clap
  air: [7000, 11000], // hats, cymbals
} as const;
type Band = keyof typeof BANDS;
const BAND_NAMES = Object.keys(BANDS) as Band[];

export const TIMBRE_BANDS = 24;

/** The song boiled down to a handful of curves, one value per frame. */
export interface Features {
  frameRate: number;
  frames: number;
  /** How sharply each band gets louder: peaks are attacks. */
  flux: Record<Band, Float32Array>;
  /**
   * Snare-range sound that is new and still ringing 35 ms after the attack. Snares and claps
   * linger that long; hats and the click of a kick are already gone.
   */
  crack: Float32Array;
  /** Power in the whole signal and in each band. */
  power: Record<Band | 'full', Float32Array>;
  /** `TIMBRE_BANDS` log-spaced levels per frame, for noticing chord and section changes. */
  timbre: Float32Array;
}

/** Returns null for silent audio, which has no features worth measuring. */
export function extractFeatures({ samples, sampleRate }: MonoAudio): Features | null {
  const frames = Math.ceil(samples.length / HOP);
  const bins = FFT_SIZE / 2 + 1;
  const binHz = sampleRate / FFT_SIZE;
  const spectrumOf = createSpectrumAnalyzer(FFT_SIZE);

  const spectra = new Float32Array(frames * bins);
  const peaks = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame++) {
    const row = spectra.subarray(frame * bins, (frame + 1) * bins);
    spectrumOf(samples, frame * HOP - FFT_SIZE / 2, row);
    row[0] = 0; // Ignore any constant offset, which the window also leaks into the first bin.
    row[1] = 0;
    for (const value of row) if (value > peaks[frame]) peaks[frame] = value;
  }
  const loudest = percentile(peaks, 0.95);
  if (loudest < SILENCE) return null;

  const rangeOf = ([from, to]: readonly [number, number]): [number, number] => [
    Math.max(2, Math.round(from / binHz)),
    Math.min(bins - 1, Math.round(to / binHz)),
  ];
  const ranges = { low: rangeOf(BANDS.low), snap: rangeOf(BANDS.snap), air: rangeOf(BANDS.air) };
  const curve = (): Float32Array => new Float32Array(frames);
  const flux = { low: curve(), snap: curve(), air: curve() };
  const power = { low: curve(), snap: curve(), air: curve(), full: curve() };
  const timbre = new Float32Array(frames * TIMBRE_BANDS);
  const timbreRanges = Array.from({ length: TIMBRE_BANDS }, (_, i) => {
    const edge = (n: number): number => 100 * 2 ** ((n / TIMBRE_BANDS) * 5.5);
    return rangeOf([edge(i), edge(i + 1)]);
  });

  // Loudness is felt logarithmically, so attacks are measured on a log scale. Scaling by the
  // song's own level first makes quiet and loud masters come out the same.
  /** Average log-scale rise of a band from one frame to a later one. */
  const riseBetween = (band: Band, before: number, after: number): number => {
    const [from, to] = ranges[band];
    const gain = LOG_GAIN[band] / loudest;
    const past = Math.max(0, before) * bins;
    const now = after * bins;
    let rise = 0;
    for (let k = from; k <= to; k++) {
      const value = spectra[now + k];
      // Comparing with the loudest neighbour stops vibrato and slides looking like attacks.
      const old = Math.max(spectra[past + k - 1], spectra[past + k], spectra[past + k + 1]);
      if (value > old) rise += Math.log((1 + gain * value) / (1 + gain * old));
    }
    return rise / (to - from + 1);
  };
  const crack = curve();
  for (let frame = 0; frame < frames; frame++) {
    for (const band of BAND_NAMES) {
      flux[band][frame] = riseBetween(band, frame - FLUX_LAG, frame);
      const [from, to] = ranges[band];
      let sum = 0;
      for (let k = from; k <= to; k++) sum += spectra[frame * bins + k] ** 2;
      power[band][frame] = sum / (loudest * loudest);
    }
    if (frame + RING < frames) crack[frame] = riseBetween('snap', frame - FLUX_LAG, frame + RING);
  }
  for (let frame = 0; frame < frames; frame++) {
    const row = spectra.subarray(frame * bins, (frame + 1) * bins);
    let full = 0;
    for (const value of row) full += value * value;
    power.full[frame] = full / (loudest * loudest);
    timbreRanges.forEach(([from, to], i) => {
      let sum = 0;
      for (let k = from; k <= to; k++) sum += row[k];
      timbre[frame * TIMBRE_BANDS + i] = Math.log1p((100 * sum) / (to - from + 1) / loudest);
    });
  }
  return { frameRate: sampleRate / HOP, frames, flux, crack, power, timbre };
}

/** How far each band's quiet detail is lifted before measuring attacks. */
const LOG_GAIN: Record<Band, number> = { low: 1, snap: 20, air: 200 };
