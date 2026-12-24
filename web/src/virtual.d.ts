declare module 'virtual:academy-content' {
  import type { LessonEntry, ModuleTestEntry } from './content/types';
  export const lessons: LessonEntry[];
  export const moduleTests: ModuleTestEntry[];
}
