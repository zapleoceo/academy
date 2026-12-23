import type { CatalogLesson, CatalogModule } from '../content/catalog';
import type { Progress } from '../content/progress';
import { href } from '../lib/route';

function describe({ id, status, entry }: CatalogLesson, progress: Progress): string {
  const result = progress[id];
  if (status === 'preparing') return 'Урок готовится';
  if (status === 'locked') return 'Откроется, когда появится вход';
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
          </ul>
        </section>
      ))}
    </div>
  );
}
