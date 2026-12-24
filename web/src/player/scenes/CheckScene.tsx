import { useState } from 'react';
import { lessonPassScore } from '../../content/plan';
import type { LessonResult } from '../../content/progress';
import type { CheckStep } from '../../content/steps';
import type { QuizQuestion } from '../../content/types';
import type { SceneProps } from '../scene';

interface CheckSceneProps extends SceneProps<CheckStep> {
  questions: QuizQuestion[];
  onResult: (result: LessonResult) => void;
}

/** Вопрос с ошибкой возвращается в конец. Зачёт: две трети верных, как и на сервере. */
export function CheckScene({ questions, onReact, onResult }: CheckSceneProps) {
  const [queue, setQueue] = useState(() => questions.map((_, index) => index));
  const [answers, setAnswers] = useState<readonly (number | null)[]>(() => questions.map(() => null));
  const [picked, setPicked] = useState<number | null>(null);
  const [isRepeat, setRepeat] = useState(false);
  const index = queue[0];
  const question = index === undefined ? undefined : questions[index];
  const isRight = (answer: number | null, position: number): boolean => answer === questions[position]?.correct;

  const advance = (given: readonly (number | null)[]): void => {
    if (index === undefined) return;
    const rest = queue.slice(1);
    const next = isRight(given[index] ?? null, index) ? rest : [...rest, index];
    setRepeat(next[0] !== undefined && given[next[0]] !== null);
    setQueue(next);
    setPicked(null);
    onReact(null);
  };

  const pick = (option: number): void => {
    if (!question || index === undefined || picked !== null) return;
    const isCorrect = option === question.correct;
    const next = answers.with(index, option);
    const correct = next.filter(isRight).length;
    const isPassed = next.every((answer) => answer !== null) && correct >= lessonPassScore(questions.length);
    setPicked(option);
    setAnswers(next);
    if (isPassed) onResult({ correct, total: questions.length, answers: next.map((answer) => answer ?? 0) });
    onReact({
      text: isCorrect ? question.explainCorrect : question.explainWrong,
      tone: isCorrect ? 'right' : 'wrong', mood: isCorrect ? 'happy' : 'think', isDone: isPassed,
      action: { label: queue.length > 1 ? 'Следующий вопрос' : 'Ответить ещё раз', run: () => advance(next) },
    });
  };

  /** Урок уже засчитан, но вопрос с ошибкой ещё ждёт: ответить можно по желанию. */
  const canFix = picked !== null && answers.every((answer) => answer !== null) && answers.filter(isRight).length < questions.length
    && answers.filter(isRight).length >= lessonPassScore(questions.length);

  return (
    <div className="check">
      <ul className="lamps" aria-label={`Верных ответов: ${answers.filter(isRight).length} из ${questions.length}`}>
        {answers.map((answer, position) => <li key={position} data-lit={isRight(answer, position)} />)}
      </ul>
      {question && (
        <>
          <h2>{isRepeat && <small>Вопрос вернулся. </small>}{question.question}</h2>
          <div className="signs">
            {question.options.map((option, position) => {
              const verdict = picked === null ? undefined : position === question.correct && picked === position ? 'right' : picked === position ? 'wrong' : undefined;
              return (
                <button key={option} type="button" className="sign" aria-disabled={picked !== null} aria-pressed={picked === position}
                  data-verdict={verdict} onClick={() => pick(position)}>{option}</button>
              );
            })}
          </div>
          {canFix && <button type="button" className="button" onClick={() => advance(answers)}>Исправить вопрос с ошибкой</button>}
        </>
      )}
    </div>
  );
}
