import { DEMO_SONG } from '../src/demo/demoSong';
import { seededRandom, type Section, type TrackSpec } from '../src/demo/synthTrack';

const FOUR_FLOOR = 'x...x...x...x...';
const BACKBEAT = '....x.......x...';
const OFF_HATS = '..x...x...x...x.';
const EIGHTH_HATS = 'x.x.x.x.x.x.x.x.';

const build = (bars: number): Section => ({ bars, pad: 0.8, lead: 0.3, riser: true, roll: true });

export interface Fixture {
  name: string;
  spec: TrackSpec;
  /** Half or double time is a legitimate reading of this groove. */
  octaveAmbiguous?: boolean;
  /** Lowest acceptable beat F-score, when a fixture cannot fairly reach the usual 0.95. */
  minBeatScore?: number;
}

/** Each fixture targets one way that real songs trip up beat detectors. */
export const FIXTURES: Fixture[] = [
  { name: 'demo song', spec: DEMO_SONG },
  {
    name: 'house, off-beat bass',
    spec: {
      bpm: 124,
      offset: 0.37,
      sections: [
        { bars: 8, kick: FOUR_FLOOR, hat: OFF_HATS },
        { bars: 8, pad: 0.7, lead: 0.4 },
        build(4),
        {
          bars: 16,
          drop: true,
          kick: FOUR_FLOOR,
          snare: BACKBEAT,
          hat: OFF_HATS,
          bass: '..x...x...x...x.',
        },
      ],
    },
  },
  {
    name: 'pop-rock backbeat',
    spec: {
      bpm: 103,
      offset: 0.8,
      sections: [
        { bars: 4, lead: 0.6, pad: 0.4 },
        {
          bars: 16,
          kick: 'x.......x.x.....',
          snare: BACKBEAT,
          hat: EIGHTH_HATS,
          bass: 'x.....x.x.......',
        },
      ],
    },
  },
  {
    name: 'swung hip-hop',
    spec: {
      bpm: 88,
      swing: 0.33,
      sections: [
        {
          bars: 16,
          kick: 'x..x....x.x.....',
          snare: BACKBEAT,
          hat: EIGHTH_HATS,
          bass: 'x..x......x.....',
          pad: 0.4,
        },
      ],
    },
  },
  {
    name: 'half-time trap',
    octaveAmbiguous: true,
    spec: {
      bpm: 140,
      offset: 0.2,
      sections: [
        { bars: 8, pad: 0.7, lead: 0.4, hat: EIGHTH_HATS },
        build(4),
        {
          bars: 16,
          drop: true,
          kick: 'x.....x.....x...',
          snare: '........x.......',
          hat: 'x.x.x.xxx.x.xxx.',
          bass: 'x.....x.....x...',
          lead: 0.3,
        },
      ],
    },
  },
  {
    name: 'drum and bass',
    octaveAmbiguous: true,
    spec: {
      bpm: 174,
      sections: [
        { bars: 8, pad: 0.8, hat: EIGHTH_HATS },
        build(8),
        {
          bars: 24,
          drop: true,
          kick: 'x.........x.....',
          snare: BACKBEAT,
          hat: EIGHTH_HATS,
          bass: 'x.x...x...x.x...',
        },
      ],
    },
  },
  {
    name: 'slow ballad',
    octaveAmbiguous: true,
    spec: {
      bpm: 72,
      offset: 1.3,
      sections: [
        { bars: 4, pad: 0.8, lead: 0.5 },
        {
          bars: 10,
          kick: 'x.......x.......',
          snare: BACKBEAT,
          hat: EIGHTH_HATS,
          pad: 0.6,
          lead: 0.4,
        },
      ],
    },
  },
  {
    name: 'loose live drummer',
    spec: {
      bpm: 112,
      drift: 0.02,
      sections: [
        {
          bars: 28,
          kick: 'x.......x.......',
          snare: BACKBEAT,
          hat: EIGHTH_HATS,
          bass: 'x...x...x...x...',
          lead: 0.3,
        },
      ],
    },
  },
  {
    name: 'barely drifting live take',
    // With no drums in the intro to reveal the drift, its first beats are up to 40 ms out.
    minBeatScore: 0.9,
    spec: {
      bpm: 96,
      drift: 0.006,
      offset: 0.4,
      sections: [
        { bars: 4, pad: 0.6, lead: 0.5 },
        { bars: 20, kick: 'x.......x.......', snare: BACKBEAT, hat: EIGHTH_HATS, lead: 0.3 },
      ],
    },
  },
  {
    name: 'noisy phone recording',
    spec: {
      bpm: 118,
      noise: 0.06,
      offset: 0.5,
      sections: [
        { bars: 4, pad: 0.6 },
        { bars: 12, kick: FOUR_FLOOR, snare: BACKBEAT, hat: OFF_HATS, pad: 0.5, lead: 0.4 },
      ],
    },
  },
  {
    name: 'two drops, fractional tempo',
    spec: {
      bpm: 126.37,
      offset: 0.05,
      sections: [
        { bars: 8, pad: 0.6, lead: 0.4 },
        build(4),
        {
          bars: 16,
          drop: true,
          kick: FOUR_FLOOR,
          snare: BACKBEAT,
          hat: OFF_HATS,
          bass: '..xx..xx..xx..xx',
        },
        { bars: 8, pad: 0.8, lead: 0.5 },
        build(8),
        {
          bars: 16,
          drop: true,
          kick: FOUR_FLOOR,
          snare: BACKBEAT,
          hat: EIGHTH_HATS,
          bass: '..xx..xx..xx..xx',
          lead: 0.7,
        },
      ],
    },
  },
];

