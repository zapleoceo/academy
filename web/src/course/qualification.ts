import { ALL_KNOWN_OPENS, MAX_CONTROLS, TOPICS, type Topic } from '../content/topics';
import { LESSON_IDS } from './access';

export { ALL_KNOWN_OPENS, CRITERIA_VERSION, TOPICS, type Topic } from '../content/topics';

export type Verdict = 'yes' | 'no';

export interface TopicResult {
  verdict: Verdict;
  /** Слова ученика, по которым принято решение. */
  by: string;
  /** talk: разговор с моделью, quick: вопросы с вариантами. */
  source: 'talk' | 'quick';
  /** Версия критериев из docs/qualification.md. */
  criteria: number;
  at: string;
  /** Итог уже уточнён контрольным вопросом. */
  isControl?: boolean;
}

export type TopicResults = Record<string, TopicResult>;

export interface Question {
  topic: Topic;
  isControl: boolean;
  ask: string;
  options: string[];
}

type Verdicts = Record<string, Pick<TopicResult, 'verdict' | 'isControl'>>;

/** Две незнакомые темы подряд заканчивают разговор: дальше темы сложнее. */
function nextMain(results: Verdicts): Topic | null {
  const index = TOPICS.findIndex(({ id }) => !results[id]);
  if (index < 0) return null;
  const isNo = (topic: Topic | undefined): boolean => topic !== undefined && results[topic.id]?.verdict === 'no';
  return isNo(TOPICS[index - 1]) && isNo(TOPICS[index - 2]) ? null : TOPICS[index] ?? null;
}

/** Одиночное «нет» проверяем ещё раз: одна оговорка не должна отправить человека назад. */
function nextControl(results: Verdicts): Topic | null {
  if (TOPICS.filter(({ id }) => results[id]?.isControl).length >= MAX_CONTROLS) return null;
  const isNo = (topic: Topic | undefined): boolean => topic !== undefined && results[topic.id]?.verdict === 'no';
  return TOPICS.find((topic, index) =>
    isNo(topic) && !results[topic.id]?.isControl && !isNo(TOPICS[index - 1]) && !isNo(TOPICS[index + 1])) ?? null;
}

export function nextQuestion(results: Verdicts): Question | null {
  const main = nextMain(results);
  if (main) return { topic: main, isControl: false, ask: main.ask, options: main.options };
  const control = nextControl(results);
  return control && { topic: control, isControl: true, ...control.control };
}

/** Первая тема без «да» определяет урок. Одинаковые итоги всегда дают один и тот же урок. */
export function startLesson(results: Verdicts): string {
  return TOPICS.find(({ id }) => results[id]?.verdict !== 'yes')?.opens ?? ALL_KNOWN_OPENS;
}

/** Повторная квалификация открывает дальше, но никогда не закрывает открытое. */
export function laterLesson(current: string | null, next: string): string {
  return current && LESSON_IDS.indexOf(current) > LESSON_IDS.indexOf(next) ? current : next;
}

/** Место верного варианта не должно подсказывать ответ, но и не прыгать при обновлении страницы. */
export function shuffled(options: string[], salt: string): string[] {
  const shift = [...salt].reduce((sum, char) => sum + char.charCodeAt(0), 0) % options.length;
  return [...options.slice(shift), ...options.slice(0, shift)];
}
