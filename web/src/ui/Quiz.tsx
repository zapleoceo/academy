import { useState, type ReactNode } from 'react';
import type { LessonResult } from '../content/progress';
import type { QuizQuestion } from '../content/types';
import { href } from '../lib/route';

interface QuestionProps {
  number: number;
  question: QuizQuestion;
  answer: number | null;
  onAnswer: (option: number) => void;
}

function optionState(question: QuizQuestion, answer: number | null, option: number): string | undefined {
  if (answer === null) return undefined;
  if (option === question.correct) return 'correct';
  return option === answer ? 'wrong' : 'other';
}

const MARKS: Record<string, string> = { correct: 'Верно', wrong: 'Твой ответ' };

/** Многие объяснения сами начинаются с «Верно» или «Нет»: второй раз вердикт не пишем. */
const hasOwnVerdict = (text: string): boolean => /^(да|верно|правильно|нет|неверно)[.,:! ]/i.test(text);

function Question({ number, question, answer, onAnswer }: QuestionProps) {
  const isCorrect = answer === question.correct;
  const explanation = isCorrect ? question.explainCorrect : question.explainWrong;
  return (
    <fieldset className="question">
      <legend>{number}. {question.question}</legend>
      {question.options.map((option, index) => {
        const state = optionState(question, answer, index);
        return (
          // aria-disabled вместо disabled: иначе после ответа фокус клавиатуры теряется.
          <button key={index} type="button" className="option" data-state={state} aria-disabled={answer !== null}
            onClick={() => answer === null && onAnswer(index)}>
            <span>{option}</span>
            {state && MARKS[state] && <span className="option-mark">{MARKS[state]}</span>}
          </button>
        );
      })}
      <div aria-live="polite">
        {answer !== null && (
          <p className="explanation" data-correct={isCorrect}>
            {!hasOwnVerdict(explanation) && <strong>{isCorrect ? 'Верно. ' : 'Неверно. '}</strong>}
            {explanation}
          </p>
        )}
      </div>
    </fieldset>
  );
}

interface QuizProps {
  questions: QuizQuestion[];
  onComplete: (result: LessonResult) => void;
  title?: string;
  /** Что сказать после последнего ответа. */
  verdict?: (result: LessonResult) => string;
  /** Главная кнопка в итоге. */
  next?: ReactNode;
}

const LESSON_NEXT = <a className="button primary" href={href.demo}>Попробовать демо</a>;

export function Quiz({
  questions, onComplete, title = 'Проверь себя', verdict = () => 'Урок отмечен как пройденный.', next: nextAction = LESSON_NEXT,
}: QuizProps) {
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const correct = answers.filter((answer, index) => answer === questions[index]?.correct).length;
  const isFinished = answers.every((answer) => answer !== null);

  const answerQuestion = (index: number, option: number): void => {
    const next = answers.with(index, option);
    setAnswers(next);
    if (next.some((answer) => answer === null)) return;
    onComplete({
      correct: next.filter((answer, position) => answer === questions[position]?.correct).length,
      total: questions.length,
    });
  };

  return (
    <section className="quiz" aria-labelledby="quiz-title">
      <h2 id="quiz-title">{title}</h2>
      {questions.map((question, index) => (
        <Question key={index} number={index + 1} question={question} answer={answers[index] ?? null}
          onAnswer={(option) => answerQuestion(index, option)} />
      ))}
      <div role="status">
        {isFinished && (
          <div className="quiz-summary">
            <p><strong>Верных ответов: {correct} из {questions.length}.</strong> {verdict({ correct, total: questions.length })}</p>
            <div className="actions">
              {nextAction}
              <button type="button" className="button" onClick={() => setAnswers(questions.map(() => null))}>Пройти ещё раз</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
