import { PLAN } from './plan';
import type { LessonEntry } from './types';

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
}

function toCatalogLesson(id: string, plannedTitle: string, entry: LessonEntry | null): CatalogLesson {
  const status: LessonStatus = !entry ? 'preparing' : entry.load ? 'ready' : 'locked';
  return { id, title: entry?.meta.title ?? plannedTitle, status, entry };
}

export function buildCatalog(entries: LessonEntry[]): CatalogModule[] {
  const byId = new Map(entries.map((entry) => [entry.meta.id, entry]));
  return PLAN.map((module) => ({
    id: module.id,
    title: module.title,
    lessons: module.lessons.map(([id, title]) => toCatalogLesson(id, title, byId.get(id) ?? null)),
  }));
}

export function findLesson(catalog: CatalogModule[], id: string): CatalogLesson | null {
  return catalog.flatMap((module) => module.lessons).find((lesson) => lesson.id === id) ?? null;
}
