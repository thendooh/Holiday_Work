/** Most of a mismatched clip we crop away before letting the mirrored edges fill in instead. */
const MOST_ENLARGED = 2.4;

/**
 * How big a clip is drawn, in frame heights. It normally covers the frame. A tall clip in a wide
 * frame (or the reverse) would lose most of its picture that way, so it stops growing sooner and
 * the feathered mirror tile fills the sides.
 */
export function fitClip(
  clip: { width: number; height: number },
  frameAspect: number,
): { width: number; height: number } {
  const clipAspect = clip.width / clip.height;
  const contain = Math.min(1, frameAspect / clipAspect);
  const cover = Math.max(1, frameAspect / clipAspect);
  const height = Math.min(cover, contain * MOST_ENLARGED);
  return { width: height * clipAspect, height };
}
