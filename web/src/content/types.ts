import type { Step } from '../course/steps';

export interface LessonSource {
  title: string;
  url: string | null;
}

export interface LessonMeta {
  id: string;
  module: string;
  title: string;
  goal: string;
  minutes: number | null;
  open: boolean;
  task: string;
  sources: LessonSource[];
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correct: number;
  explainCorrect: string;
  explainWrong: string;
}

export interface ModuleTestContent {
  quiz: QuizQuestion[];
}

/** Итоговый тест модуля из content/quiz/module-N.json. */
export interface ModuleTestEntry {
  module: string;
  count: number;
  /** Сколько верных ответов нужно для зачёта. */
  passScore: number;
  /** null, пока закрыт хоть один урок модуля: вопросы в сборку не попадают. */
  load: (() => Promise<ModuleTestContent>) | null;
}

export interface LessonContent {
  body: string;
  quiz: QuizQuestion[];
  /** null, если картинки в content/images нет. */
  image: LessonImage | null;
}

export interface LessonImage {
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface LessonEntry {
  meta: LessonMeta;
  /** null, если урок закрыт: его текст намеренно не попадает в сборку. */
  load: (() => Promise<LessonContent>) | null;
}

/** Интерактивный урок: шаги из content/steps и вопросы из content/quiz. */
export interface SceneContent {
  steps: Step[];
  quiz: QuizQuestion[];
}
