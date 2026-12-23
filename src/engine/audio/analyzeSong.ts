import { extractFeatures, type Features } from './features';
import { findHighlights } from './highlights';
import { classifyHits, drumAccents } from './hits';
import { percentile } from './math';
import { describeBeats, findBarStart, findDrops, profileBeats } from './structure';
import { trackBeats } from './tempo';
import type { MonoAudio, SongAnalysis } from './types';

/** Every threshold is tuned at this rate. Half of CD quality still hears all the drums. */
export const ANALYSIS_SAMPLE_RATE = 22050;

/** Listens to a whole song and works out where to cut. Pure: same audio in, same answer out. */
export function analyzeSong({ samples, sampleRate }: MonoAudio): SongAnalysis {
  if (sampleRate !== ANALYSIS_SAMPLE_RATE) {
    throw new Error(`analyzeSong needs ${ANALYSIS_SAMPLE_RATE} Hz audio, got ${sampleRate} Hz`);
  }
  const duration = samples.length / sampleRate;
  const clean = samples.every(Number.isFinite)
    ? samples
    : samples.map((value) => (Number.isFinite(value) ? value : 0));

  const features = extractFeatures({ samples: clean, sampleRate });
  const grid =
    features && trackBeats(onsetEnvelope(features), features.frameRate, drumAccents(features));
  if (!features || !grid) {
    return {
      duration,
      bpm: 0,
      steadyTempo: false,
      confidence: 0,
      beats: [],
      hits: [],
      drops: [],
      highlights: findHighlights([], [], duration),
    };
  }

  const beatTimes = grid.beats.filter((time) => time <= duration);
  const profile = profileBeats(features, beatTimes);
  const hits = classifyHits(features, beatTimes);
  const drops = findDrops(profile, beatTimes);
  const beats = describeBeats(beatTimes, profile.energy, findBarStart(profile, hits, drops));
  return {
    duration,
    bpm: grid.bpm,
    steadyTempo: grid.steady,
    confidence: grid.confidence,
    beats,
    hits,
    drops,
    highlights: findHighlights(beats, drops, duration),
  };
}

/**
 * One curve that peaks at every attack. Squaring lets kicks and snares outweigh the softer bass
 * notes and hats between them, which would otherwise pull the beat onto the "and". A little of the
 * high end stays in to keep time through passages without drums.
 */
function onsetEnvelope({ frames, flux }: Features): Float32Array {
  const scale = (curve: Float32Array): number => Math.max(0.05, percentile(curve, 0.98));
  const low = scale(flux.low);
  const snap = scale(flux.snap);
  const air = scale(flux.air);
  return Float32Array.from(
    { length: frames },
    (_, i) => (flux.low[i] / low) ** 2 + (flux.snap[i] / snap) ** 2 + (0.2 * flux.air[i]) / air,
  );
}
