import type { Mood } from '../art/moods';

/** Что задание сообщает проигрывателю после действия ученика. */
export interface Reaction {
  /** Пусто, когда задание только ставит свою кнопку на прилавок. */
  text: string;
  tone: 'right' | 'wrong' | 'note';
  mood?: Mood;
  /** Условие шага выполнено: можно дальше. */
  isDone?: boolean;
  /** Кнопка на прилавке вместо «Дальше», пока шаг не закончен. Прилавок виден всегда, поэтому главная кнопка живёт там. */
  action?: { label: string; run: () => void };
}

export interface SceneProps<Step> {
  step: Step;
  /** null убирает прежнюю реакцию. */
  onReact: (reaction: Reaction | null) => void;
}
