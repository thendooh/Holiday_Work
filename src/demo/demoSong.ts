import type { TrackSpec } from './synthTrack';

/** The Demo Mode song: gentle intro, groove, tense build-up, a big drop, and a soft landing. */
export const DEMO_SONG: TrackSpec = {
  bpm: 128,
  offset: 0.1,
  seed: 7,
  sections: [
    { bars: 4, pad: 0.7, lead: 0.5 },
    { bars: 4, pad: 0.6, lead: 0.5, kick: 'x.......x.......', hat: '..x...x...x...x.' },
    { bars: 4, pad: 0.8, lead: 0.4, riser: true, roll: true },
    {
      bars: 8,
      drop: true,
      kick: 'x...x...x...x...',
      snare: '....x.......x...',
      hat: '..x...x...x...x.',
      bass: '..xx..xx..xx..xx',
      lead: 0.7,
      pad: 0.4,
    },
    { bars: 2, pad: 0.7, lead: 0.4 },
  ],
};
