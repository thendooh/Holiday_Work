type Color = readonly [number, number, number];

/** Everything that makes a scene. All of it blends, so one scene can melt into the next. */
export interface Scene {
  name: string;
  /** Light given off by thin gas, by dense gas, and the lamp hidden inside the cloud. */
  thin: Color;
  dense: Color;
  lamp: Color;
  /** The two ends of a ribbon of light. */
  ribbonStart: Color;
  ribbonEnd: Color;
  /** How much of space the gas fills, 0..1, and how stringy it is, 0..1. */
  fullness: number;
  stringy: number;
  /** Where in space it is. Melting from one scene to another flies there. */
  place: Color;
  /** Which figure the ribbons draw: 0 flowing silk, 1 halo, 2 knot, 3 spiral. */
  figure: 0 | 1 | 2 | 3;
}

/**
 * The colors come from real nebulas: hydrogen glows rose, oxygen teal, sulfur deep red, and dust
 * scatters blue.
 */
export const SCENES: readonly Scene[] = [
  {
    name: 'Carina',
    thin: [0.03, 0.34, 0.5],
    dense: [1, 0.17, 0.3],
    lamp: [1, 0.62, 0.34],
    ribbonStart: [0.25, 0.75, 1],
    ribbonEnd: [1, 0.42, 0.5],
    fullness: 0.6,
    place: [0, 0, 0],
    stringy: 0.45,
    figure: 0,
  },
  {
    name: 'Veil',
    thin: [0.3, 0.08, 0.75],
    dense: [0.03, 0.62, 0.62],
    lamp: [0.55, 0.8, 1],
    ribbonStart: [0.62, 0.35, 1],
    ribbonEnd: [0.35, 1, 0.8],
    fullness: 0.54,
    place: [3.1, 1.2, 2.4],
    stringy: 0.85,
    figure: 1,
  },
  {
    name: 'Ember',
    thin: [0.6, 0.04, 0.16],
    dense: [1, 0.42, 0.07],
    lamp: [1, 0.76, 0.42],
    ribbonStart: [1, 0.72, 0.3],
    ribbonEnd: [0.4, 0.6, 1],
    fullness: 0.58,
    place: [5.6, -1.4, 4.4],
    stringy: 0.6,
    figure: 2,
  },
  {
    name: 'Whirlpool',
    thin: [0.04, 0.22, 0.85],
    dense: [0.85, 0.14, 0.62],
    lamp: [1, 0.8, 0.72],
    ribbonStart: [1, 0.55, 0.85],
    ribbonEnd: [0.3, 0.65, 1],
    fullness: 0.58,
    place: [8.3, 0.7, 1.1],
    stringy: 0.35,
    figure: 3,
  },
];
