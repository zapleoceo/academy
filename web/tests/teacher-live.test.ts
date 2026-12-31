import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { browserTeacherAdapter } from '../src/teacher/live';
import type { TeacherEvent } from '../src/teacher/session';

class Socket extends EventTarget {
  static OPEN = 1;
  static CLOSING = 2;
  static latest: Socket;
  readyState = 0;
  bufferedAmount = 0;
  binaryType = 'blob';
  sent: Array<object | ArrayBuffer> = [];

  constructor(readonly address: URL) {
    super();
    Socket.latest = this;
  }

  open() {
    this.readyState = Socket.OPEN;
    this.dispatchEvent(new Event('open'));
  }

  send(value: string | ArrayBuffer) {
    this.sent.push(typeof value === 'string' ? JSON.parse(value) : value);
  }

  receive(value: object | ArrayBuffer) {
    this.dispatchEvent(new MessageEvent('message', { data: value instanceof ArrayBuffer ? value : JSON.stringify(value) }));
  }

  close = vi.fn(() => { this.readyState = 3; });
}

class Audio {
  static contexts: Audio[] = [];
  state = 'running';
  destination = {};
  currentTime = 0;
  sound = new Float32Array(2);
  input = { connect: vi.fn(), disconnect: vi.fn() };
  player = { connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), buffer: null, onended: null };
  audioWorklet = { addModule: vi.fn(async () => {}) };

  constructor() { Audio.contexts.push(this); }
  resume = vi.fn(async () => {});
  close = vi.fn(async () => {});
  createMediaStreamSource = vi.fn(() => this.input);
  createBuffer = vi.fn(() => ({ getChannelData: () => this.sound }));
  createBufferSource = vi.fn(() => this.player);
}

class Encoder {
  static latest: Encoder;
  port = { onmessage: null as ((message: { data: ArrayBuffer }) => void) | null, close: vi.fn() };
  connect = vi.fn();
  disconnect = vi.fn();
  constructor() { Encoder.latest = this; }
}

function harness(href = 'https://academy.example/#/lesson/0.1') {
  Audio.contexts = [];
  const track = { readyState: 'live', stop: vi.fn() };
  const stream = { getTracks: () => [track] };
  const capture = vi.fn(async () => stream);
  vi.stubGlobal('window', { location: { href } });
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: capture } });
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('AudioContext', Audio);
  vi.stubGlobal('AudioWorkletNode', Encoder);
  return { adapter: browserTeacherAdapter(), capture, track };
}

const ready = { type: 'ready', deadline: 2_000_000_000, input_rate_hz: 16000, output_rate_hz: 24000 };
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('uses only the Academy origin, waits for READY and does not start media or unsupported controls', async () => {
  const { adapter, capture } = harness();
  expect(adapter).toBeDefined();
  expect(adapter?.screen).toBeUndefined();
  expect(adapter?.interruptible).toBeUndefined();
  const events: TeacherEvent[] = [];
  const opening = adapter!.open({ signal: new AbortController().signal,
    lesson: { id: '0.1', step: 2, completed: false }, onEvent: event => events.push(event) });
  const socket = Socket.latest;
  expect(socket.address.href).toBe('wss://academy.example/api/teacher/live');
  expect(capture).not.toHaveBeenCalled();
  expect(Audio.contexts).toHaveLength(0);
  socket.open();
  expect(socket.sent).toEqual([{ type: 'start', request_id: expect.stringMatching(/^[\w-]{22,128}$/), course: 'finance', lesson: '0.1', step: 2 }]);
  socket.receive(ready);
  const connection = await opening;
  socket.receive({ type: 'transcript', role: 'user', text: 'Ignored' });
  socket.receive({ type: 'transcript', role: 'assistant', text: 'Ответ' });
  socket.receive({ type: 'turn_complete' });
  connection.sendText('  Вопрос ');
  connection.setLesson({ id: '0.1', step: 3, completed: true });
  expect(socket.sent.at(-1)).toEqual({ type: 'text', text: 'Вопрос' });
  connection.setLesson({ id: '0.2', step: 0, completed: false });
  expect(socket.sent.at(-1)).toEqual({ type: 'leave_lesson' });
  expect(socket.close).not.toHaveBeenCalled();
  expect(events).toEqual([{ type: 'text', text: 'Ответ' }, { type: 'turnComplete' }, { type: 'farewell' }]);
  expect(Socket.latest).toBe(socket);
  expect(browserTeacherAdapter()?.screen).toBeUndefined();
  expect(harness('http://remote.example/#/').adapter).toBeUndefined();
});

