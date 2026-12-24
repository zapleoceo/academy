import type { Mood } from '../art/moods';

/** Что задание сообщает проигрывателю после действия ученика. */
export interface Reaction {
  text: string;
  tone: 'right' | 'wrong' | 'note';
  mood?: Mood;
  /** Условие шага выполнено: можно дальше. */
  isDone?: boolean;
  /** Кнопка на прилавке вместо «Дальше», пока шаг не закончен. */
  action?: { label: string; run: () => void };
}

export interface SceneProps<Step> {
  step: Step;
  /** null убирает прежнюю реакцию. */
  onReact: (reaction: Reaction | null) => void;
}
