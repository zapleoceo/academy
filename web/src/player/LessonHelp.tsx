import { useRef, useState } from 'react';
import { api } from '../account/api';
import type { Step } from '../content/steps';
import { lessonHint } from './lessonHint';
import type { Reaction } from './scene';

interface LessonHelpProps {
  lessonId: string;
  step: Step;
  reaction: Reaction | null;
  mentorStep?: number;
}

function Mentor({ lessonId, position }: { lessonId: string; position: number }) {
  const [pending, setPending] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const ask = async (intent: 'idea' | 'example'): Promise<void> => {
    if (pending) return;
    setPending(true);
    const fallback = 'Подходящий отрывок не найден или связь прервалась. Подсказка выше остаётся доступной.';
    try {
      const { passage } = await api.mentor(lessonId, position, intent);
      setReply(passage || fallback);
    } catch {
      setReply(fallback);
    } finally {
      setPending(false);
    }
  };
  return (
    <section className="help-state">
      <h3>AI-наставник</h3>
      <p>AI подбирает отрывок из этого урока и может ошибиться. По нажатию кнопки сервер получит номер шага и тип вопроса. Модель увидит только учебный текст и задачу подбора. Твои ответы и записи остаются вне запроса.</p>
      <div className="actions">
        <button type="button" className="button small" disabled={pending} onClick={() => void ask('idea')}>Объяснить мысль</button>
        <button type="button" className="button small" disabled={pending} onClick={() => void ask('example')}>Найти пример</button>
      </div>
      <p role="status">{pending ? 'Ищу в уроке…' : reply}</p>
    </section>
  );
}

/** Основное пояснение и разбор ошибки доступны отдельно от запроса в брокер. */
export function LessonHelp({ lessonId, step, reaction, mentorStep }: LessonHelpProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const mistake = reaction?.tone === 'wrong';
  return (
    <>
      <button type="button" className="lesson-help-open" aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}>{mistake ? 'Разобрать ошибку' : 'Подсказка'}</button>
      <dialog ref={dialog} className="lesson-help" aria-labelledby="help-title">
        <form method="dialog">
          <p>Урок {lessonId} · Подсказка из курса</p>
          <button type="submit" className="link-button">Закрыть</button>
        </form>
        <h2 id="help-title">{step.title}</h2>
        {reaction?.text && (
          <section>
            <h3>{mistake ? 'Где ошибка' : 'Разбор ответа'}</h3>
            <p>{reaction.text}</p>
          </section>
        )}
        <section>
          <h3>{step.kind === 'finish' ? 'Что запомнить' : 'Как разобраться'}</h3>
          <p>{lessonHint(step)}</p>
        </section>
        <details><summary>Прочитать условие ещё раз</summary><p>{step.say}</p></details>
        {mentorStep === undefined
          ? <p className="help-state">AI-наставник пока не подключён. Эти пояснения подготовлены для урока и доступны без микрофона.</p>
          : <Mentor lessonId={lessonId} position={mentorStep} />}
      </dialog>
    </>
  );
}
