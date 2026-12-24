import type { CatalogLesson, CatalogModule } from '../content/catalog';
import { FIRST_LESSON_ID, lessonPassScore, PLAN } from '../content/plan';
import { isPassed, moduleTestKey, type Progress } from '../content/progress';

export const LESSON_IDS: string[] = PLAN.flatMap((module) => module.lessons.map(([id]) => id));

/** done: пройден. current: следующий по порядку. review: открыт для повтора. locked: рано. */
export type LessonAccess = 'done' | 'current' | 'review' | 'locked';

export const doneLessons = (progress: Progress): string[] =>
  LESSON_IDS.filter((id) => progress[id] !== undefined && isPassed(progress[id], lessonPassScore(progress[id].total)));

/** Урок, на котором ученик стоит сейчас: стартовый, затем по одному за каждый пройденный подряд. */
export function frontier(start: string | null, done: readonly string[]): string {
  let index = Math.max(0, LESSON_IDS.indexOf(start ?? FIRST_LESSON_ID));
  while (index < LESSON_IDS.length - 1 && done.includes(LESSON_IDS[index] ?? '')) index += 1;
  return LESSON_IDS[index] ?? FIRST_LESSON_ID;
}

/** Что открыто без учётной записи. Правило то же, что у Course.open_items на сервере. */
export function openItems(start: string | null, done: readonly string[]): string[] {
  const startIndex = Math.max(0, LESSON_IDS.indexOf(start ?? FIRST_LESSON_ID));
  const lessons = LESSON_IDS.filter((id, index) =>
    index <= startIndex || done.includes(id) || done.includes(LESSON_IDS[index - 1] ?? ''));
  const tests = PLAN.filter(({ lessons: planned }) => {
    const last = planned.at(-1)?.[0] ?? '';
    return LESSON_IDS.indexOf(last) < startIndex || done.includes(last);
  });
  return [...lessons, ...tests.map(({ id }) => moduleTestKey(id))];
}

export function lessonAccess(id: string, open: readonly string[], done: readonly string[], current: string): LessonAccess {
  if (done.includes(id)) return 'done';
  if (!open.includes(id)) return 'locked';
  return id === current ? 'current' : 'review';
}

export const lessonBefore = (id: string): string | null => LESSON_IDS[LESSON_IDS.indexOf(id) - 1] ?? null;
export const lessonAfter = (id: string): string | null => LESSON_IDS[LESSON_IDS.indexOf(id) + 1] ?? null;

/** Следующий урок ещё готовят: последний готовый из открытых и не пройденных, чтобы было чем заняться. */
export function spareLesson(catalog: CatalogModule[], course: { access: (id: string) => LessonAccess }, progress: Progress): CatalogLesson | null {
  return catalog.flatMap(({ lessons }) => lessons)
    .findLast(({ id, status }) => status === 'ready' && progress[id] === undefined && course.access(id) !== 'locked') ?? null;
}

/** Вопросы теста могут лежать в сборке, но до последнего урока модуля он закрыт. */
export function withTestAccess(catalog: CatalogModule[], open: readonly string[]): CatalogModule[] {
  return catalog.map((module) =>
    module.test && !open.includes(moduleTestKey(module.id)) ? { ...module, test: { ...module.test, load: null } } : module);
}