/** Songs nobody tuned against: random tempo, groove, offset and arrangement. */
export function randomFixtures(count: number, seed: number): Fixture[] {
  const random = seededRandom(seed);
  const pick = <T>(options: T[]): T => options[Math.floor(random() * options.length)];
  return Array.from({ length: count }, (_, i) => {
    const bpm = Math.round((84 + random() * 66) * 100) / 100;
    const drop: Section = {
      bars: pick([8, 12, 16]),
      drop: true,
      kick: pick([FOUR_FLOOR, 'x.......x.......', 'x.......x.x.....', 'x..x....x.......']),
      snare: BACKBEAT,
      hat: pick([OFF_HATS, EIGHTH_HATS]),
      bass: pick(['..xx..xx..xx..xx', 'x...x...x...x...', 'x.....x.x.......', '..x...x...x...x.']),
      lead: random() * 0.7,
      pad: random() * 0.5,
    };
    return {
      name: `random #${i} (${bpm} bpm)`,
      spec: {
        bpm,
        seed: seed + i,
        offset: random() * 1.5,
        noise: random() * 0.02,
        sections: [
          { bars: pick([4, 8]), pad: 0.4 + random() * 0.4, lead: random() * 0.6 },
          build(pick([4, 8])),
          drop,
          { bars: 4, pad: 0.6, lead: 0.4 },
        ],
      },
    };
  });
}

/** Precision, recall and F-score of one-to-one matches within `tolerance` seconds. */
export function matchEvents(
  expected: readonly number[],
  found: readonly number[],
  tolerance: number,
): { precision: number; recall: number; f: number; errors: number[] } {
  const errors: number[] = [];
  let e = 0;
  let f = 0;
  while (e < expected.length && f < found.length) {
    const error = found[f] - expected[e];
    if (Math.abs(error) <= tolerance) {
      errors.push(error);
      e++;
      f++;
    } else if (error < 0) f++;
    else e++;
  }
  const precision = found.length ? errors.length / found.length : 0;
  const recall = expected.length ? errors.length / expected.length : 0;
  const total = precision + recall;
  return { precision, recall, f: total ? (2 * precision * recall) / total : 0, errors };
}
