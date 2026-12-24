import type { LessonContent, LessonEntry, ModuleTestEntry } from '../content/types';
import { moduleTestKey } from '../content/progress';
import { api } from './api';

const loaders = new Map<string, () => Promise<LessonContent>>();

/** Одна и та же функция между рендерами: иначе страница перечитывала бы урок после каждого ответа. */
function loaderFor(item: string): () => Promise<LessonContent> {
  const loader = loaders.get(item) ?? (() => api.material(item));
  loaders.set(item, loader);
  return loader;
}

/** Добавляет к урокам из сборки те, что сервер открыл ученику. Решает сервер, здесь только показ. */
export function withAccess(
  lessons: LessonEntry[], tests: ModuleTestEntry[], open: readonly string[],
): [LessonEntry[], ModuleTestEntry[]] {
  const load = (item: string) => (open.includes(item) ? loaderFor(item) : null);
  return [
    lessons.map((entry) => ({ ...entry, load: entry.load ?? load(entry.meta.id) })),
    tests.map((entry) => ({ ...entry, load: entry.load ?? load(moduleTestKey(entry.module)) })),
  ];
}
