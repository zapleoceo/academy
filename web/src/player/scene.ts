import type { Mood } from '../art/moods';

/** Что задание сообщает проигрывателю после действия ученика. */
export interface Reaction {
  /** Пусто, когда задание только ставит свою кнопку на прилавок. */
  text: string;
  tone: 'right' | 'wrong' | 'note';
  mood?: Mood;
  /** Условие шага выполнено: можно дальше. */
  isDone?: boolean;
  /** До зачёта заменяет «Дальше», после него позволяет по желанию исправить ошибку. */
  action?: { label: string; run: () => void };
}

export interface SceneProps<Step> {
  step: Step;
  /** null убирает прежнюю реакцию. */
  onReact: (reaction: Reaction | null) => void;
}
