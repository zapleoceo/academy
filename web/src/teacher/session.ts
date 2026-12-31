export type TeacherLesson = Readonly<{ id: string; step: number | null; completed: boolean }>;
type MediaKind = 'microphone' | 'screen';
type MediaStatus = 'off' | 'requesting' | 'on';
type Capture = (signal: AbortSignal) => Promise<MediaStream>;

export type TeacherEvent =
  | { type: 'text'; text: string }
  | { type: 'turnComplete' | 'interrupted' | 'closed' | 'failed' | 'lessonChanged' | 'lessonConnecting' | 'farewell' }
  | { type: 'lessonReady'; remainingSeconds: number | null }
  | { type: 'limit'; remainingSeconds: number };

export interface TeacherConnection {
  sendText(text: string): void;
  setLesson(lesson: TeacherLesson | null): void;
  setMedia(kind: MediaKind, stream: MediaStream | null): void | Promise<void>;
  setPlaybackEnabled?(enabled: boolean): void | Promise<void>;
  /** Interrupt and discard queued audio for the current turn. */
  interrupt(): void;
  /** Discard queued audio after interruption confirmed by the server. */
  stopPlayback(): void;
  /** Detach media, discard playback and close the transport without persisting the conversation. */
  close(): void;
}

export type TeacherAdapter = {
  open(request: { signal: AbortSignal; lesson: TeacherLesson | null; onEvent: (event: TeacherEvent) => void }): Promise<TeacherConnection>;
  microphone?: Capture;
  playback?: boolean;
  interruptible?: boolean;
  fixedLesson?: boolean;
  /** Only expose an Academy-owned or verified source. A browser picker alone is not sufficient. */
  screen?: Capture;
};

type Message = { role: 'student' | 'teacher'; text: string };
type State = Readonly<{
  phase: 'idle' | 'connecting' | 'active';
  media: Readonly<Record<MediaKind, MediaStatus>>;
  playback: MediaStatus;
  /** The teacher is saying goodbye: the student can only listen or hang up. */
  leaving: boolean;
  messages: readonly Message[];
  notice: string | null;
  remainingSeconds: number | null;
}>;

const initial: State = { phase: 'idle', media: { microphone: 'off', screen: 'off' }, playback: 'off', leaving: false, messages: [], notice: null, remainingSeconds: null };
const stop = (tracks: readonly MediaStreamTrack[]): void => tracks.forEach((track) => track.stop());
const unavailable = 'Связь с преподавателем прервалась.';

/** One call in the current browser tab. App navigation changes context, never the transport. */
export class TeacherSession {
  private state = initial;
  private readonly listeners = new Set<() => void>();
  private call: AbortController | null = null;
  private connection: TeacherConnection | null = null;
  private readonly media: Partial<Record<MediaKind, { request: AbortController; tracks: MediaStreamTrack[] }>> = {};
  private lesson: TeacherLesson | null = null;
  private receiving = false;

  constructor(private readonly adapter: TeacherAdapter) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  snapshot = (): State => this.state;

  supports(kind: MediaKind): boolean {
    return this.adapter[kind] !== undefined;
  }

  get supportsPlayback(): boolean { return this.adapter.playback === true; }
  get supportsInterrupt(): boolean { return this.adapter.interruptible === true; }

