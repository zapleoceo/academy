import { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TeacherWidget } from '../src/teacher/TeacherWidget';
import { TeacherSession, type TeacherAdapter, type TeacherConnection, type TeacherEvent } from '../src/teacher/session';
import { Shell } from '../src/ui/Shell';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function source(kind: 'audio' | 'video') {
  const track = Object.assign(new EventTarget(), { kind, readyState: 'live', stop: vi.fn() });
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  return { track, stream };
}

function fake(overrides: Partial<TeacherAdapter> = {}) {
  const connection = {
    sendText: vi.fn<TeacherConnection['sendText']>(),
    setLesson: vi.fn<TeacherConnection['setLesson']>(),
    setMedia: vi.fn<TeacherConnection['setMedia']>(),
    interrupt: vi.fn(),
    stopPlayback: vi.fn(),
    close: vi.fn(),
  } satisfies TeacherConnection;
  const callbacks: Array<(event: TeacherEvent) => void> = [];
  const open = vi.fn<TeacherAdapter['open']>(async ({ onEvent }) => {
    callbacks.push(onEvent);
    return connection;
  });
  const session = new TeacherSession({ open, ...overrides });
  return { session, connection, open, callbacks };
}

function markup(page: 'home' | 'lesson' | 'lessonText', session?: TeacherSession): string {
  return renderToStaticMarkup(
    <Shell page={page} mainRef={createRef()} persistent account={{ status: 'guest', providers: [] }}
      onLogout={() => {}} onRetryTransfer={async () => {}} isImmersive={page === 'lesson'}
      teacher={session && <TeacherWidget session={session} lesson={null} />}><h1>Учебный материал</h1></Shell>,
  );
}

