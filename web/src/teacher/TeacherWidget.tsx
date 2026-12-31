import { useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import type { TeacherLesson, TeacherSession } from './session';
import './teacher.css';

function TextTurn({ session }: { session: TeacherSession }) {
  const [text, setText] = useState('');
  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (session.sendText(text)) setText('');
  };
  return (
    <form className="teacher-turn" onSubmit={submit}>
      <label>Сообщение преподавателю<textarea value={text} onChange={(event) => setText(event.target.value)} rows={2} maxLength={2000} /></label>
      <button className="button small" disabled={!text.trim()}>Отправить</button>
    </form>
  );
}

export function TeacherWidget({ session, lesson }: { session: TeacherSession; lesson: TeacherLesson | null }) {
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
  const launcher = useRef<HTMLButtonElement>(null);
  const conversation = useRef<HTMLElement>(null);
  const { id, step, completed } = lesson ?? {};

  useLayoutEffect(() => {
    session.setLesson(id === undefined ? null : { id, step: step ?? null, completed: completed === true });
  }, [session, id, step, completed]);

  useLayoutEffect(() => {
    const stop = (): void => session.hangUp();
    window.addEventListener('pagehide', stop);
    return () => {
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, [session]);

  useLayoutEffect(() => {
    if (state.phase === 'connecting') conversation.current?.focus();
  }, [state.phase]);

  const start = (): void => {
    void session.start();
  };
  const hangUp = (): void => {
    session.hangUp();
    launcher.current?.focus();
  };

  if (state.phase === 'idle') {
    return (
      <div className="teacher-widget">
        {state.notice && <p role="status">{state.notice}</p>}
        <button ref={launcher} type="button" className="button small" onClick={start}>AI-преподаватель</button>
      </div>
    );
  }

  const controls = (['microphone', 'screen'] as const).filter((kind) => session.supports(kind));
  return (
    <section className="teacher-widget teacher-panel" aria-label="Разговор с AI-преподавателем" ref={conversation} tabIndex={-1}>
      <header>
        <strong>AI-преподаватель</strong>
        <button type="button" className="button small" onClick={hangUp}>Завершить разговор</button>
      </header>
      {state.phase === 'connecting' ? <p role="status">Подключаемся…</p> : (
        <>
          {((controls.length > 0 && !state.leaving) || session.supportsPlayback) && (
            <div className="teacher-controls">
              {!state.leaving && controls.map((kind) => {
                const current = state.media[kind];
                const label = kind === 'microphone' ? 'Микрофон' : 'Показ страницы Академии';
                const action = current === 'on' ? 'выключить' : current === 'requesting' ? 'отменить запрос' : 'включить';
                return (
                  <button key={kind} type="button" className="button small" aria-pressed={current === 'on'}
                    onClick={() => current === 'off' ? void session.enableMedia(kind) : session.disableMedia(kind)}>
                    {label} · {action}
                  </button>
                );
              })}
              {session.supportsPlayback && (
                <button type="button" className="button small" aria-pressed={state.playback === 'on'}
                  disabled={state.playback === 'requesting'} onClick={() => void session.togglePlayback()}>
                  Звук · {state.playback === 'on' ? 'выключить' : 'включить'}
                </button>
              )}
            </div>
          )}
          {state.notice && <p role="status">{state.notice}</p>}
          {state.remainingSeconds !== null && (
            <p role="status">Лимит текущего этапа: {Math.floor(state.remainingSeconds / 60)} мин {state.remainingSeconds % 60} сек.
              {lesson === null ? ' Вне урока — не более пяти минут.' : ' Лимит определяется уроком и оставшимся временем.'}
            </p>
          )}
          {state.messages.length > 0 && (
            <div className="teacher-transcript" role="log" aria-label="Реплики разговора">
              {state.messages.map(({ text, role }, index) => (
                <p key={index}><strong>{role === 'student' ? 'Ты' : 'Преподаватель'}</strong> {text}</p>
              ))}
            </div>
          )}
          {!state.leaving && <TextTurn session={session} />}
          {session.supportsInterrupt && <button type="button" className="button small" onClick={() => session.interrupt()}>Прервать ответ</button>}
        </>
      )}
    </section>
  );
}
