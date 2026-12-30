import { useEffect, useRef, useState } from 'react';
import { Artem } from '../art/Artem';
import type { CatalogLesson, CatalogModule } from '../content/catalog';
import { lessonPassScore } from '../content/plan';
import { isPassed, moduleTestKey, type LessonResult, type Progress } from '../content/progress';
import type { ModuleTestEntry } from '../content/types';
import { lessonBefore, spareLesson, type LessonAccess } from '../course/access';
import type { Course } from '../course/useCourse';
import { plural } from '../lib/number';
import { href } from '../lib/route';
import { DISTRICT_LINES, districtClass } from '../street/districts';
import { lastOpened, rememberOpened } from '../street/reward';
import { Shop } from '../street/Shop';
import { storefrontOf } from '../street/storefronts';
import { useLockedNote } from '../ui/Unavailable';

/** Счёт из браузера виден, но уроков не открывает, пока сервер не проверил ответы. */
function scoreNote(result: LessonResult, passScore: number): string {
  const score = `${result.correct} из ${result.total}`;
  if (isPassed(result, passScore)) return `Пройден, верно ${score}`;
  return result.correct >= passScore ? `Верно ${score}, ответь ещё раз для зачёта` : `Верно ${score}, нужно ${passScore}`;
}

type MapCourse = Pick<Course, 'access' | 'current' | 'steps'>;

interface PlaceProps {
  lesson: CatalogLesson;
  result: LessonResult | undefined;
  /** null: страница показана без прохождения, доступ берём из каталога. */
  course: MapCourse | null;
  hasScene: boolean;
  isOpening: boolean;
}

const SHUTTERS: Record<LessonAccess, number> = { done: 0, current: 0, review: 0.12, locked: 0.72 };

function Place({ lesson: { id, status, title }, result, course, hasScene, isOpening }: PlaceProps) {
  const accountNote = useLockedNote();
  const access = course ? course.access(id) : status === 'ready' ? 'review' : 'locked';
  const isCurrent = access === 'current';
  /** Открыт по порядку, но показать пока нечего: интерактив ещё собирают. */
  const isWaiting = access !== 'locked' && status !== 'ready';
  const before = lessonBefore(id);

  const note = (): string => {
    if (result && access !== 'locked') return scoreNote(result, lessonPassScore(result.total));
    if (isWaiting) return isCurrent ? 'Твой следующий, ещё готовим' : 'Ещё готовим';
    if (access === 'locked') return course && before ? `Откроется после ${before}` : accountNote;
    if (isCurrent) return course?.steps[id] ? 'Продолжить урок' : 'Твой урок сейчас';
    return course?.steps[id] ? 'Продолжить урок' : 'Можно пройти';
  };

  return (
    <li className="place" data-access={access} data-waiting={isWaiting} id={`lesson-${id}`}>
      <a className="place-link" href={href.lesson(id)} aria-label={`Урок ${id}. ${title}. ${note()}`} aria-current={isCurrent ? 'step' : undefined}>
        <Shop id={id} shutter={isWaiting ? 0.5 : SHUTTERS[access]} isOpening={isOpening} />
        {!hasScene && course && access !== 'locked' && <span className="place-tag">{status === 'ready' ? 'Пока текстом' : 'Готовим урок'}</span>}
        <span className="place-plate" aria-hidden="true"><strong>{id}</strong> <span>{note()}</span></span>
      </a>
      {isCurrent && <Artem crop="full" mood={isOpening ? 'happy' : 'calm'} isWalking={isOpening} className="place-artem" />}
    </li>
  );
}

function testNote({ load, count, passScore }: ModuleTestEntry, result: LessonResult | undefined, lockedNote: string): string {
  if (!load) return lockedNote;
  return result ? scoreNote(result, passScore) : `Вопросов: ${count}`;
}

/** Итоговый тест: киоск в конце квартала. */
function Kiosk({ test, result, isKnownOrder, lastLesson }: { test: ModuleTestEntry; result: LessonResult | undefined; isKnownOrder: boolean; lastLesson: string }) {
  const accountNote = useLockedNote();
  const isDone = test.load !== null && result !== undefined && isPassed(result, test.passScore);
  const note = testNote(test, result, isKnownOrder ? `Откроется после ${lastLesson}` : accountNote);
  const body = (
    <>
      <svg className="kiosk-star" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 4 40 23 61 25 45 39 50 60 32 49 14 60 19 39 3 25 24 23Z" /></svg>
      <span className="kiosk-body"><strong>Итоговый тест модуля</strong><span>{note}</span></span>
    </>
  );
  return (
    <li className="place kiosk" data-access={isDone ? 'done' : test.load ? 'review' : 'locked'}>
      {test.load ? <a className="place-link" href={href.moduleTest(test.module)}>{body}</a> : <div className="place-link">{body}</div>}
    </li>
  );
}