describe('преподаватель в оболочке Academy', () => {
  it('показывает преподавателя поверх обычного и полноэкранного урока только с адаптером', async () => {
    const { session } = fake();
    expect(markup('home')).not.toContain('AI-преподаватель');
    expect(markup('home', session)).toContain('AI-преподаватель');
    expect(markup('lesson', session)).toContain('AI-преподаватель');
    await session.start();
    const active = markup('lessonText', session);
    expect(active).toContain('Сообщение преподавателю');
    expect(active).toContain('Завершить разговор');
    expect(active).not.toContain('Микрофон');
    expect(active).not.toContain('Показ страницы Академии');
  });

  it('сохраняет соединение при смене страницы и отправляет только учебные поля', async () => {
    const { session, connection, open, callbacks } = fake();
    await session.start();
    const lesson = { id: '0.1', step: 2, completed: false, privateNotes: 'секрет' };
    session.setLesson(lesson);
    session.setLesson(lesson);
    session.setLesson({ ...lesson, step: 3, completed: true });
    session.setLesson(null);
    expect(open).toHaveBeenCalledOnce();
    expect(connection.setLesson.mock.calls).toEqual([[null], [{ id: '0.1', step: 2, completed: false }],
      [{ id: '0.1', step: 3, completed: true }], [null]]);
    expect(session.sendText('  Почему?  ')).toBe(true);
    expect(connection.sendText).toHaveBeenCalledWith('Почему?');
    callbacks[0]?.({ type: 'text', text: 'Первый' });
    callbacks[0]?.({ type: 'text', text: ' ответ' });
    expect(markup('home', session)).toContain('Первый ответ');
    session.interrupt();
    callbacks[0]?.({ type: 'interrupted' });
    expect(connection.interrupt).toHaveBeenCalledOnce();
    expect(connection.stopPlayback).toHaveBeenCalledOnce();
    session.hangUp();
    await session.start();
    callbacks[0]?.({ type: 'text', text: 'Устаревший ответ' });
    expect(markup('home', session)).not.toContain('Устаревший ответ');
  });

  it('разделяет согласия, оставляет текст при отказе и отключает отправку при остановке экрана', async () => {
    const display = source('video');
    const microphone = vi.fn(async () => { throw new Error('Permission denied'); });
    const screen = vi.fn(async () => display.stream);
    const { session, connection } = fake({ microphone, screen });
    await session.start();
    expect(microphone).not.toHaveBeenCalled();
    expect(screen).not.toHaveBeenCalled();
    await session.enableMedia('microphone');
    expect(screen).not.toHaveBeenCalled();
    expect(markup('lesson', session)).toContain('Микрофон недоступен. Можно продолжить текстом.');
    expect(session.sendText('Дальше текстом')).toBe(true);
    await session.enableMedia('screen');
    expect(microphone).toHaveBeenCalledOnce();
    expect(connection.setMedia).toHaveBeenLastCalledWith('screen', display.stream);
    expect(markup('lesson', session)).toMatch(/aria-pressed="true"[^>]*>Показ страницы Академии/);
    display.track.dispatchEvent(new Event('ended'));
    expect(display.track.stop).toHaveBeenCalledOnce();
    expect(connection.setMedia).toHaveBeenLastCalledWith('screen', null);
    expect(session.snapshot().phase).toBe('active');
  });

  it('останавливает медиа во время смены фазы и предупреждает о новом лимите', async () => {
    const microphone = source('audio');
    const { session, connection, callbacks } = fake({ microphone: async () => microphone.stream });
    await session.start();
    await session.enableMedia('microphone');
    callbacks[0]?.({ type: 'limit', remainingSeconds: 300 });
    expect(markup('home', session)).toContain('Вне урока — не более пяти минут');
    callbacks[0]?.({ type: 'lessonConnecting' });
    expect(microphone.track.stop).toHaveBeenCalledOnce();
    expect(session.snapshot().phase).toBe('connecting');
    expect(session.sendText('Не отправлять до готовности')).toBe(false);
    callbacks[0]?.({ type: 'lessonReady', remainingSeconds: 123 });
    expect(session.snapshot().phase).toBe('active');
    expect(session.snapshot().remainingSeconds).toBe(123);
    expect(session.sendText('Готово')).toBe(true);
    expect(connection.sendText).toHaveBeenCalledOnce();
  });

  it('во время прощания выключает микрофон и ввод, но оставляет реплики и отбой', async () => {
    const microphone = source('audio');
    const { session, connection, callbacks } = fake({ microphone: async () => microphone.stream });
    await session.start();
    await session.enableMedia('microphone');
    callbacks[0]?.({ type: 'farewell' });
    expect(microphone.track.stop).toHaveBeenCalledOnce();
    callbacks[0]?.({ type: 'text', text: 'Хорошо поработали' });
    const page = markup('home', session);
    expect(page).toContain('Хорошо поработали');
    expect(page).toContain('подводит итог');
    expect(page).toContain('Завершить разговор');
    expect(page).not.toContain('Сообщение преподавателю');
    expect(page).not.toContain('Микрофон');
    expect(session.sendText('Ещё вопрос')).toBe(false);
    expect(connection.sendText).not.toHaveBeenCalled();
    callbacks[0]?.({ type: 'closed' });
    expect(session.snapshot()).toMatchObject({ phase: 'idle', leaving: false });
  });

  it('останавливает уже включённый микрофон и любую выдачу экрана после отбоя', async () => {
    const microphone = source('audio');
    const display = source('video');
    const permission = deferred<MediaStream>();
    const screen = vi.fn((_signal: AbortSignal) => permission.promise);
    const { session, connection } = fake({ microphone: async () => microphone.stream, screen });
    await session.start();
    await session.enableMedia('microphone');
    const requesting = session.enableMedia('screen');
    session.hangUp();
    expect(screen.mock.calls[0]?.[0].aborted).toBe(true);
    expect(microphone.track.stop).toHaveBeenCalledOnce();
    expect(connection.close).toHaveBeenCalledOnce();
    permission.resolve(display.stream);
    await requesting;
    expect(display.track.stop).toHaveBeenCalledOnce();
    expect(connection.setMedia.mock.calls).toEqual([['microphone', microphone.stream]]);
    expect(session.snapshot()).toMatchObject({ phase: 'idle', messages: [], media: { microphone: 'off', screen: 'off' } });
  });

  it('закрывает поздно подключившийся транспорт после отмены', async () => {
    const opened = deferred<TeacherConnection>();
    const { session, connection } = fake({ open: () => opened.promise });
    const connecting = session.start();
    session.hangUp();
    opened.resolve(connection);
    await connecting;
    expect(connection.close).toHaveBeenCalledOnce();
    expect(connection.setLesson).not.toHaveBeenCalled();
    expect(session.snapshot().phase).toBe('idle');
  });
});
