import captureModule from './pcm-capture.js?url&no-inline';

const OUTPUT_RATE = 24_000;
// The model sends an answer several times faster than it sounds. A short buffer cut most of it;
// interruption and hang-up clear the queue, so this only bounds a runaway answer.
const MAX_SOUND_BUFFER = 120;

const dispose = (context: AudioContext): void => { void context.close().catch(() => {}); };

export class TeacherAudio {
  private capture: AudioContext | null = null;
  private releaseCapture: (() => void) | null = null;
  private output: AudioContext | null = null;
  private next = 0;
  private readonly queued = new Set<AudioBufferSourceNode>();

  async startMicrophone(stream: MediaStream, send: (buffer: ArrayBuffer) => void): Promise<boolean> {
    this.stopMicrophone();
    const context = new AudioContext();
    this.capture = context;
    try {
      await context.resume();
      await context.audioWorklet.addModule(captureModule);
      if (this.capture !== context) return false;
      const input = context.createMediaStreamSource(stream);
      const encoder = new AudioWorkletNode(context, 'academy-teacher-pcm', {
        channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1],
      });
      this.releaseCapture = () => {
        encoder.port.onmessage = null;
        encoder.port.close();
        input.disconnect();
        encoder.disconnect();
      };
      encoder.port.onmessage = ({ data }) => {
        if (this.capture === context && data instanceof ArrayBuffer) send(data);
      };
      encoder.connect(context.destination);
      input.connect(encoder);
      return true;
    } catch (error) {
      if (this.capture !== context) return false;
      this.stopMicrophone();
      throw error;
    }
  }

  stopMicrophone(): void {
    const context = this.capture;
    this.capture = null;
    this.releaseCapture?.();
    this.releaseCapture = null;
    if (context) dispose(context);
  }

  async setPlaybackEnabled(enabled: boolean): Promise<void> {
    const previous = this.output;
    if (!enabled) {
      this.stopPlayback();
      this.output = null;
      if (previous) dispose(previous);
      return;
    }
    if (previous) return;
    // Called directly from the student’s sound toggle, inside the user gesture.
    const output = new AudioContext();
    this.output = output;
    try {
      await output.resume();
    } catch (error) {
      if (this.output !== output) return;
      this.output = null;
      dispose(output);
      throw error;
    }
  }

  play(frame: ArrayBuffer): void {
    const output = this.output;
    if (!output || output.state !== 'running' || !frame.byteLength || frame.byteLength % 2) return;
    const duration = frame.byteLength / 2 / OUTPUT_RATE;
    const at = Math.max(this.next, output.currentTime + 0.015);
    if (at + duration - output.currentTime > MAX_SOUND_BUFFER) return;
    const pcm = new DataView(frame);
    const buffer = output.createBuffer(1, frame.byteLength / 2, OUTPUT_RATE);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < channel.length; index++) channel[index] = pcm.getInt16(index * 2, true) / 32768;
    const player = output.createBufferSource();
    player.buffer = buffer;
    player.connect(output.destination);
    player.onended = () => {
      this.queued.delete(player);
      player.disconnect();
    };
    player.start(at);
    this.queued.add(player);
    this.next = at + duration;
  }

  stopPlayback(): void {
    for (const player of this.queued) {
      player.onended = null;
      player.stop();
      player.disconnect();
    }
    this.queued.clear();
    this.next = 0;
  }

  close(): void {
    this.stopMicrophone();
    void this.setPlaybackEnabled(false);
  }
}
