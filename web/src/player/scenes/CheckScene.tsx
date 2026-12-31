import { useEffect, useRef, useState } from 'react';
import { checkAnswer } from '../../content/check';
import { lessonPassScore } from '../../content/plan';
import type { LessonResult } from '../../content/progress';
import type { CheckStep } from '../../content/steps';
import type { QuizItem } from '../../content/types';
import type { SceneProps } from '../scene';

interface CheckSceneProps extends SceneProps<CheckStep> {
  item: string;
  questions: QuizItem[];
  onResult: (result: LessonResult) => void;
}

/** Вопрос с ошибкой возвращается в конец. Зачёт: две трети верных, как и на сервере. */
export function CheckScene({ item, questions, onReact, onResult }: CheckSceneProps) {
  const [queue, setQueue] = useState(() => questions.map((_, index) => index));
  const [answers, setAnswers] = useState<readonly (number | null)[]>(() => questions.map(() => null));
  const [picked, setPicked] = useState<number | null>(null);
  const [isRepeat, setRepeat] = useState(false);
  const [rights, setRights] = useState<Record<number, number>>({});
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const index = queue[0];
  const question = index === undefined ? undefined : questions[index];
  const isRight = (answer: number | null, position: number): boolean => answer !== null && answer === rights[position];

  const advance = (given: readonly (number | null)[], known: Record<number, number>): void => {
    if (index === undefined) return;
    const rest = queue.slice(1);
    const next = given[index] === known[index] ? rest : [...rest, index];
    setRepeat(next[0] !== undefined && given[next[0]] !== null);
    setQueue(next);
    setPicked(null);
    onReact(null);
  };

  const pick = async (option: number): Promise<void> => {
    if (!question || index === undefined || picked !== null || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      const verdict = await checkAnswer(item, questions, index, option);
      if (!active.current) return;
      const known = { ...rights, [index]: verdict.correct };
      setRights(known);
      const isCorrect = option === verdict.correct;
      const next = answers.with(index, option);
      const correct = next.filter((answer, position) => answer !== null && answer === known[position]).length;
      const isPassed = next.every((answer) => answer !== null) && correct >= lessonPassScore(questions.length);
      setPicked(option);
      setAnswers(next);
      if (isPassed) onResult({ correct, total: questions.length, answers: next.map((answer) => answer ?? 0) });
      onReact({
        text: verdict.explanation,
        tone: isCorrect ? 'right' : 'wrong', mood: isCorrect ? 'happy' : 'think', isDone: isPassed,
        action: correct === questions.length ? undefined : {
          label: isPassed ? 'Исправить ошибку' : queue.length > 1 ? 'Следующий вопрос' : 'Ответить ещё раз',
          run: () => advance(next, known),
        },
      });
    } catch {
      if (active.current) setError(true);
    } finally {
      pending.current = false;
      if (active.current) setBusy(false);
    }
  };

  return (
    <div className="check" aria-busy={busy}>
      {error && <p role="alert">Ответ не проверен. Проверь соединение и выбери ответ ещё раз.</p>}
      <ul className="lamps" aria-label={`Верных ответов: ${answers.filter(isRight).length} из ${questions.length}`}>
        {answers.map((answer, position) => <li key={position} data-lit={isRight(answer, position)} />)}
      </ul>
      {question && (
        <>
          <h2>{isRepeat && <small>Вопрос вернулся. </small>}{question.question}</h2>
          <div className="signs">
            {question.options.map((option, position) => {
              const verdict = picked === null ? undefined : position === rights[index ?? -1] && picked === position ? 'right' : picked === position ? 'wrong' : undefined;
              return (
                <button key={option} type="button" className="sign" disabled={busy} aria-disabled={picked !== null} aria-pressed={picked === position}
                  data-verdict={verdict} onClick={() => void pick(position)}>{option}</button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
