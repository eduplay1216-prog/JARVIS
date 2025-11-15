import { createBlob, decode } from './audio';

describe('createBlob', () => {
  it('should clamp audio data to the valid range', () => {
    // This sample contains values outside the [-1.0, 1.0] range
    const audioData = new Float32Array([-1.5, 0.5, 1.5]);
    const blob = createBlob(audioData);
    const decoded = decode(blob.data);
    const int16 = new Int16Array(decoded.buffer);
    // Ensure that the out-of-range values were clamped
    expect(int16[0]).toBe(-32768);
    expect(int16[2]).toBe(32767);
  });
});
