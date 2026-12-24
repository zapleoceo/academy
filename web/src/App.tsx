import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { lessons, moduleTests } from 'virtual:academy-content';
import { withAccess } from './account/access';
import { api } from './account/api';
import { browserVault, serverVault } from './account/demoVault';
import { AccountContext, useAccountState } from './account/useAccount';
import { buildCatalog, findLesson, nextLesson } from './content/catalog';
import { FIRST_LESSON_ID, lessonPassScore } from './content/plan';
import { isPassed, loadProgress, moduleTestKey, saveProgress, withResult, type LessonResult } from './content/progress';
import { href, parseRoute, useHash, type Route } from './lib/route';
import { browserStore } from './lib/storage';
import { AccountPage } from './pages/AccountPage';
import { CalculatorPage } from './pages/CalculatorPage';
import { CalculatorsPage } from './pages/CalculatorsPage';
import { DemoPage } from './pages/DemoPage';
import { HomePage } from './pages/HomePage';
import { LessonPage } from './pages/LessonPage';
import { LessonsPage } from './pages/LessonsPage';
import { LoginPage } from './pages/LoginPage';
import { MissingPage } from './pages/MissingPage';
import { ModuleTestPage } from './pages/ModuleTestPage';
import { Shell } from './ui/Shell';

const PUBLIC_PAGES: Route['page'][] = ['home', 'calculators', 'calculator', 'missing'];
const NOTHING_OPEN: string[] = [];
const guestVault = browserVault(browserStore);

export function App() {
  const hash = useHash();
  const route = parseRoute(hash);
  const [account, { refresh, submit }] = useAccountState();
  const [guestProgress, setGuestProgress] = useState(() => loadProgress(browserStore));
  const member = account.status === 'member' ? account : null;
  const progress = member ? member.course.results : guestProgress;
  const open = member?.course.open ?? NOTHING_OPEN;
  const catalog = useMemo(() => buildCatalog(...withAccess(lessons, moduleTests, open)), [open]);
  const userId = member?.user.id ?? null;
  // Счёт живёт дольше страницы демо: несохранённая сделка не пропадает при переходе в другой раздел.
  const vault = useMemo(() => (member ? serverVault(member.demo, api.saveDemo) : guestVault), [member?.demo]);
  const main = useRef<HTMLElement>(null);
  const isFirstRender = useRef(true);
  const returnTo = useRef(href.lessons);

  useEffect(() => {
    document.title = `${main.current?.querySelector('h1')?.textContent ?? 'Главная'} · Шаг к рынку`;
  }, [hash, account.status]);

  useEffect(() => {
    if (route.page !== 'login' && route.page !== 'account') returnTo.current = hash || href.home;
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    // Адрес сменился без перезагрузки: возвращаем наверх и экран, и чтение с клавиатуры.
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [hash]);

  // После входа прогресс гостя уже перенесён и убран из браузера.
  useEffect(() => setGuestProgress(loadProgress(browserStore)), [userId]);

  const saveResult = async (id: string, result: LessonResult): Promise<void> => {
    if (member) return submit(id, result);
    const next = withResult(loadProgress(browserStore), id, result);
    saveProgress(browserStore, next);
    setGuestProgress(next);
  };

  /** Из пройденного первого урока вход ведёт сразу в следующий. */
  const pageAfterLogin = (): string => {
    const first = progress[FIRST_LESSON_ID];
    const next = nextLesson(catalog, FIRST_LESSON_ID);
    const isFirstDone = first !== undefined && isPassed(first, lessonPassScore(first.total));
    return next && isFirstDone && returnTo.current === href.lesson(FIRST_LESSON_ID) ? href.lesson(next.id) : returnTo.current;
  };

  const logout = (): void => {
    void api.logout().catch((error: unknown) => console.error('Выход не выполнен', error)).then(refresh);
  };

  const renderPage = (current: Route): ReactElement => {
    const isBundled = current.page === 'lesson' && findLesson(catalog, current.id)?.status === 'ready';
    if (account.status === 'loading' && !isBundled && !PUBLIC_PAGES.includes(current.page)) {
      return <p role="status" className="page narrow">Загружаем…</p>;
    }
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
        return <DemoPage key={userId ?? 'guest'} rawSeed={current.seed} vault={vault} />;
      case 'calculators':
        return <CalculatorsPage />;
      case 'calculator':
        return <CalculatorPage key={current.id} id={current.id} />;
      case 'login':
        return <LoginPage notice={current.notice} returnTo={pageAfterLogin()} />;
      case 'account':
        return <AccountPage notice={current.notice} onChange={refresh} />;
      case 'missing':
        return <MissingPage />;
    }
  };

  return (
    <AccountContext value={account}>
      <Shell page={route.page} mainRef={main} persistent={browserStore.persistent} account={account} onLogout={logout}>
        {renderPage(route)}
      </Shell>
    </AccountContext>
  );
}
