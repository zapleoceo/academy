import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { LessonResult } from '../content/progress';
import { checkAnswer } from '../content/check';
import type { QuizItem, QuizVerdict } from '../content/types';
import { href } from '../lib/route';

interface Answer extends QuizVerdict {
  option: number;
}

interface QuestionProps {
  number: number;
  question: QuizItem;
  answer: Answer | null;
  onAnswer: (option: number) => void;
}

function optionState(answer: Answer | null, option: number): string | undefined {
  if (answer === null) return undefined;
  if (option === answer.correct) return 'correct';
  return option === answer.option ? 'wrong' : 'other';
}

const MARKS: Record<string, string> = { correct: 'Верно', wrong: 'Твой ответ' };

/** Многие объяснения сами начинаются с «Верно» или «Нет»: второй раз вердикт не пишем. */
const hasOwnVerdict = (text: string): boolean => /^(да|верно|правильно|нет|неверно)[.,:! ]/i.test(text);

function Question({ number, question, answer, onAnswer }: QuestionProps) {
  const isCorrect = answer?.option === answer?.correct;
  return (
    <fieldset className="question">
      <legend>{number}. {question.question}</legend>
      {question.options.map((option, index) => {
        const state = optionState(answer, index);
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
            {!hasOwnVerdict(answer.explanation) && <strong>{isCorrect ? 'Верно. ' : 'Неверно. '}</strong>}
            {answer.explanation}
          </p>
        )}
      </div>
    </fieldset>
  );
}

interface QuizProps {
  /** Номер урока или «module-1». */
  item: string;
  questions: QuizItem[];
  onComplete: (result: LessonResult) => Promise<void>;
  title?: string;
  /** Что сказать после последнего ответа. */
  verdict: (result: LessonResult) => string;
  /** Главная кнопка в итоге. */
  next?: ReactNode;
}

const LESSON_NEXT = <a className="button primary" href={href.demo}>Попробовать демо</a>;

export function Quiz({
  item, questions, onComplete, title = 'Проверь себя', verdict, next: nextAction = LESSON_NEXT,
}: QuizProps) {
  const [answers, setAnswers] = useState<(Answer | null)[]>(() => questions.map(() => null));
  const [saving, setSaving] = useState<'waiting' | 'saved' | 'failed'>('waiting');
  const [hasCheckFailed, setCheckFailed] = useState(false);
  const checking = useRef(new Set<number>());
  const given = answers.filter((answer) => answer !== null);
  const isFinished = given.length === questions.length;
  const result: LessonResult = {
    correct: given.filter(({ option, correct }) => option === correct).length,
    total: questions.length,
    answers: given.map(({ option }) => option),
  };

  const answerQuestion = async (index: number, option: number): Promise<void> => {
    if (checking.current.has(index)) return;
    checking.current.add(index);
    try {
      const verdict = await checkAnswer(item, questions, index, option);
      setAnswers((current) => current.with(index, { option, ...verdict }));
      setCheckFailed(false);
    } catch (error) {
      console.error('Ответ не проверен', error);
      setCheckFailed(true);
    } finally {
      checking.current.delete(index);
    }
  };

  const save = async (): Promise<void> => {
    setSaving('waiting');
    try {
      await onComplete(result);
      setSaving('saved');
    } catch (error) {
      console.error('Результат не сохранён', error);
      setSaving('failed');
    }
  };

  useEffect(() => {
    if (isFinished) void save();
    // Сохраняем один раз, когда отвечен последний вопрос; дальше только по кнопке.
  }, [isFinished]);

  return (
    <section className="quiz" aria-labelledby="quiz-title">
      <h2 id="quiz-title">{title}</h2>
      {questions.map((question, index) => (
        <Question key={index} number={index + 1} question={question} answer={answers[index] ?? null}
          onAnswer={(option) => void answerQuestion(index, option)} />
      ))}
      {hasCheckFailed && <p className="notice" role="alert">Ответ не проверен. Проверь соединение и выбери вариант ещё раз.</p>}
      <div role="status">
        {isFinished && (
          <div className="quiz-summary">
            <p>
              <strong>Верных ответов: {result.correct} из {result.total}.</strong>
              {' '}{saving === 'waiting' ? 'Сохраняем…' : saving === 'saved' ? verdict(result) : 'Результат не сохранён.'}
            </p>
            <div className="actions">
              {saving === 'saved' && nextAction}
              {saving === 'failed' && <button type="button" className="button primary" onClick={() => void save()}>Сохранить ещё раз</button>}
              <button type="button" className="button" onClick={() => setAnswers(questions.map(() => null))}>Пройти ещё раз</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
