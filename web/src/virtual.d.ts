declare module 'virtual:academy-content' {
  import type { LessonContent, LessonEntry, ModuleTestEntry, SceneContent } from './content/types';
  export const lessons: LessonEntry[];
  export const moduleTests: ModuleTestEntry[];
  /** Интерактивные уроки: есть только у тех, для кого написан content/steps/N.json. */
  export const scenes: Record<string, () => Promise<SceneContent>>;
  export const texts: Record<string, () => Promise<LessonContent>>;
}
