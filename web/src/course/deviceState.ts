import type { Store } from '../lib/storage';
import { LESSON_IDS } from './access';
import { laterLesson, startLesson, type TopicResults } from './qualification';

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
  /** Ответы, которые открыли start. По ним уровень подтвердит сервер, когда ученик войдёт. */
  placed: TopicResults;
  /** С какого шага продолжить урок. */
  steps: Record<string, number>;
  notes: Notes;
}

export const DEVICE_KEY = 'course';
const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export function loadDevice(store: Store): DeviceState {
  const saved = asRecord(store.read(DEVICE_KEY));
  const steps = Object.entries(asRecord(saved.steps)).filter((pair): pair is [string, number] => Number.isInteger(pair[1]));
  return {
    start: LESSON_IDS.find((id) => id === saved.start) ?? null,
    topics: asRecord(saved.topics) as TopicResults,
    placed: asRecord(saved.placed ?? saved.topics) as TopicResults,
    steps: Object.fromEntries(steps),
    notes: asRecord(saved.notes) as Notes,
  };
}

export interface PlacementAnswer {
  text: string;
  isControl: boolean;
}

/** null: урок не подбирали. Уровень не отправляем: сервер выведет его из ответов сам. */
export function placementAnswers({ start, placed }: DeviceState): Record<string, PlacementAnswer> | null {
  if (start === null) return null;
  return Object.fromEntries(Object.entries(placed).map(([topic, { by, isControl = false }]) => [topic, { text: by, isControl }]));
}

/** Уровень теперь хранит учётная запись. Следующему ученику за этим компьютером он не достанется. */
export const forgetPlacement = (store: Store): void =>
  saveDevice(store, { ...loadDevice(store), start: null, topics: {}, placed: {} });

/** Итог подбора. Более ранний урок не закрывает открытое, и ответы остаются те, что открыли дальше. */
export function withPlacement(state: DeviceState, topics: TopicResults): DeviceState {
  const found = startLesson(topics);
  const start = laterLesson(state.start, found);
  return { ...state, topics, start, placed: start === found ? topics : state.placed };
}

export const saveDevice = (store: Store, state: DeviceState): void => store.write(DEVICE_KEY, state);
