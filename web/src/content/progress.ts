import type { Store } from '../lib/storage';

export interface LessonResult {
  correct: number;
  total: number;
  /** Номера выбранных вариантов: по ним сервер засчитает урок при первом входе. */
  answers?: number[];
  /** Решение сервера. У гостя его нет, там зачёт считается по порогу. */
  passed?: boolean;
}

export type Progress = Record<string, LessonResult>;

export const PROGRESS_KEY = 'progress';

/** Итоги тестов модулей лежат рядом с уроками: «module-1» не пересекается с номерами «1.1». */
export const moduleTestKey = (module: string): string => `module-${module}`;

export const isPassed = (result: LessonResult, passScore: number): boolean => result.passed ?? result.correct >= passScore;

function isResult(value: unknown): value is LessonResult {
  const result = value as LessonResult | null;
  return typeof result === 'object' && result !== null
    && Number.isInteger(result.correct) && Number.isInteger(result.total)
    && result.correct >= 0 && result.correct <= result.total;
}

export function loadProgress(store: Store): Progress {
  const saved = store.read(PROGRESS_KEY);
  if (typeof saved !== 'object' || saved === null) return {};
  return Object.fromEntries(Object.entries(saved).filter(([, value]) => isResult(value)));
}

/** Повторное прохождение не ухудшает уже сохранённый результат. */
export function withResult(progress: Progress, id: string, result: LessonResult): Progress {
  const previous = progress[id];
  if (previous && previous.total === result.total) {
    const isWorse = previous.correct > result.correct;
    if (isWorse || (previous.correct === result.correct && (previous.answers || !result.answers))) return progress;
  }
  return { ...progress, [id]: result };
}

export function saveProgress(store: Store, progress: Progress): void {
  store.write(PROGRESS_KEY, progress);
}