it.each([30_000, 44_000])('accepts Broker READY after %i ms without dropping the call', async (delay) => {
  vi.useFakeTimers();
  const { adapter } = harness();
  const opening = adapter!.open({ signal: new AbortController().signal, lesson: null, onEvent: vi.fn() });
  void opening.catch(() => {});
  const socket = Socket.latest;
  socket.open();
  await vi.advanceTimersByTimeAsync(delay);
  expect(socket.close).not.toHaveBeenCalled();
  socket.receive(ready);
  const connection = await opening;
  connection.close();
  expect(socket.sent.at(-1)).toEqual({ type: 'end' });
});

it('closes a transport that fails to reach READY within the startup deadline', async () => {
  vi.useFakeTimers();
  const { adapter } = harness();
  const opening = adapter!.open({ signal: new AbortController().signal, lesson: null, onEvent: vi.fn() });
  const failure = opening.catch((error: unknown) => error);
  const socket = Socket.latest;
  socket.open();
  await vi.advanceTimersByTimeAsync(49_999);
  expect(socket.close).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(await failure).toMatchObject({ message: 'Teacher transport unavailable' });
  expect(socket.sent.at(-1)).toEqual({ type: 'end' });
  expect(socket.close).toHaveBeenCalledOnce();
});

it('keeps input and output consent separate, sends PCM only after enable and cleans both on abort', async () => {
  const { adapter, capture } = harness();
  const controller = new AbortController();
  const opening = adapter!.open({ signal: controller.signal, lesson: null, onEvent: vi.fn() });
  const socket = Socket.latest;
  socket.open();
  socket.receive(ready);
  const connection = await opening;
  const pcm = new Uint8Array([0, 128, 255, 127]).buffer;
  socket.receive(pcm);
  expect(Audio.contexts).toHaveLength(0);
  await connection.setPlaybackEnabled!(true);
  socket.receive(pcm);
  const output = Audio.contexts[0]!;
  expect(output.createBuffer).toHaveBeenCalledWith(1, 2, 24_000);
  expect(Array.from(output.sound)).toEqual([-1, 32767 / 32768]);
  expect(capture).not.toHaveBeenCalled();
  socket.receive({ type: 'interrupted' });
  expect(output.player.stop).toHaveBeenCalledOnce();

  // Fourteen seconds arriving at once play in full, one after another, until interrupted.
  output.player.start.mockClear();
  output.player.stop.mockClear();
  for (let second = 0; second < 14; second++) socket.receive(new ArrayBuffer(48_000));
  expect(output.player.start).toHaveBeenCalledTimes(14);
  expect(output.player.start.mock.calls.at(-1)![0]).toBeCloseTo(13.015);
  socket.receive({ type: 'interrupted' });
  expect(output.player.stop).toHaveBeenCalled();

  const microphone = await adapter!.microphone!(controller.signal);
  await connection.setMedia('microphone', microphone);
  const input = Audio.contexts[1]!;
  expect(input.audioWorklet.addModule).toHaveBeenCalledOnce();
  expect(socket.sent.at(-1)).toEqual({ type: 'microphone', enabled: true });
  Encoder.latest.port.onmessage?.({ data: pcm });
  expect(socket.sent.at(-1)).toBe(pcm);
  socket.bufferedAmount = 64_000;
  const sent = socket.sent.length;
  Encoder.latest.port.onmessage?.({ data: pcm });
  expect(socket.sent).toHaveLength(sent);
  controller.abort();
  expect(input.close).toHaveBeenCalledOnce();
  expect(output.close).toHaveBeenCalledOnce();
  expect(Encoder.latest.port.close).toHaveBeenCalledOnce();
  expect(socket.sent.at(-1)).toEqual({ type: 'end' });
  expect(socket.close).toHaveBeenCalledOnce();
});

it('aborts a handshake and stops a permission grant that arrives after cancellation', async () => {
  const { adapter, track } = harness();
  const controller = new AbortController();
  const opening = adapter!.open({ signal: controller.signal, lesson: null, onEvent: vi.fn() });
  const socket = Socket.latest;
  socket.open();
  const permission = adapter!.microphone!(controller.signal);
  controller.abort();
  await expect(opening).rejects.toThrow('Teacher transport unavailable');
  await expect(permission).rejects.toMatchObject({ name: 'AbortError' });
  expect(track.stop).toHaveBeenCalledOnce();
  expect(socket.sent.at(-1)).toEqual({ type: 'end' });
});

