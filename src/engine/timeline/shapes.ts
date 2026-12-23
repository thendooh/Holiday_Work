/** The shapes an edit can take, at full export size. Tall comes first: TikTok is the default. */
export const SHAPES = {
  tall: { width: 1080, height: 1920 },
  portrait: { width: 1080, height: 1350 },
  wide: { width: 1920, height: 1080 },
} as const;
export type Shape = keyof typeof SHAPES;
