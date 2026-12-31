import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { lessons, moduleTests, scenes, texts } from 'virtual:academy-content';
import { withAccess } from './account/access';
import { api, isSignedOut } from './account/api';
import { browserVault, serverVault } from './account/demoVault';
import { leaveAccount } from './account/leave';
import { memberStore, unsavedData } from './account/memberData';
import { AccountContext, mayBeMember, useAccountState } from './account/useAccount';
import { buildCatalog, findLesson, moduleEndingWith, nextLesson } from './content/catalog';
import { FIRST_LESSON_ID, lessonPassScore } from './content/plan';
import { isPassed, moduleTestKey } from './content/progress';
import type { SceneContent } from './content/types';
import { withTestAccess } from './course/access';
import { useCourse } from './course/useCourse';
import { href, parseRoute, useHash, type Route } from './lib/route';
import { browserStore } from './lib/storage';
import { AccountPage } from './pages/AccountPage';
import { HomePage } from './pages/HomePage';
import { LessonsPage } from './pages/LessonsPage';
import { LoginPage } from './pages/LoginPage';
import { MissingPage } from './pages/MissingPage';
import { TeacherWidget } from './teacher/TeacherWidget';
import { TeacherSession, type TeacherAdapter, type TeacherLesson } from './teacher/session';
import { LeaveDialog } from './ui/LeaveDialog';
import { LoadBoundary } from './ui/LoadBoundary';
import { LockedLesson } from './ui/LockedLesson';
import { Shell } from './ui/Shell';

// Первая страница не ждёт код, который ей не нужен.
const CalculatorPage = lazy(() => import('./pages/CalculatorPage').then((module) => ({ default: module.CalculatorPage })));
const CalculatorsPage = lazy(() => import('./pages/CalculatorsPage').then((module) => ({ default: module.CalculatorsPage })));
const DemoPage = lazy(() => import('./pages/DemoPage').then((module) => ({ default: module.DemoPage })));
const LessonPage = lazy(() => import('./pages/LessonPage').then((module) => ({ default: module.LessonPage })));
const LessonPlayer = lazy(() => import('./player/LessonPlayer').then((module) => ({ default: module.LessonPlayer })));
const ModuleTestPage = lazy(() => import('./pages/ModuleTestPage').then((module) => ({ default: module.ModuleTestPage })));
const QualificationPage = lazy(() => import('./pages/QualificationPage').then((module) => ({ default: module.QualificationPage })));

const SCENE_IDS: ReadonlySet<string> = new Set(Object.keys(scenes));
const PUBLIC_PAGES: Route['page'][] = ['home', 'calculators', 'calculator', 'missing'];
const guestVault = browserVault(browserStore);
/** В сборке только 0.1; остальные загрузчики обращаются к серверу. */
const bundled = lessons.map((entry) => ({ ...entry, load: entry.load ?? texts[entry.meta.id] ?? null }));

type Action = () => Promise<unknown>;

interface Leaving {
  action: Action;
  /** Чьё стираем: к моменту ответа сеанс мог закончиться, и страница уже гостевая. */
  userId: string;
  losses: readonly string[];
  isDeletion?: boolean;
}

/** Сообщает, что страница из отдельного файла появилась на экране. */
function Shown({ onShow, children }: { onShow: () => void; children: ReactNode }) {
  useEffect(onShow, [onShow]);
  return children;
}

