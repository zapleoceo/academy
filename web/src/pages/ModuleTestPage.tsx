import type { CatalogModule } from '../content/catalog';
import { isPassed, moduleTestKey, type LessonResult } from '../content/progress';
import type { ModuleTestEntry } from '../content/types';
import { useAccount, type AccountState } from '../account/useAccount';
import { href } from '../lib/route';
import { Quiz } from '../ui/Quiz';
import { LoginButton, Unavailable } from '../ui/Unavailable';
import { useLoaded } from '../ui/useLoaded';
import { MissingPage } from './MissingPage';

const verdictFor = (passScore: number) => (result: LessonResult): string =>
  isPassed(result, passScore)
    ? 'Зачёт: тест пройден.'
    : `Для зачёта нужно ${passScore}. Прочитай пояснения и пройди тест ещё раз.`;

const LOCK_DETAILS: Partial<Record<AccountState['status'], string>> = {
  guest: 'Войди и пройди уроки модуля, тогда он откроется.',
  member: 'Он откроется после последнего урока модуля.',
};

const titleOf = (module: CatalogModule): string => `Итоговый тест модуля ${module.id}`;

interface TestProps {
  module: CatalogModule;
  test: ModuleTestEntry;
  load: NonNullable<ModuleTestEntry['load']>;
  result: LessonResult | null;
  onComplete: (result: LessonResult) => Promise<void>;
}

function ModuleTest({ module, test, load, result, onComplete }: TestProps) {
  const loading = useLoaded(load);
  return (
    <div className="page narrow">
      <p className="overline">
        Модуль «{module.title}» · вопросов: {test.count}
        {result && ` · лучший результат: ${result.correct} из ${result.total}`}
      </p>
      <h1>{titleOf(module)}</h1>
      <p className="lead">
        Ответь на все вопросы. Пояснение появится сразу после ответа.
        {' '}Для зачёта нужно верных ответов: {test.passScore} из {test.count}.
      </p>
      {loading.state === 'loading' && <p role="status">Загружаем тест…</p>}
      {loading.state === 'failed' && (
        <p className="notice" role="alert">Тест не загрузился. Проверь соединение и обнови страницу.</p>
      )}
      {loading.state === 'ready' && (
        <>
          <Quiz item={moduleTestKey(module.id)} questions={loading.content.quiz} onComplete={onComplete} title="Вопросы" verdict={verdictFor(test.passScore)}
            next={<a className="button primary" href={href.lessons}>К списку уроков</a>} />
        </>
      )}
    </div>
  );
}

interface ModuleTestPageProps {
  moduleId: string;
  catalog: CatalogModule[];
  result: LessonResult | null;
  onComplete: (result: LessonResult) => Promise<void>;
}

export function ModuleTestPage({ moduleId, catalog, result, onComplete }: ModuleTestPageProps) {
  const { status } = useAccount();
  const module = catalog.find((item) => item.id === moduleId);
  if (!module?.test) return <MissingPage />;
  const { test } = module;
  if (!test.load) {
    return (
      <Unavailable overline={`Модуль «${module.title}»`} title={titleOf(module)} reason="Тест пока закрыт."
        details={LOCK_DETAILS[status] ?? 'Он откроется, когда на сайте появится вход и все уроки модуля.'}
        action={status === 'guest' && <LoginButton />} />
    );
  }
  return <ModuleTest module={module} test={test} load={test.load} result={result} onComplete={onComplete} />;
}
