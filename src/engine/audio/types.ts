/** Mono PCM, nominally in the range -1..1. */
export interface MonoAudio {
  samples: Float32Array;
  sampleRate: number;
}

/**
 * What a moment in the music feels like, in editing terms:
 * - `kick`:  a heavy low-end thump. Worth a major cut.
 * - `snare`: a sharp crack or clap. Worth a snappy transition.
 * - `pulse`: a steady beat with no big drum on it. Keeps time.
 */
export type HitKind = 'kick' | 'snare' | 'pulse';

export interface Beat {
  /** Seconds from the start of the song. */
  time: number;
  index: number;
  /** 0 is the "one" of a four-beat bar. */
  beatInBar: 0 | 1 | 2 | 3;
  /** How intense the song is here, 0 (quietest) to 1 (fullest). */
  energy: number;
}

export interface Hit {
  time: number;
  kind: HitKind;
  /** 0..1 relative to the strongest hits in this song. */
  strength: number;
  /** The nearest beat. */
  beatIndex: number;
  /** False for syncopated hits that land between beats. */
  onBeat: boolean;
}

export interface Drop {
  time: number;
  beatIndex: number;
  /** 0..1. How dramatic the jump in energy is. */
  strength: number;
  /** Where the tension leading into the drop starts. */
  buildUpStart: number;
}

export interface Highlight {
  start: number;
  end: number;
  /** 0..1. */
  score: number;
  kind: 'build-and-drop' | 'high-energy';
  /** Time of the drop inside this window, if there is one. */
  dropTime: number | null;
}

/** Everything PulseCut knows about a song. Plain data, safe to post between threads or save. */
export interface SongAnalysis {
  duration: number;
  /** 0 when the audio has no detectable beat. */
  bpm: number;
  /** True when one fixed tempo fits the whole song. */
  steadyTempo: boolean;
  /** 0..1. How clearly the song states its beat. */
  confidence: number;
  beats: Beat[];
  hits: Hit[];
  /** In time order. */
  drops: Drop[];
  /** Best first, at most three. */
  highlights: Highlight[];
}