interface DistrictProps {
  module: CatalogModule;
  progress: Progress;
  course: MapCourse | null;
  scenes: ReadonlySet<string>;
  opening: string | null;
}

function District({ module, progress, course, scenes, opening }: DistrictProps) {
  const isDone = ({ id }: CatalogLesson): boolean => {
    const result = progress[id];
    return result !== undefined && isPassed(result, lessonPassScore(result.total));
  };
  const count = module.lessons.length;
  const ready = module.lessons.filter(({ id, status }) => status === 'ready' || scenes.has(id)).length;
  return (
    <section className={`district ${districtClass(module.id)}`} aria-labelledby={`district-${module.id}`}>
      <div className="district-head">
        <h2 id={`district-${module.id}`}>{module.title}</h2>
        <p>{DISTRICT_LINES[module.id]}</p>
        <p className="district-count">{count} {plural(count, 'урок', 'урока', 'уроков')}, пройдено {module.lessons.filter(isDone).length}
          {ready < count && (ready === 0 ? '. Ещё готовим' : `. Готово пока ${ready}`)}</p>
      </div>
      <ul className="row-of-shops" data-count={count}>
        {module.lessons.map((lesson) => (
          <Place key={lesson.id} lesson={lesson} result={progress[lesson.id]} course={course} hasScene={scenes.has(lesson.id)}
            isOpening={opening === lesson.id} />
        ))}
        {module.test && (
          <Kiosk test={module.test} result={progress[moduleTestKey(module.id)]} isKnownOrder={course !== null}
            lastLesson={module.lessons.at(-1)?.id ?? ''} />
        )}
      </ul>
      <div className="road" aria-hidden="true" />
    </section>
  );
}

interface LessonsPageProps {
  catalog: CatalogModule[];
  progress: Progress;
  course?: MapCourse;
  /** Уроки, у которых уже есть интерактив. */
  scenes?: ReadonlySet<string>;
}

const NO_SCENES: ReadonlySet<string> = new Set();

export function LessonsPage({ catalog, progress, course, scenes = NO_SCENES }: LessonsPageProps) {
  const [opening] = useState(lastOpened);
  const page = useRef<HTMLDivElement>(null);
  const current = course ? catalog.flatMap((module) => module.lessons).find(({ id }) => id === course.current) : undefined;
  const isReady = current?.status === 'ready';
  const spare = course && !isReady ? spareLesson(catalog, course, progress) : null;

  useEffect(() => {
    // Награда показывается один раз: при возврате на карту улица уже спокойна.
    rememberOpened(null);
    if (!opening) return;
    const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Новая страница сначала встаёт наверх, поэтому едем к лавке следующим кадром.
    const frame = requestAnimationFrame(() =>
      page.current?.querySelector(`#lesson-${CSS.escape(opening)}`)?.scrollIntoView({ block: 'center', behavior: isCalm ? 'auto' : 'smooth' }));
    return () => cancelAnimationFrame(frame);
  }, [opening]);

  return (
    <div className="street" ref={page}>
      <header className="street-head">
        <h1>{current ? storefrontOf(current.id).sign : 'Уроки'}</h1>
        {current ? (
          <div className="street-next">
            <p>{isReady ? 'Твоя следующая лавка на улице денег.' : 'Твоя следующая лавка. Урок внутри ещё собирают, поэтому пройти его пока нельзя.'}</p>
            {isReady
              ? <a className="button primary" href={href.lesson(current.id)}>{course?.steps[current.id] ? 'Продолжить' : 'Войти'} в урок {current.id}</a>
              : spare
                ? <a className="button primary" href={href.lesson(spare.id)}>Пока пройти урок {spare.id}</a>
                : <a className="button primary" href={href.demo}>Потренироваться в демо</a>}
          </div>
        ) : <p className="street-next">Программа первой версии. Уроки открываются по порядку.</p>}
      </header>
      {catalog.map((module) => (
        <District key={module.id} module={module} progress={progress} course={course ?? null} scenes={scenes} opening={opening} />
      ))}
    </div>
  );
}
