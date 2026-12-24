import { useEffect, useRef, useState, type ReactElement } from 'react';
import { lessons, moduleTests } from 'virtual:academy-content';
import { buildCatalog } from './content/catalog';
import { loadProgress, moduleTestKey, saveProgress, withResult, type LessonResult } from './content/progress';
import { parseRoute, useHash, type Route } from './lib/route';
import { browserStore } from './lib/storage';
import { CalculatorPage } from './pages/CalculatorPage';
import { CalculatorsPage } from './pages/CalculatorsPage';
import { DemoPage } from './pages/DemoPage';
import { HomePage } from './pages/HomePage';
import { LessonPage } from './pages/LessonPage';
import { LessonsPage } from './pages/LessonsPage';
import { MissingPage } from './pages/MissingPage';
import { ModuleTestPage } from './pages/ModuleTestPage';
import { Shell } from './ui/Shell';

const catalog = buildCatalog(lessons, moduleTests);

export function App() {
  const hash = useHash();
  const route = parseRoute(hash);
  const [progress, setProgress] = useState(() => loadProgress(browserStore));
  const main = useRef<HTMLElement>(null);
  const isFirstRender = useRef(true);

  useEffect(() => {
    document.title = `${main.current?.querySelector('h1')?.textContent ?? 'Главная'} · Шаг к рынку`;
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    // Адрес сменился без перезагрузки: возвращаем наверх и экран, и чтение с клавиатуры.
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [hash]);

  const saveResult = (id: string, result: LessonResult): void => {
    const next = withResult(progress, id, result);
    saveProgress(browserStore, next);
    setProgress(next);
  };

  const renderPage = (current: Route): ReactElement => {
    switch (current.page) {
      case 'home':
        return <HomePage catalog={catalog} progress={progress} />;
      case 'lessons':
        return <LessonsPage catalog={catalog} progress={progress} />;
      case 'lesson':
        return <LessonPage key={current.id} id={current.id} catalog={catalog} result={progress[current.id] ?? null} onComplete={saveResult} />;
      case 'moduleTest': {
        const key = moduleTestKey(current.module);
        return <ModuleTestPage key={key} moduleId={current.module} catalog={catalog} result={progress[key] ?? null}
          onComplete={(result) => saveResult(key, result)} />;
      }
      case 'demo':
        return <DemoPage rawSeed={current.seed} />;
      case 'calculators':
        return <CalculatorsPage />;
      case 'calculator':
        return <CalculatorPage key={current.id} id={current.id} />;
      case 'missing':
        return <MissingPage />;
    }
  };

  return <Shell page={route.page} mainRef={main} persistent={browserStore.persistent}>{renderPage(route)}</Shell>;
}
