import type { CatalogModule } from '../content/catalog';
import { isPassed, type LessonResult } from '../content/progress';
import type { ModuleTestEntry } from '../content/types';
import { href } from '../lib/route';
import { Quiz } from '../ui/Quiz';
import { useLoaded } from '../ui/useLoaded';
import { MissingPage } from './MissingPage';

const verdictFor = (passScore: number | null) => (result: LessonResult): string => {
  if (!isPassed(result, passScore)) return `Для зачёта нужно ${passScore}. Прочитай пояснения и пройди тест ещё раз.`;
  return passScore === null ? 'Тест пройден.' : 'Зачёт: тест пройден.';
};

interface TestProps {
  module: CatalogModule;
  test: ModuleTestEntry;
  result: LessonResult | null;
  onComplete: (result: LessonResult) => void;
}

function ModuleTest({ module, test, result, onComplete }: TestProps) {
  const loading = useLoaded(test.load);
  return (
    <div className="page narrow">
      <p className="overline">
        Модуль «{module.title}» · вопросов: {test.count}
        {result && ` · лучший результат: ${result.correct} из ${result.total}`}
      </p>
      <h1>Итоговый тест модуля {module.id}</h1>
      <p className="lead">
        Ответь на все вопросы. Пояснение появится сразу после ответа.
        {test.passScore !== null && ` Для зачёта нужно верных ответов: ${test.passScore} из ${test.count}.`}
      </p>
      {loading.state === 'loading' && <p role="status">Загружаем тест…</p>}
      {loading.state === 'failed' && (
        <p className="notice" role="alert">Тест не загрузился. Проверь соединение и обнови страницу.</p>
      )}
      {loading.state === 'ready' && (
        <>
          <Quiz questions={loading.content.quiz} onComplete={onComplete} title="Вопросы" verdict={verdictFor(test.passScore)}
            next={<a className="button primary" href={href.lessons}>К списку уроков</a>} />
          <p className="muted lesson-note">Прогресс хранится только в этом браузере.</p>
        </>
      )}
    </div>
  );
}

interface ModuleTestPageProps {
  moduleId: string;
  catalog: CatalogModule[];
  result: LessonResult | null;
  onComplete: (result: LessonResult) => void;
}

export function ModuleTestPage({ moduleId, catalog, result, onComplete }: ModuleTestPageProps) {
  const module = catalog.find((item) => item.id === moduleId);
  if (!module?.test) return <MissingPage />;
  return <ModuleTest module={module} test={module.test} result={result} onComplete={onComplete} />;
}