it('encodes 48 kHz mic input as little-endian 16 kHz mono in twenty millisecond frames', () => {
  const emitted = vi.fn<(frame: ArrayBuffer) => void>();
  const source = readFileSync(new URL('../src/teacher/pcm-capture.js', import.meta.url), 'utf8');
  type Processor = new () => { process(inputs: Float32Array[][]): void };
  let capture: Processor | undefined;
  const base = class { port = { postMessage: emitted }; };
  new Function('AudioWorkletProcessor', 'sampleRate', 'registerProcessor', source)(
    base, 48_000, (name: string, type: Processor) => {
      expect(name).toBe('academy-teacher-pcm');
      capture = type;
    },
  );
  const input = new capture!();
  for (let at = 0; at < 960; at += 128) {
    input.process([[new Float32Array(Math.min(128, 960 - at)).fill(-0.5)]]);
  }
  expect(emitted).toHaveBeenCalledOnce();
  expect(emitted.mock.calls[0]?.[0].byteLength).toBe(640);
  const pcm = new DataView(emitted.mock.calls[0]![0]);
  expect(pcm.getInt16(0, true)).toBe(-16_384);
  expect(pcm.getInt16(638, true)).toBe(-16_384);
});


it('switches an outside call to one authorized lesson without opening a new browser socket', async () => {
  const { adapter } = harness();
  const events: TeacherEvent[] = [];
  const opening = adapter!.open({ signal: new AbortController().signal,
    lesson: null, onEvent: event => events.push(event) });
  const socket = Socket.latest;
  socket.open();
  socket.receive({ ...ready, remaining_seconds: 300 });
  const connection = await opening;
  connection.setLesson({ id: '0.1', step: 2, completed: false });
  expect(socket.sent.at(-1)).toEqual({ type: 'enter_lesson', course: 'finance', lesson: '0.1', step: 2 });
  const sent = socket.sent.length;
  connection.sendText('Cannot send during transition');
  socket.receive({ type: 'transcript', role: 'assistant', text: 'Old phase' });
  expect(socket.sent).toHaveLength(sent);
  expect(events).toEqual([{ type: 'limit', remainingSeconds: 300 }, { type: 'lessonConnecting' }]);
  socket.receive({ ...ready, remaining_seconds: 123 });
  expect(events.at(-1)).toEqual({ type: 'lessonReady', remainingSeconds: 123 });
  connection.sendText('Lesson question');
  expect(socket.sent.at(-1)).toEqual({ type: 'text', text: 'Lesson question' });
  connection.setLesson({ id: '0.1', step: 3, completed: true });
  expect(socket.sent.filter(frame => 'type' in frame && frame.type === 'enter_lesson')).toHaveLength(1);
  expect(Socket.latest).toBe(socket);
  connection.setLesson(null);
  expect(socket.sent.at(-1)).toEqual({ type: 'leave_lesson' });
  expect(events.at(-1)).toEqual({ type: 'farewell' });
});

it('plays the goodbye after leaving a lesson, sends nothing more and closes with the server', async () => {
  vi.useFakeTimers();
  const { adapter } = harness();
  const events: TeacherEvent[] = [];
  const opening = adapter!.open({ signal: new AbortController().signal,
    lesson: { id: '0.1', step: 2, completed: false }, onEvent: event => events.push(event) });
  const socket = Socket.latest;
  socket.open();
  socket.receive(ready);
  const connection = await opening;
  await connection.setPlaybackEnabled!(true);
  connection.setLesson(null);
  const sent = socket.sent.length;
  connection.sendText('Too late');
  connection.setLesson({ id: '0.2', step: 0, completed: false });
  socket.receive({ type: 'farewell' });
  socket.receive(new ArrayBuffer(4));
  expect(Audio.contexts[0]!.player.start).toHaveBeenCalledOnce();
  socket.receive({ type: 'transcript', role: 'assistant', text: 'До встречи' });
  expect(socket.sent).toHaveLength(sent);
  expect(events).toEqual([{ type: 'farewell' }, { type: 'text', text: 'До встречи' }]);
  await vi.advanceTimersByTimeAsync(34_999);
  expect(socket.close).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(socket.close).toHaveBeenCalledOnce();
  expect(events.at(-1)).toEqual({ type: 'closed' });
});