export function App({ teacherAdapter }: { teacherAdapter?: TeacherAdapter }) {
  const hash = useHash();
  const route = parseRoute(hash);
  const [account, { refresh, submit }] = useAccountState();
  const course = useCourse(account, submit);
  const member = account.status === 'member' ? account : null;
  const catalog = useMemo(
    () => withTestAccess(buildCatalog(...withAccess(bundled, moduleTests, member?.course.open ?? [])), course.open),
    [member, course.open],
  );
  const userId = member?.user.id ?? null;
  const teacherScope = member?.teacherVoice === true ? member.user.id : null;
  const teacher = useMemo(() => teacherAdapter && teacherScope !== null ? new TeacherSession(teacherAdapter) : null,
    [teacherAdapter, teacherScope]);
  const [shownStep, setShownStep] = useState<{ lessonId: string; position: number } | null>(null);
  const onStepShown = useCallback((lessonId: string, position: number | null): void => {
    setShownStep((current) => position !== null ? { lessonId, position } : current?.lessonId === lessonId ? null : current);
  }, []);
  const teacherLesson: TeacherLesson | null = teacher && (route.page === 'lesson' || route.page === 'lessonText') &&
    findLesson(catalog, route.id) && course.access(route.id) !== 'locked'
    ? { id: route.id, step: route.page === 'lesson' && shownStep?.lessonId === route.id ? shownStep.position : null,
      completed: course.done.includes(route.id) }
    : null;
  // Счёт живёт дольше страницы демо: несохранённая сделка не пропадает при переходе в другой раздел.
  const vault = useMemo(() => (member ? serverVault(member.demo, api.saveDemo) : guestVault), [member?.demo]);
  const main = useRef<HTMLElement>(null);
  const isFirstRender = useRef(true);
  const returnTo = useRef(href.lessons);
  const [leaving, setLeaving] = useState<(Leaving & { hasFailed: boolean }) | null>(null);
  const [isErased, setErased] = useState(false);

  const updateTitle = useCallback((): void => {
    document.title = `${main.current?.querySelector('h1')?.textContent ?? 'Главная'} · Шаг к рынку`;
  }, []);

  useEffect(updateTitle, [hash, account.status, updateTitle]);

  useEffect(() => {
    if (route.page !== 'login' && route.page !== 'account') returnTo.current = hash || href.home;
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    setErased(false);
    // Адрес сменился без перезагрузки: возвращаем наверх и экран, и чтение с клавиатуры.
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [hash]);

  /** Из пройденного первого урока вход ведёт сразу в следующий. */
  const pageAfterLogin = (): string => {
    const first = course.progress[FIRST_LESSON_ID];
    const next = nextLesson(catalog, FIRST_LESSON_ID);
    const isFirstDone = first !== undefined && isPassed(first, lessonPassScore(first.total));
    return next && isFirstDone && returnTo.current === href.lesson(FIRST_LESSON_ID) ? href.lesson(next.id) : returnTo.current;
  };

  /** Несохранённые сделки уходят на сервер первыми: обновление начинает счёт с того, что есть там. */
  const saveDeals = (): Promise<boolean> => vault.save().then(() => true, () => false);

  const retryTransfer = async (): Promise<void> => {
    await saveDeals();
    await refresh();
  };

  const finishLeaving = async (request: Leaving): Promise<void> => {
    teacher?.hangUp();
    try {
      setErased(await leaveAccount(request.action, memberStore(browserStore, request.userId), request.isDeletion));
    } catch (error) {
      // Сеанс закончился, учётная запись цела: страница уже просит войти ещё раз.
      if (request.isDeletion && isSignedOut(error)) return setLeaving(null);
      console.error('Выход не выполнен', error);
      setLeaving({ ...request, hasFailed: true });
      return;
    }
    setLeaving(null);
    await refresh(true);
  };

  const deleteAccount = async (): Promise<void> => {
    if (userId) await finishLeaving({ action: api.deleteAccount, userId, losses: [], isDeletion: true });
  };

  /** Выход стирает личное с устройства. О том, чего нет на сервере, сначала спрашиваем. */
  const leave = async (action: Action): Promise<void> => {
    if (!userId) return;
    teacher?.hangUp();
    const areDealsSaved = await saveDeals();
    const losses = [...unsavedData(memberStore(browserStore, userId)), ...(areDealsSaved ? [] : ['последние сделки демосчёта'])];
    if (losses.length > 0) setLeaving({ action, userId, losses, hasFailed: false });
    else await finishLeaving({ action, userId, losses });
  };

  /** Интерактив этого урока, если он готов и открыт ученику. */
  const sceneOf = (id: string): (() => Promise<SceneContent>) | null =>
    (course.access(id) !== 'locked' && scenes[id]) || null;

  const isWaiting = account.status === 'loading' && mayBeMember() && !PUBLIC_PAGES.includes(route.page);
  const isImmersive = !isWaiting && route.page === 'lesson' && sceneOf(route.id) !== null;

  const renderPage = (current: Route): ReactElement => {
    if (isWaiting) return <p role="status" className="page narrow">Загружаем…</p>;
    switch (current.page) {
      case 'home':
        return <HomePage catalog={catalog} course={course} />;
      case 'start':
        return <QualificationPage course={course} catalog={catalog} />;
      case 'lessons':
        return <LessonsPage catalog={catalog} progress={course.progress} course={course} scenes={SCENE_IDS} />;
      case 'lesson':
      case 'lessonText': {
        const lesson = findLesson(catalog, current.id);
        if (!lesson) return <MissingPage />;
        const scene = sceneOf(lesson.id);
        if (current.page === 'lesson' && scene) {
          return <LessonPlayer key={lesson.id} id={lesson.id} load={scene} course={course} next={nextLesson(catalog, lesson.id)}
            testModule={moduleEndingWith(catalog, lesson.id)?.id ?? null} onStepShown={teacher ? onStepShown : undefined} />;
        }
        if (course.access(lesson.id) === 'locked' || lesson.status !== 'ready') return <LockedLesson lesson={lesson} course={course} />;
        return <LessonPage key={hash} id={lesson.id} catalog={catalog} result={course.progress[lesson.id] ?? null}
          onComplete={course.saveResult} isReading={scene !== null} />;
      }
      case 'moduleTest': {
        const key = moduleTestKey(current.module);
        return <ModuleTestPage key={key} moduleId={current.module} catalog={catalog} result={course.progress[key] ?? null}
          onComplete={(result) => course.saveResult(key, result)} />;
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
        return <AccountPage notice={current.notice} onChange={() => refresh()}
          onLeave={(action) => void leave(action)} onDelete={() => void deleteAccount()} />;
      case 'missing':
        return <MissingPage />;
    }
  };

  return (
    <AccountContext value={account}>
      <Shell page={route.page} mainRef={main} persistent={browserStore.persistent} account={account} onLogout={() => void leave(api.logout)}
        onRetryTransfer={retryTransfer} isErased={isErased} isImmersive={isImmersive}
        teacher={teacher && <TeacherWidget key={teacherScope} session={teacher} lesson={teacherLesson} />}>
        <LoadBoundary key={route.page}>
          <Suspense fallback={<p role="status" className="page narrow">Загружаем…</p>}>
            <Shown key={hash} onShow={updateTitle}>{renderPage(route)}</Shown>
          </Suspense>
        </LoadBoundary>
        {leaving && (
          <LeaveDialog losses={leaving.losses} hasFailed={leaving.hasFailed} onStay={() => setLeaving(null)}
            onLeave={() => void finishLeaving(leaving)} />
        )}
      </Shell>
    </AccountContext>
  );
}
