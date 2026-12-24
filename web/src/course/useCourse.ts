import { useCallback, useMemo, useState } from 'react';
import { withResult, type LessonResult } from '../content/progress';
import { doneLessons, frontier } from './access';
import { laterLesson, startLesson, type TopicResults } from './qualification';
import type { CourseRepository, CourseState, Notes } from './repository';

export interface Course extends CourseState {
  done: string[];
  /** Урок, на котором ученик стоит сейчас. */
  current: string;
  saveResult: (id: string, result: LessonResult) => void;
  saveStep: (id: string, step: number) => void;
  saveNotes: (notes: Notes) => void;
  saveTopics: (topics: TopicResults) => void;
  finishQualification: (topics: TopicResults) => void;
}

export function useCourse(repository: CourseRepository): Course {
  const [state, setState] = useState(() => repository.load());

  const change = useCallback((update: (state: CourseState) => CourseState): void => {
    // Читаем сохранённое заново: урок могли пройти в другой вкладке.
    const next = update(repository.load());
    repository.save(next);
    setState(next);
  }, [repository]);

  return useMemo(() => {
    const done = doneLessons(state.results);
    return {
      ...state,
      done,
      current: frontier(state.start, done),
      saveResult: (id, result) => change((old) => ({ ...old, results: withResult(old.results, id, result) })),
      saveStep: (id, step) => change((old) => ({ ...old, steps: { ...old.steps, [id]: step } })),
      saveNotes: (notes) => change((old) => ({ ...old, notes: { ...old.notes, ...notes } })),
      saveTopics: (topics) => change((old) => ({ ...old, topics })),
      finishQualification: (topics) => change((old) => ({ ...old, topics, start: laterLesson(old.start, startLesson(topics)) })),
    };
  }, [state, change]);
}
