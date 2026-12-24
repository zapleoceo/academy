import { PLAN } from './plan';
import type { LessonEntry, ModuleTestEntry } from './types';

/** Готов к чтению · ждёт появления входа · текста ещё нет. */
export type LessonStatus = 'ready' | 'locked' | 'preparing';

export interface CatalogLesson {
  id: string;
  title: string;
  status: LessonStatus;
  entry: LessonEntry | null;
}

export interface CatalogModule {
  id: string;
  title: string;
  lessons: CatalogLesson[];
  test: ModuleTestEntry | null;
}

function toCatalogLesson(id: string, plannedTitle: string, entry: LessonEntry | null): CatalogLesson {
  const status: LessonStatus = !entry ? 'preparing' : entry.load ? 'ready' : 'locked';
  return { id, title: entry?.meta.title ?? plannedTitle, status, entry };
}

export function buildCatalog(entries: LessonEntry[], tests: ModuleTestEntry[] = []): CatalogModule[] {
  const byId = new Map(entries.map((entry) => [entry.meta.id, entry]));
  return PLAN.map((module) => ({
    id: module.id,
    title: module.title,
    lessons: module.lessons.map(([id, title]) => toCatalogLesson(id, title, byId.get(id) ?? null)),
    test: tests.find((test) => test.module === module.id) ?? null,
  }));
}

export function findLesson(catalog: CatalogModule[], id: string): CatalogLesson | null {
  return catalog.flatMap((module) => module.lessons).find((lesson) => lesson.id === id) ?? null;
}

/** Модуль, в котором этот урок последний и есть открытый итоговый тест. */
export function moduleEndingWith(catalog: CatalogModule[], lessonId: string): CatalogModule | null {
  return catalog.find((module) => module.test?.load && module.lessons.at(-1)?.id === lessonId) ?? null;
}
