import type { ReactNode } from 'react';
import { useAccount, type AccountState } from '../account/useAccount';
import { findLesson, moduleEndingWith, nextLesson, type CatalogLesson, type CatalogModule } from '../content/catalog';
import { FIRST_LESSON_ID, lessonPassScore } from '../content/plan';
import { isPassed, type LessonResult } from '../content/progress';
import type { LessonEntry, LessonSource } from '../content/types';
import { href } from '../lib/route';
import { isSafeUrl, Markdown } from '../ui/Markdown';
import { Quiz } from '../ui/Quiz';
import { LoginButton, Unavailable } from '../ui/Unavailable';
import { useLoaded } from '../ui/useLoaded';
import { MissingPage } from './MissingPage';

function ModuleTestLink({ module }: { module: CatalogModule }) {
  return (
    <section className="module-test">
      <h2>Конец модуля «{module.title}»</h2>
      <p>Это последний урок модуля. Проверь себя по всему модулю.</p>
      <a className="button" href={href.moduleTest(module.id)}>Пройти итоговый тест</a>
    </section>
  );
}

const LOCK_DETAILS: Record<'guest' | 'member' | 'other', string> = {
  guest: 'Он откроется после входа: уроки идут по порядку.',
  member: 'Сначала пройди предыдущий урок и ответь на его вопросы.',
  other: 'Он откроется, когда на сайте появится вход.',
};

const LOCK_ACTIONS: Record<'guest' | 'member' | 'other', ReactNode> = {
  guest: <LoginButton />,
  member: <a className="button primary" href={href.lessons}>К списку уроков</a>,
  other: null,
};

const PROGRESS_NOTES: Record<'guest' | 'member' | 'other', string> = {
  guest: 'AI-наставник пока не работает. Прогресс хранится в этом браузере, после входа он перейдёт в твою учётную запись.',
  member: 'Прогресс хранится в твоей учётной записи. Подсказки открываются в интерактивном уроке.',
  other: 'AI-наставник и вход пока не работают. Прогресс хранится только в этом браузере.',
};

const audience = ({ status }: AccountState) => (status === 'guest' || status === 'member' ? status : 'other');

function UnavailableLesson({ lesson, after }: { lesson: CatalogLesson; after: ReactNode }) {
  const reader = audience(useAccount());
  const isPreparing = lesson.status === 'preparing';
  return (
    <Unavailable overline={`Урок ${lesson.id}`} title={lesson.title}
      reason={isPreparing ? 'Урок готовится.' : 'Урок пока закрыт.'}
      details={isPreparing ? 'Текст ещё не опубликован.' : LOCK_DETAILS[reader]}
      action={!isPreparing && LOCK_ACTIONS[reader]}>
      {after}
    </Unavailable>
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

interface ReadyLessonProps {
  entry: LessonEntry;
  result: LessonResult | null;
  onComplete: (result: LessonResult) => Promise<void>;
  next: CatalogLesson | null;
  after: ReactNode;
  isReading: boolean;
}

const verdictOf = ({ correct, total }: LessonResult): string =>
  correct >= lessonPassScore(total)
    ? 'Урок пройден.'
    : `Для зачёта нужно верных ответов: ${lessonPassScore(total)}. Прочитай пояснения и пройди вопросы ещё раз.`;

/** Гостю после первого урока предлагаем войти, ученику следующий урок, иначе кнопка по умолчанию. */
function nextStep(reader: keyof typeof LOCK_DETAILS, lessonId: string, next: CatalogLesson | null): ReactNode {
  if (reader === 'guest' && lessonId === FIRST_LESSON_ID) {
    return <a className="button primary" href={href.login}>Войти и продолжить</a>;
  }
  if (reader === 'member' && next?.status === 'ready') {
    return <a className="button primary" href={href.lesson(next.id)}>Следующий урок</a>;
  }
  return undefined;
}

function ReadyLesson({ entry, result, onComplete, next, after, isReading }: ReadyLessonProps) {
  const loading = useLoaded(entry.load);
  const reader = audience(useAccount());
  const meta = (loading.state === 'ready' && loading.content.meta) || entry.meta;
  return (
    <div className="page narrow">
      <p className="overline">
        Урок {meta.id}{meta.minutes && ` · ${meta.minutes} мин`}
        {result && ` · ${isPassed(result, lessonPassScore(result.total)) ? 'пройден, ' : ''}верно ${result.correct} из ${result.total}`}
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
          {isReading ? <p className="actions"><a className="button primary" href={href.lesson(meta.id)}>Пройти урок с заданиями</a></p> : loading.content.quiz.length > 0
            ? <Quiz item={meta.id} questions={loading.content.quiz} onComplete={onComplete} verdict={verdictOf} next={nextStep(reader, meta.id, next)} />
            : <p className="muted">Вопросы к уроку готовятся.</p>}
          {after}
          <p className="muted lesson-note">{PROGRESS_NOTES[reader]}</p>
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
  onComplete: (id: string, result: LessonResult) => Promise<void>;
  /** Только текст: вопросы и зачёт живут в интерактивном уроке. */
  isReading?: boolean;
}

export function LessonPage({ id, catalog, result, onComplete, isReading = false }: LessonPageProps) {
  const lesson = findLesson(catalog, id);
  if (!lesson) return <MissingPage />;
  const ending = moduleEndingWith(catalog, id);
  const after = ending && <ModuleTestLink module={ending} />;
  if (lesson.status !== 'ready' || !lesson.entry) return <UnavailableLesson lesson={lesson} after={after} />;
  return <ReadyLesson entry={lesson.entry} result={result} onComplete={(done) => onComplete(id, done)} next={nextLesson(catalog, id)} after={after} isReading={isReading} />;
}
