import type { CatalogModule } from '../content/catalog';
import { FIRST_LESSON_ID, PLAN } from '../content/plan';
import { isPassed, type Progress } from '../content/progress';

export const LESSON_IDS: string[] = PLAN.flatMap((module) => module.lessons.map(([id]) => id));

/** done: пройден. current: твой следующий. review: открыт для повтора. locked: рано. */
export type LessonAccess = 'done' | 'current' | 'review' | 'locked';

/** Урок пройден, когда на каждый вопрос хотя бы раз дан верный ответ. */
export const doneLessons = (progress: Progress): string[] =>
  LESSON_IDS.filter((id) => progress[id] !== undefined && isPassed(progress[id], progress[id].total));

/** Последний открытый урок: стартовый, затем по одному за каждый пройденный подряд. */
export function frontier(start: string | null, done: readonly string[]): string {
  let index = Math.max(0, LESSON_IDS.indexOf(start ?? FIRST_LESSON_ID));
  while (index < LESSON_IDS.length - 1 && done.includes(LESSON_IDS[index] ?? '')) index += 1;
  return LESSON_IDS[index] ?? FIRST_LESSON_ID;
}

export function lessonAccess(id: string, start: string | null, done: readonly string[]): LessonAccess {
  if (done.includes(id)) return 'done';
  const front = frontier(start, done);
  if (id === front) return 'current';
  return id === FIRST_LESSON_ID || LESSON_IDS.indexOf(id) < LESSON_IDS.indexOf(front) ? 'review' : 'locked';
}

export const lessonBefore = (id: string): string | null => LESSON_IDS[LESSON_IDS.indexOf(id) - 1] ?? null;
export const lessonAfter = (id: string): string | null => LESSON_IDS[LESSON_IDS.indexOf(id) + 1] ?? null;

/** Итоговый тест открывается после последнего урока своего модуля. */
export function withTestAccess(catalog: CatalogModule[], done: readonly string[]): CatalogModule[] {
  return catalog.map((module) => {
    const isOpen = module.lessons.every(({ id }) => done.includes(id));
    return module.test && !isOpen ? { ...module, test: { ...module.test, load: null } } : module;
  });
}
