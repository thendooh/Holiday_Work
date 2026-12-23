import { describe, expect, it } from 'vitest';
import { createSpectrumAnalyzer } from '../../src/engine/audio/fft';

describe('spectrum analyzer', () => {
  it('finds a sine wave in the right bin with its true amplitude', () => {
    const size = 256;
    const magnitudes = new Float32Array(size / 2 + 1);
    const signal = Float32Array.from(
      { length: size },
      (_, i) => 0.5 * Math.sin((2 * Math.PI * 20 * i) / size),
    );
    createSpectrumAnalyzer(size)(signal, 0, magnitudes);
    expect(magnitudes.indexOf(Math.max(...magnitudes))).toBe(20);
    expect(magnitudes[20]).toBeCloseTo(0.5, 3);
    expect(magnitudes[60]).toBeLessThan(0.001);
  });

  it('matches a direct Fourier transform on arbitrary input', () => {
    const size = 32;
    const signal = Float32Array.from({ length: size }, (_, i) => Math.sin(i * i) * 0.7);
    const magnitudes = new Float32Array(size / 2 + 1);
    createSpectrumAnalyzer(size)(signal, 0, magnitudes);
    for (let k = 1; k < size / 2; k++) {
      let re = 0;
      let im = 0;
      for (let n = 0; n < size; n++) {
        const windowed = signal[n] * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / size));
        re += windowed * Math.cos((2 * Math.PI * k * n) / size);
        im -= windowed * Math.sin((2 * Math.PI * k * n) / size);
      }
      expect(magnitudes[k]).toBeCloseTo((Math.hypot(re, im) * 4) / size, 5);
    }
  });

  it('treats samples outside the signal as silence', () => {
    const magnitudes = new Float32Array(33);
    createSpectrumAnalyzer(64)(new Float32Array(10).fill(1), -100, magnitudes);
    expect(Math.max(...magnitudes)).toBe(0);
  });

  it('rejects sizes that are not a power of two', () => {
    expect(() => createSpectrumAnalyzer(100)).toThrow(/power of two/);
  });
});
