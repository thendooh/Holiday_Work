import type { ClipSource } from '../engine/render/clipSource';

/** Real footage, so the first edit anyone sees looks like life. See `footage/CREDITS.md`. */
const FILES = import.meta.glob<string>('./footage/*.{webm,jpg}', {
  eager: true,
  query: '?url',
  import: 'default',
});
/** Each clip comes with this many small pictures in a row, to show until the video arrives. */
const PICTURES = 12;

interface Sample {
  file: string;
  name: string;
  duration: number;
  /** Chosen by eye, best first. For people's own clips, `clipSense.ts` finds them. */
  moments: number[];
}

/** The auto-edit gives the first clip to the drop and leads up to it with the last ones. */
const SAMPLES: Sample[] = [
  { file: 'net', name: 'Net', duration: 2.035, moments: [1.1] },
  { file: 'coaster', name: 'Coaster', duration: 2.802, moments: [1.9, 0.9] },
  { file: 'layup', name: 'Layup', duration: 3.103, moments: [1.55, 0.45] },
  { file: 'track', name: 'Track', duration: 2.802, moments: [1.3, 2.1] },
  { file: 'dog', name: 'Dog', duration: 3.003, moments: [0.7, 2] },
  { file: 'palms', name: 'Palm drive', duration: 3.003, moments: [1.5, 2.4] },
  { file: 'dinner', name: 'Dinner', duration: 2.802, moments: [1.9, 0.4] },
  { file: 'dancers', name: 'Dancers', duration: 3.003, moments: [1.45, 2.3] },
];

export const loadSampleClips = (): Promise<ClipSource[]> => Promise.all(SAMPLES.map(open));

async function open({ file, name, duration, moments }: Sample): Promise<ClipSource> {
  const row = new Image();
  row.src = FILES[`./footage/${file}.jpg`];
  await row.decode();
  const canvas = document.createElement('canvas');
  canvas.width = row.naturalWidth / PICTURES;
  canvas.height = row.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  return {
    id: `sample-${file}`,
    name,
    url: FILES[`./footage/${file}.webm`],
    width: 720,
    height: 1280,
    isPhoto: false,
    duration,
    moments,
    drift: { x: 0, y: 0 },
    frameAt(time) {
      const n = Math.min(PICTURES - 1, Math.max(0, Math.floor((time / duration) * PICTURES)));
      ctx.drawImage(row, -n * canvas.width, 0);
      return canvas;
    },
  };
}
