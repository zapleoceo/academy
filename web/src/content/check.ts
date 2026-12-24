import { api } from '../account/api';
import type { QuizItem, QuizVerdict } from './types';

/** Ответы открытого урока лежат в сборке, остальные знает только сервер. */
export async function checkAnswer(item: string, questions: QuizItem[], index: number, option: number): Promise<QuizVerdict> {
  const question = questions[index];
  if (!question) throw new Error(`В «${item}» нет вопроса ${index + 1}`);
  if (!('correct' in question)) return api.check(item, index, option);
  const { correct, explainCorrect, explainWrong } = question;
  return { correct, explanation: option === correct ? explainCorrect : explainWrong };
}
