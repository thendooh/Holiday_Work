/**
 * Creates a Hann-windowed magnitude spectrum reader for a fixed power-of-two size.
 *
 * The returned function reads `size` samples from `start` (which may lie outside the signal, where
 * it sees silence) and writes `size / 2 + 1` magnitudes, scaled so a full-scale sine reads 1.
 */
export function createSpectrumAnalyzer(
  size: number,
): (signal: Float32Array, start: number, magnitudes: Float32Array) => void {
  const bits = Math.log2(size);
  if (!Number.isInteger(bits)) throw new Error(`FFT size must be a power of two, got ${size}`);

  const window = new Float64Array(size);
  const cos = new Float64Array(size / 2);
  const sin = new Float64Array(size / 2);
  const reversed = new Uint32Array(size);
  for (let i = 0; i < size; i++) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
    for (let bit = 0; bit < bits; bit++) if (i & (1 << bit)) reversed[i] |= 1 << (bits - 1 - bit);
  }
  for (let i = 0; i < size / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / size);
    sin[i] = -Math.sin((2 * Math.PI * i) / size);
  }
  const re = new Float64Array(size);
  const im = new Float64Array(size);

  return (signal, start, magnitudes) => {
    for (let i = 0; i < size; i++) {
      const at = start + i;
      re[reversed[i]] = at >= 0 && at < signal.length ? signal[at] * window[i] : 0;
    }
    im.fill(0);
    for (let half = 1; half < size; half *= 2) {
      const stride = size / (2 * half);
      for (let block = 0; block < size; block += 2 * half) {
        for (let k = 0; k < half; k++) {
          const a = block + k;
          const b = a + half;
          const wr = cos[k * stride];
          const wi = sin[k * stride];
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr;
          im[b] = im[a] - xi;
          re[a] += xr;
          im[a] += xi;
        }
      }
    }
    // The Hann window halves amplitude, and a real sine splits across two mirrored bins: 2 * 2.
    for (let k = 0; k <= size / 2; k++)
      magnitudes[k] = (4 / size) * Math.sqrt(re[k] ** 2 + im[k] ** 2);
  };
}
