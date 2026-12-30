import { useRef } from 'react';
import type { Step } from '../content/steps';
import { lessonHint } from './lessonHint';
import type { Reaction } from './scene';

interface LessonHelpProps {
  lessonId: string;
  step: Step;
  reaction: Reaction | null;
}

/** Локальный разбор работает и без подключения модели, ничего не отправляет. */
export function LessonHelp({ lessonId, step, reaction }: LessonHelpProps) {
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
        <p className="help-state">AI-наставник пока не подключён. Эти пояснения подготовлены для урока и доступны без микрофона.</p>
      </dialog>
    </>
  );
}