  private update(change: Partial<State>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  async start(): Promise<void> {
    if (this.call) return;
    const call = new AbortController();
    this.call = call;
    this.update({ ...initial, phase: 'connecting' });
    try {
      const connection = await this.adapter.open({ signal: call.signal, lesson: this.lesson, onEvent: (event) => {
        if (this.call === call) this.receive(event);
      } });
      if (this.call !== call) {
        connection.close();
        return;
      }
      this.connection = connection;
      connection.setLesson(this.lesson);
      if (this.call === call) this.update({ phase: 'active' });
    } catch {
      if (this.call === call) this.hangUp('Не удалось подключиться к преподавателю.');
    }
  }

  setLesson(lesson: TeacherLesson | null): void {
    if (lesson?.id === this.lesson?.id && lesson?.step === this.lesson?.step && lesson?.completed === this.lesson?.completed) return;
    const changedScope = this.lesson?.id !== lesson?.id;
    // Reconstruct the payload explicitly, since runtime objects can have private extra fields.
    this.lesson = lesson && { id: lesson.id, step: lesson.step, completed: lesson.completed };
    if (this.connection) this.useConnection((connection) => connection.setLesson(this.lesson));
    else if (changedScope && this.call && this.adapter.fixedLesson) this.hangUp('Учебный раздел сменился. Можно начать новый разговор.');
  }

  private useConnection(action: (connection: TeacherConnection) => void): boolean {
    if (!this.connection) return false;
    try {
      action(this.connection);
      return true;
    } catch {
      this.hangUp(unavailable);
      return false;
    }
  }

  sendText(text: string): boolean {
    const message = text.trim();
    if (!message || !this.connection || this.state.phase !== 'active' || this.state.leaving) return false;
    this.receiving = false;
    this.update({ messages: [...this.state.messages, { role: 'student', text: message }] });
    return this.useConnection((connection) => connection.sendText(message));
  }

  interrupt(): void {
    this.receiving = false;
    this.useConnection((connection) => connection.interrupt());
  }

  private receive(event: TeacherEvent): void {
    switch (event.type) {
      case 'text': {
        const last = this.state.messages.at(-1);
        const messages: Message[] = this.receiving && last?.role === 'teacher'
          ? [...this.state.messages.slice(0, -1), { role: 'teacher', text: last.text + event.text }]
          : [...this.state.messages, { role: 'teacher', text: event.text }];
        this.receiving = true;
        this.update({ messages });
        break;
      }
      case 'interrupted':
        this.useConnection((connection) => connection.stopPlayback());
        this.receiving = false;
        break;
      case 'turnComplete':
        this.receiving = false;
        break;
      case 'closed':
        this.hangUp('Разговор завершён.');
        break;
      case 'lessonConnecting':
        this.stopMedia('microphone');
        this.stopMedia('screen');
        this.receiving = false;
        this.update({ phase: 'connecting', media: initial.media, remainingSeconds: null });
        break;
      case 'lessonReady':
        this.update({ phase: 'active', remainingSeconds: event.remainingSeconds, notice: null });
        break;
      case 'farewell':
        this.disableMedia('microphone');
        this.disableMedia('screen');
        this.receiving = false;
        this.update({ leaving: true, remainingSeconds: null, notice: 'Преподаватель подводит итог и прощается.' });
        break;
      case 'limit':
        this.update({ remainingSeconds: event.remainingSeconds });
        break;
      case 'lessonChanged':
        this.hangUp('Учебный раздел сменился. Можно начать новый разговор.');
        break;
      case 'failed':
        this.hangUp(unavailable);
        break;
    }
  }

  async enableMedia(kind: MediaKind): Promise<void> {
    const capture = this.adapter[kind];
    if (!this.connection || this.state.phase !== 'active' || this.state.leaving || this.media[kind] || !capture) return;
    const entry = { request: new AbortController(), tracks: [] as MediaStreamTrack[] };
    this.media[kind] = entry;
    this.update({ media: { ...this.state.media, [kind]: 'requesting' }, notice: null });
    try {
      const stream = await capture(entry.request.signal);
      const tracks = stream.getTracks();
      if (this.media[kind] !== entry) {
        stop(tracks);
        return;
      }
      entry.tracks = tracks;
      const trackKind = kind === 'microphone' ? 'audio' : 'video';
      if (!tracks.length || tracks.some((track) => track.readyState !== 'live' || track.kind !== trackKind)) throw new Error('Invalid media stream');
      for (const track of tracks) track.addEventListener('ended', () => this.disableMedia(kind), { once: true, signal: entry.request.signal });
      await this.connection?.setMedia(kind, stream);
      if (this.media[kind] === entry) {
        this.update({ media: { ...this.state.media, [kind]: 'on' } });
      }
    } catch {
      if (this.media[kind] === entry) {
        this.disableMedia(kind);
        if (this.connection) this.update({ notice: kind === 'microphone' ? 'Микрофон недоступен. Можно продолжить текстом.' : 'Показ страницы Академии недоступен. Можно продолжить текстом.' });
      }
    }
  }

  private stopMedia(kind: MediaKind): boolean {
    const entry = this.media[kind];
    if (!entry) return false;
    delete this.media[kind];
    entry.request.abort();
    stop(entry.tracks);
    return entry.tracks.length > 0;
  }

  disableMedia(kind: MediaKind): void {
    const wasAttached = this.stopMedia(kind);
    this.update({ media: { ...this.state.media, [kind]: 'off' } });
    if (wasAttached) this.useConnection((connection) => connection.setMedia(kind, null));
  }

  async togglePlayback(): Promise<void> {
    const connection = this.connection;
    if (!connection?.setPlaybackEnabled || this.state.playback === 'requesting') return;
    const enable = this.state.playback === 'off';
    this.update({ playback: enable ? 'requesting' : 'off', notice: null });
    try {
      await connection.setPlaybackEnabled(enable);
      if (this.connection === connection && enable) this.update({ playback: 'on' });
    } catch {
      if (this.connection === connection) this.update({ playback: 'off', notice: 'Звук недоступен. Можно продолжить текстом.' });
    }
  }

  hangUp = (notice: string | null = null): void => {
    const call = this.call;
    const connection = this.connection;
    this.call = null;
    this.connection = null;
    this.receiving = false;
    this.stopMedia('microphone');
    this.stopMedia('screen');
    call?.abort();
    this.update({ ...initial, notice });
    try {
      connection?.close();
    } catch {
      // The transport is no longer owned by this call and all local tracks are stopped.
    }
  };
}
