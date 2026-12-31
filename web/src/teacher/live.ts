import { COURSE } from '../account/api';
import { TeacherAudio } from './audio';
import type { TeacherAdapter, TeacherConnection } from './session';

const MAX_CONTROL = 4096;
const SOCKET_BUFFER = 64_000;
const CLOSE_NORMAL = 1000;
// Academy gives the broker 45 seconds after start. Allow time for the browser WebSocket upgrade too.
const STARTUP_TIMEOUT_MS = 50_000;
// The server keeps the assessment and goodbye within 30 seconds and then hangs up.
const FAREWELL_TIMEOUT_MS = 35_000;

function liveUrl(href: string): URL | null {
  const url = new URL('/api/teacher/live', href);
  if (url.protocol === 'https:') url.protocol = 'wss:';
  else if (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) url.protocol = 'ws:';
  else return null;
  return url;
}

function frame(raw: string): Record<string, unknown> {
  if (raw.length > MAX_CONTROL + 256) return {};
  try {
    const result: unknown = JSON.parse(raw);
    return result && typeof result === 'object' && !Array.isArray(result) ? result as Record<string, unknown> : {};
  } catch { return {}; }
}

function openLive(url: URL, { signal, lesson, onEvent }: Parameters<TeacherAdapter['open']>[0]): Promise<TeacherConnection> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const requestId = crypto.randomUUID();
    const socket = new WebSocket(url);
    socket.binaryType = 'arraybuffer';
    const events = new AbortController();
    const audio = new TeacherAudio();
    let scope = lesson?.id ?? null;
    let transitioning = false;
    let leaving = false;
    let ready = false;
    let closed = false;
    let micEnabled = false;
    let timeout: ReturnType<typeof setTimeout>;

    const send = (value: object): void => {
      if (socket.readyState !== WebSocket.OPEN) throw new Error('Teacher transport closed');
      socket.send(JSON.stringify(value));
    };
    const finish = (reason?: 'closed' | 'failed' | 'lessonChanged'): void => {
      if (closed) return;
      closed = true;
      micEnabled = false;
      clearTimeout(timeout);
      events.abort();
      audio.close();
      if (socket.readyState === WebSocket.OPEN) {
        try { send({ type: 'end' }); } catch { /* Close still releases the transport. */ }
      }
      if (socket.readyState < WebSocket.CLOSING) socket.close(CLOSE_NORMAL);
      if (!ready) reject(new Error('Teacher transport unavailable'));
      else if (reason) onEvent({ type: reason });
    };
    const stopMic = (): void => {
      const wasEnabled = micEnabled;
      micEnabled = false;
      audio.stopMicrophone();
      if (wasEnabled && socket.readyState === WebSocket.OPEN) send({ type: 'microphone', enabled: false });
    };
    const farewell = (): void => {
      if (leaving) return;
      leaving = true;
      timeout = setTimeout(() => finish('closed'), FAREWELL_TIMEOUT_MS);
      onEvent({ type: 'farewell' });
    };
    const connection: TeacherConnection = {
      sendText(text) {
        if (transitioning || leaving) return;
        // Keep the server's JSON envelope within its text-frame limit, including escaped controls.
        const clean = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF]/gu, '').trim();
        if (clean) send({ type: 'text', text: clean.slice(0, 2000) });
      },
      setLesson(current) {
        if (leaving || (current?.id ?? null) === scope) return;
        if (scope === null && current && !transitioning) {
          // The server reserves the lesson phase on the same call, then closes the old
          // provider before dialing another. Do not send anything while it switches.
          stopMic();
          audio.stopPlayback();
          transitioning = true;
          scope = current.id;
          onEvent({ type: 'lessonConnecting' });
          timeout = setTimeout(() => finish('failed'), STARTUP_TIMEOUT_MS);
          send({ type: 'enter_lesson', course: COURSE, lesson: scope,
            ...(current.step == null ? {} : { step: current.step }) });
        } else if (!transitioning) {
          // The teacher assesses the lesson and says goodbye before the server hangs up.
          stopMic();
          audio.stopPlayback();
          send({ type: 'leave_lesson' });
          farewell();
        } else finish('lessonChanged');
      },
      setMedia(kind, stream) {
        if (kind !== 'microphone' || closed || transitioning) return;
        if (stream === null) { stopMic(); return; }
        if (leaving) return;
        return audio.startMicrophone(stream, (buffer) => {
          if (micEnabled && socket.readyState === WebSocket.OPEN && socket.bufferedAmount < SOCKET_BUFFER) {
            try { socket.send(buffer); } catch { finish('failed'); }
          }
        }).then((attached) => {
          if (closed || transitioning || leaving || !attached || stream.getTracks().every(track => track.readyState !== 'live')) return;
          send({ type: 'microphone', enabled: true });
          micEnabled = true;
        });
      },
      setPlaybackEnabled: (enabled) => audio.setPlaybackEnabled(enabled),
      interrupt: () => audio.stopPlayback(),
      stopPlayback: () => audio.stopPlayback(),
      close: () => finish(),
    };
    const options = { signal: events.signal };
    signal.addEventListener('abort', () => finish(), options);
    timeout = setTimeout(() => finish('failed'), STARTUP_TIMEOUT_MS);
    socket.addEventListener('open', () => {
      try {
        send({ type: 'start', request_id: requestId,
          ...(scope === null ? {} : { course: COURSE, lesson: scope, ...(lesson?.step == null ? {} : { step: lesson.step }) }) });
      } catch { finish('failed'); }
    }, options);
    socket.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
      if (data instanceof ArrayBuffer) {
        if (transitioning) return; // A final audio packet from the old phase is discarded.
        if (ready) audio.play(data);
        else finish('failed');
        return;
      }
      if (typeof data !== 'string') return;
      const event = frame(data);
      if (!ready || transitioning) {
        if (transitioning && event.type !== 'ready') return; // Old phase control frames cannot leak into the new one.
        if (event.type !== 'ready' || event.input_rate_hz !== 16_000 || event.output_rate_hz !== 24_000 ||
            typeof event.deadline !== 'number' || !Number.isFinite(event.deadline) || event.deadline <= 0) {
          finish('failed');
          return;
        }
        const remaining = typeof event.remaining_seconds === 'number' && Number.isInteger(event.remaining_seconds) &&
          event.remaining_seconds >= 0 && event.remaining_seconds <= 540 ? event.remaining_seconds : null;
        clearTimeout(timeout);
        if (transitioning) {
          transitioning = false;
          onEvent({ type: 'lessonReady', remainingSeconds: remaining });
        } else {
          ready = true;
          if (remaining !== null) onEvent({ type: 'limit', remainingSeconds: remaining });
          resolve(connection);
        }
      } else if (event.type === 'transcript' && event.role === 'assistant' && typeof event.text === 'string') {
        onEvent({ type: 'text', text: event.text });
      } else if (event.type === 'interrupted') {
        audio.stopPlayback();
        onEvent({ type: 'interrupted' });
      } else if (event.type === 'farewell') {
        audio.stopPlayback(); // The goodbye must fit into the time that is left.
        farewell();
      } else if (event.type === 'turn_complete') {
        onEvent({ type: 'turnComplete' });
      }
    }, options);
    socket.addEventListener('close', ({ code }) => finish(code === CLOSE_NORMAL ? 'closed' : 'failed'), options);
    socket.addEventListener('error', () => finish('failed'), options);
  });
}

export function browserTeacherAdapter(): TeacherAdapter | undefined {
  const url = liveUrl(window.location.href);
  if (!url || typeof WebSocket !== 'function') return undefined;
  const playback = typeof AudioContext === 'function';
  const capture = playback && typeof AudioWorkletNode === 'function' && !!navigator.mediaDevices?.getUserMedia;
  return {
    playback,
    fixedLesson: true,
    open: (request) => openLive(url, request),
    microphone: capture ? async (signal) => {
      signal.throwIfAborted();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (signal.aborted) {
        stream.getTracks().forEach((track) => track.stop());
        signal.throwIfAborted();
      }
      return stream;
    } : undefined,
  };
}
