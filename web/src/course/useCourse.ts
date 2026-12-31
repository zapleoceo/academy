import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { isSignedOut } from '../account/api';
import { memberStore } from '../account/memberData';
import type { AccountActions, AccountState } from '../account/useAccount';
import { FIRST_LESSON_ID } from '../content/plan';
import { loadProgress, saveProgress, withResult, type LessonResult, type Progress } from '../content/progress';
import { browserStore } from '../lib/storage';
import { doneLessons, frontier, lessonAccess, type LessonAccess } from './access';
import { loadDevice, saveDevice, withPlacement, type DeviceState, type Notes } from './deviceState';
import type { TopicResults } from './qualification';

/** Всё, что портал знает о прохождении курса. Страницы не знают, откуда это: из браузера или с сервера. */
export interface Course extends DeviceState {
  progress: Progress;
  done: string[];
  open: readonly string[];
  /** Урок, на котором ученик стоит сейчас. */
  current: string;
  /** Подбор урока без сервера возможен только без входа: в учётную запись уровень пишет сервер. */
  canQualify: boolean;
  hasMentor?: boolean;
  access: (id: string) => LessonAccess;
  saveResult: (id: string, result: LessonResult) => Promise<void>;
  saveStep: (id: string, step: number) => void;
  saveNotes: (notes: Notes) => void;
  saveTopics: (topics: TopicResults) => void;
  finishQualification: (topics: TopicResults) => void;
}

/** Единственное место, через которое портал читает и пишет прогресс курса. */
export function useCourse(account: AccountState, submit: AccountActions['submit']): Course {
  const member = account.status === 'member' ? account : null;
  const userId = member?.user.id ?? null;
  // У каждого вошедшего свои записи, у гостя свои: чужих никто не видит.
  const store = useMemo(() => (userId ? memberStore(browserStore, userId) : browserStore), [userId]);
  const [guestProgress, setGuestProgress] = useState(() => loadProgress(browserStore));
  const [device, setDevice] = useState(() => loadDevice(browserStore));

  // До отрисовки: записи прежнего ученика не должны мелькнуть.
  useLayoutEffect(() => {
    setGuestProgress(loadProgress(browserStore));
    setDevice(loadDevice(store));
  }, [store]);

  const change = useCallback((update: (state: DeviceState) => DeviceState): void => {
    // Читаем сохранённое заново: урок могли пройти в другой вкладке.
    const next = update(loadDevice(store));
    saveDevice(store, next);
    setDevice(next);
  }, [store]);

  return useMemo(() => {
    const progress = member ? member.course.results : guestProgress;
    const start = member ? member.course.qualification?.startLesson ?? null : device.start;
    const done = doneLessons(progress);
    const open = member ? member.course.open : [FIRST_LESSON_ID];
    const current = member ? frontier(start, done) : FIRST_LESSON_ID;
    return {
      ...device,
      start, progress, done, open, current,
      canQualify: !member,
      hasMentor: member?.mentor === true,
      access: (id) => open.includes(id) ? lessonAccess(id, open, done, current) : 'locked',
      saveResult: async (id, result) => {
        if (member) {
          return submit(id, result).catch((error: unknown) => {
            // Сеанс закончился посреди урока: ответы ждут этого же ученика и уйдут на сервер, когда он войдёт.
            if (isSignedOut(error)) saveProgress(store, withResult(loadProgress(store), id, result));
            throw error;
          });
        }
        const next = withResult(loadProgress(browserStore), id, result);
        saveProgress(browserStore, next);
        setGuestProgress(next);
      },
      saveStep: (id, step) => change((old) => ({ ...old, steps: { ...old.steps, [id]: step } })),
      saveNotes: (notes) => change((old) => ({ ...old, notes: { ...old.notes, ...notes } })),
      saveTopics: (topics) => change((old) => ({ ...old, topics })),
      finishQualification: (topics) => change((old) => withPlacement(old, topics)),
    };
  }, [member, guestProgress, device, store, change, submit]);
}
