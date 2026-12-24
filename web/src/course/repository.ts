import { loadProgress, saveProgress, type Progress } from '../content/progress';
import { browserStore, type Store } from '../lib/storage';
import { LESSON_IDS } from './access';
import type { TopicResults } from './qualification';

export interface JournalEntry {
  text: string;
  sum: number;
}

/** Личные записи из уроков. Живут только на устройстве ученика и на сервер не уходят. */
export interface Notes {
  method?: string;
  journal?: JournalEntry[];
  goal?: string;
  reason?: string;
}

export interface CourseState {
  /** Итоги уроков и тестов. */
  results: Progress;
  /** Урок, который открыла квалификация. null: ещё не проходил. */
  start: string | null;
  topics: TopicResults;
  /** С какого шага продолжить урок. */
  steps: Record<string, number>;
  notes: Notes;
}

/**
 * Единственное место, через которое приложение читает и пишет прогресс курса.
 * Когда появится учётная запись, она реализует этот же интерфейс.
 */
export interface CourseRepository {
  readonly isPersistent: boolean;
  load(): CourseState;
  save(state: CourseState): void;
}

const KEY = 'course';
const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export function browserRepository(store: Store): CourseRepository {
  return {
    get isPersistent() {
      return store.persistent;
    },
    load() {
      const saved = asRecord(store.read(KEY));
      const steps = Object.entries(asRecord(saved.steps)).filter((pair): pair is [string, number] => Number.isInteger(pair[1]));
      return {
        results: loadProgress(store),
        start: LESSON_IDS.find((id) => id === saved.start) ?? null,
        topics: asRecord(saved.topics) as TopicResults,
        steps: Object.fromEntries(steps),
        notes: asRecord(saved.notes) as Notes,
      };
    },
    save({ results, ...rest }) {
      saveProgress(store, results);
      store.write(KEY, rest);
    },
  };
}

export const courseRepository = browserRepository(browserStore);
