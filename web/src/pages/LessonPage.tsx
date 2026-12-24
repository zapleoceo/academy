import { useEffect, useState } from 'react';
import { findLesson, type CatalogLesson, type CatalogModule } from '../content/catalog';
import type { LessonResult } from '../content/progress';
import type { LessonContent, LessonEntry, LessonSource } from '../content/types';
import { href } from '../lib/route';
import { isSafeUrl, Markdown } from '../ui/Markdown';
import { Quiz } from '../ui/Quiz';
import { MissingPage } from './MissingPage';

function UnavailableLesson({ lesson }: { lesson: CatalogLesson }) {
  const isPreparing = lesson.status === 'preparing';
  return (
    <div className="page narrow">
      <p className="overline">Урок {lesson.id}</p>
      <h1>{lesson.title}</h1>
      <p className="lead"><strong>{isPreparing ? 'Урок готовится.' : 'Урок пока закрыт.'}</strong>{' '}
        {isPreparing ? 'Текст ещё не опубликован.' : 'Он откроется, когда на сайте появится вход.'}{' '}
        Демо и калькуляторы уже работают.
      </p>
      <div className="actions">
        <a className="button primary" href={href.demo}>Открыть демо</a>
        <a className="button" href={href.calculators}>К калькуляторам</a>
      </div>
    </div>
  );
}

function Sources({ sources }: { sources: LessonSource[] }) {
  if (sources.length === 0) return null;
  return (
    <section className="sources">
      <h2>Источники</h2>
      <ul>
        {sources.map(({ title, url }) => (
          <li key={`${title}${url}`}>
            {url && isSafeUrl(url) ? <a href={url} target="_blank" rel="noopener noreferrer">{title}</a> : title}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** В большинстве уроков задание уже есть в тексте; второй раз из шапки его не выводим. */
const hasTaskSection = (body: string): boolean => /^##\s+Задание/m.test(body);

type Loading = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; content: LessonContent };

function useLessonContent(entry: LessonEntry): Loading {
  const [loading, setLoading] = useState<Loading>({ state: 'loading' });
  useEffect(() => {
    let isCurrent = true;
    entry.load?.().then(
      (content) => isCurrent && setLoading({ state: 'ready', content }),
      (error: unknown) => {
        console.error('Не удалось загрузить урок', error);
        if (isCurrent) setLoading({ state: 'failed' });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [entry]);
  return loading;
}

interface ReadyLessonProps {
  entry: LessonEntry;
  result: LessonResult | null;
  onComplete: (result: LessonResult) => void;
}

function ReadyLesson({ entry: { meta }, entry, result, onComplete }: ReadyLessonProps) {
  const loading = useLessonContent(entry);
  return (
    <div className="page narrow">
      <p className="overline">
        Урок {meta.id}{meta.minutes && ` · ${meta.minutes} мин`}
        {result && ` · пройден, верно ${result.correct} из ${result.total}`}
      </p>
      <h1>{meta.title}</h1>
      {meta.goal && <p className="lead">{meta.goal}</p>}
      {loading.state === 'loading' && <p role="status">Загружаем урок…</p>}
      {loading.state === 'failed' && (
        <p className="notice" role="alert">Урок не загрузился. Проверь соединение и обнови страницу.</p>
      )}
      {loading.state === 'ready' && (
        <>
          {loading.content.image && <img className="lesson-image" {...loading.content.image} />}
          <article className="prose"><Markdown source={loading.content.body} /></article>
          {meta.task && !hasTaskSection(loading.content.body) && (
            <section className="task">
              <h2>Задание</h2>
              <Markdown source={meta.task} />
            </section>
          )}
          {loading.content.quiz.length > 0
            ? <Quiz questions={loading.content.quiz} onComplete={onComplete} />
            : <p className="muted">Вопросы к уроку готовятся.</p>}
          <p className="muted lesson-note">ИИ-наставник и вход пока не работают. Прогресс хранится только в этом браузере.</p>
          <Sources sources={meta.sources} />
        </>
      )}
    </div>
  );
}

interface LessonPageProps {
  id: string;
  catalog: CatalogModule[];
  result: LessonResult | null;
  onComplete: (id: string, result: LessonResult) => void;
}

export function LessonPage({ id, catalog, result, onComplete }: LessonPageProps) {
  const lesson = findLesson(catalog, id);
  if (!lesson) return <MissingPage />;
  if (lesson.status !== 'ready' || !lesson.entry) return <UnavailableLesson lesson={lesson} />;
  return <ReadyLesson entry={lesson.entry} result={result} onComplete={(next) => onComplete(id, next)} />;
}
