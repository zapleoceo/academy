import type { CatalogLesson, CatalogModule } from '../content/catalog';
import { isPassed, moduleTestKey, type LessonResult, type Progress } from '../content/progress';
import type { ModuleTestEntry } from '../content/types';
import { href } from '../lib/route';
import { LOCKED_NOTE } from '../ui/Unavailable';

function describe({ id, status, entry }: CatalogLesson, progress: Progress): string {
  const result = progress[id];
  if (status === 'preparing') return 'Урок готовится';
  if (status === 'locked') return LOCKED_NOTE;
  if (result) return `Пройден, верно ${result.correct} из ${result.total}`;
  return entry?.meta.minutes ? `${entry.meta.minutes} мин` : 'Можно читать';
}

function LessonRow({ lesson, progress }: { lesson: CatalogLesson; progress: Progress }) {
  const content = (
    <>
      <span className="row-id">{lesson.id}</span>
      <span className="row-title">{lesson.title}</span>
      <span className="row-note" data-done={Boolean(progress[lesson.id])}>{describe(lesson, progress)}</span>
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

function testNote({ load, count, passScore }: ModuleTestEntry, result: LessonResult | undefined): string {
  if (!load) return LOCKED_NOTE;
  if (!result) return `Вопросов: ${count}`;
  const score = `верно ${result.correct} из ${result.total}`;
  return isPassed(result, passScore) ? `Пройден, ${score}` : `Верно ${result.correct} из ${result.total}, нужно ${passScore}`;
}

function TestRow({ test, progress }: { test: ModuleTestEntry; progress: Progress }) {
  const result = progress[moduleTestKey(test.module)];
  const isDone = test.load !== null && result !== undefined && isPassed(result, test.passScore);
  const content = (
    <>
      <span className="row-id" aria-hidden="true">★</span>
      <span className="row-title">Итоговый тест модуля</span>
      <span className="row-note" data-done={isDone}>{testNote(test, result)}</span>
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
