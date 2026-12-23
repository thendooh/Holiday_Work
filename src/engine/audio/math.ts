export const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** The value below which `fraction` of the numbers fall. 0 for an empty list. */
export function percentile(values: ArrayLike<number>, fraction: number): number {
  if (values.length === 0) return 0;
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))];
}

/** Average of `values[from..to)`, clipped to the list. 0 when nothing is left. */
export function meanBetween(values: ArrayLike<number>, from: number, to: number): number {
  const first = Math.max(0, from);
  const last = Math.min(values.length, to);
  let sum = 0;
  for (let i = first; i < last; i++) sum += values[i];
  return last > first ? sum / (last - first) : 0;
}

/** Reads between frames by straight-line interpolation. 0 outside the curve. */
export function sampleAt(curve: Float32Array, position: number): number {
  const i = Math.floor(position);
  if (i < 0 || i >= curve.length) return 0;
  const next = i + 1 < curve.length ? curve[i + 1] : 0;
  return curve[i] + (position - i) * (next - curve[i]);
}

/** The highest frame within `radius` of `position`. */
export function peakNear(curve: Float32Array, position: number, radius: number): number {
  const from = Math.max(0, Math.round(position - radius));
  const to = Math.min(curve.length - 1, Math.round(position + radius));
  let best = Math.min(from, curve.length - 1);
  for (let i = from; i <= to; i++) if (curve[i] > curve[best]) best = i;
  return best;
}

/** Fits a parabola through a peak and its neighbours to locate the top between frames. */
export function refinePeak(curve: Float32Array, peak: number): number {
  if (peak <= 0 || peak >= curve.length - 1) return peak;
  const left = curve[peak - 1];
  const right = curve[peak + 1];
  const bend = left - 2 * curve[peak] + right;
  return bend < 0 ? peak + Math.max(-0.5, Math.min(0.5, (left - right) / (2 * bend))) : peak;
}
