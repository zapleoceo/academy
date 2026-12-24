import type { Store } from '../lib/storage';
import { LESSON_IDS } from './access';
import type { TopicResults } from './qualification';

export interface JournalEntry {
  text: string;
  sum: number;
}

/** Личные записи из уроков. На сервер не уходят. */
export interface Notes {
  method?: string;
  journal?: JournalEntry[];
  goal?: string;
  reason?: string;
}

/** То, что живёт только в этом браузере, даже если ученик вошёл. Итоги уроков хранит content/progress. */
export interface DeviceState {
  /** Урок, который открыла квалификация без входа. */
  start: string | null;
  topics: TopicResults;
  /** С какого шага продолжить урок. */
  steps: Record<string, number>;
  notes: Notes;
}

const KEY = 'course';
const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export function loadDevice(store: Store): DeviceState {
  const saved = asRecord(store.read(KEY));
  const steps = Object.entries(asRecord(saved.steps)).filter((pair): pair is [string, number] => Number.isInteger(pair[1]));
  return {
    start: LESSON_IDS.find((id) => id === saved.start) ?? null,
    topics: asRecord(saved.topics) as TopicResults,
    steps: Object.fromEntries(steps),
    notes: asRecord(saved.notes) as Notes,
  };
}

export const saveDevice = (store: Store, state: DeviceState): void => store.write(KEY, state);
