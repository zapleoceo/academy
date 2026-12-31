/* Capture and downsample off the UI thread. The worklet never plays the mic. */
class TeacherPcmCapture extends AudioWorkletProcessor {
  samplesPerOutput = sampleRate / 16000;
  remaining = this.samplesPerOutput;
  sum = 0;
  frame = new DataView(new ArrayBuffer(640)); // 20 ms of mono PCM16 at 16 kHz.
  offset = 0;

  process(inputs) {
    for (const sample of inputs[0]?.[0] ?? []) {
      let available = 1;
      while (available > 1e-9) {
        const share = Math.min(available, this.remaining);
        this.sum += share * sample;
        this.remaining -= share;
        available -= share;
        if (this.remaining > 1e-9) continue;
        const normalized = Math.max(-1, Math.min(1, this.sum / this.samplesPerOutput));
        this.frame.setInt16(this.offset, normalized * (normalized < 0 ? 32768 : 32767), true);
        this.offset += 2;
        this.remaining = this.samplesPerOutput;
        this.sum = 0;
        if (this.offset === this.frame.byteLength) {
          const buffer = this.frame.buffer;
          this.port.postMessage(buffer, [buffer]);
          this.frame = new DataView(new ArrayBuffer(640));
          this.offset = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('academy-teacher-pcm', TeacherPcmCapture);
