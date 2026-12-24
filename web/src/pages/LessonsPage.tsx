import type { CatalogLesson, CatalogModule } from '../content/catalog';
import { lessonPassScore } from '../content/plan';
import { isPassed, moduleTestKey, type LessonResult, type Progress } from '../content/progress';
import type { ModuleTestEntry } from '../content/types';
import { href } from '../lib/route';
import { useLockedNote } from '../ui/Unavailable';

/** Счёт из браузера виден, но уроков не открывает, пока сервер не проверил ответы. */
function scoreNote(result: LessonResult, passScore: number): string {
  const score = `${result.correct} из ${result.total}`;
  if (isPassed(result, passScore)) return `Пройден, верно ${score}`;
  return result.correct >= passScore ? `Верно ${score}, ответь ещё раз для зачёта` : `Верно ${score}, нужно ${passScore}`;
}

function describe({ status, entry }: CatalogLesson, result: LessonResult | undefined, lockedNote: string): string {
  if (status === 'preparing') return 'Урок готовится';
  if (status === 'locked') return lockedNote;
  if (result) return scoreNote(result, lessonPassScore(result.total));
  return entry?.meta.minutes ? `${entry.meta.minutes} мин` : 'Можно читать';
}

function LessonRow({ lesson, progress }: { lesson: CatalogLesson; progress: Progress }) {
  const lockedNote = useLockedNote();
  const result = progress[lesson.id];
  const isDone = result !== undefined && isPassed(result, lessonPassScore(result.total));
  const content = (
    <>
      <span className="row-id">{lesson.id}</span>
      <span className="row-title">{lesson.title}</span>
      <span className="row-note" data-done={isDone}>{describe(lesson, result, lockedNote)}</span>
    </>
  );
  return (
    <li>
      {lesson.status === 'ready'
        ? <a className="row" href={href.lesson(lesson.id)}>{content}</a>
        : <div className="row inactive">{content}</div>}
    </li>
  );
}

function testNote({ load, count, passScore }: ModuleTestEntry, result: LessonResult | undefined, lockedNote: string): string {
  if (!load) return lockedNote;
  return result ? scoreNote(result, passScore) : `Вопросов: ${count}`;
}

function TestRow({ test, progress }: { test: ModuleTestEntry; progress: Progress }) {
  const lockedNote = useLockedNote();
  const result = progress[moduleTestKey(test.module)];
  const isDone = test.load !== null && result !== undefined && isPassed(result, test.passScore);
  const content = (
    <>
      <span className="row-id" aria-hidden="true">★</span>
      <span className="row-title">Итоговый тест модуля</span>
      <span className="row-note" data-done={isDone}>{testNote(test, result, lockedNote)}</span>
    </>
  );
  return (
    <li>
      {test.load
        ? <a className="row" href={href.moduleTest(test.module)}>{content}</a>
        : <div className="row inactive">{content}</div>}
    </li>
  );
}

export function LessonsPage({ catalog, progress }: { catalog: CatalogModule[]; progress: Progress }) {
  return (
    <div className="page narrow">
      <h1>Уроки</h1>
      <p className="lead">Программа первой версии. Уроки открываются по мере готовности.</p>
      {catalog.map((module) => (
        <section key={module.id} className="module">
          <h2>{module.title}</h2>
          <ul className="rows">
            {module.lessons.map((lesson) => <LessonRow key={lesson.id} lesson={lesson} progress={progress} />)}
            {module.test && <TestRow test={module.test} progress={progress} />}
          </ul>
        </section>
      ))}
    </div>
  );
}
