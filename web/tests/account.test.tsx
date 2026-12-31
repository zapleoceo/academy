import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportCourse } from '../content-plugin/export';
import { academyContent, readLessons } from '../content-plugin/plugin';
import { withAccess } from '../src/account/access';
import { api, ApiError, isSignedOut, onSignedOut, type DemoState, type User } from '../src/account/api';
import { serverVault } from '../src/account/demoVault';
import { leaveAccount } from '../src/account/leave';
import { claimGuestData, forgetPersonalData, memberStore, unsavedData } from '../src/account/memberData';
import { transferBrowserData } from '../src/account/transfer';
import { LESSON_IDS } from '../src/course/access';
import { loadDevice, placementAnswers, saveDevice, withPlacement } from '../src/course/deviceState';
import { startLesson, TOPICS, type Verdict } from '../src/course/qualification';
import { AccountContext, type AccountState } from '../src/account/useAccount';
import { buildCatalog } from '../src/content/catalog';
import { checkAnswer } from '../src/content/check';
import { loadProgress, saveProgress, withResult } from '../src/content/progress';
import type { LessonEntry } from '../src/content/types';
import { parseRoute } from '../src/lib/route';
import { useCourse, type Course } from '../src/course/useCourse';
import { browserStore, createStore, type Store } from '../src/lib/storage';
import { AccountPage } from '../src/pages/AccountPage';
import { LessonPage } from '../src/pages/LessonPage';
import { LockedLesson } from '../src/ui/LockedLesson';
import { LessonsPage } from '../src/pages/LessonsPage';
import { LoginPage } from '../src/pages/LoginPage';
import { applyDeal, loadAccount, newAccount, saveAccount, type Account } from '../src/sim/account';
import { AccountMenu } from '../src/ui/AccountMenu';
import { Shell } from '../src/ui/Shell';

const contentDir = fileURLToPath(new URL('../../content', import.meta.url));
const done = (): Promise<void> => Promise.resolve();

function memoryStore(): Store {
  const saved = new Map<string, string>();
  return createStore(() => ({
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => void saved.set(key, value),
    removeItem: (key) => void saved.delete(key),
  }));
}

const user: User = { id: 'u1', name: 'Аня', identities: [{ provider: 'google', label: 'a@example.org' }], mergeOffer: null };
const guest: AccountState = { status: 'guest', providers: ['google', 'telegram'] };
const member: AccountState = {
  status: 'member', providers: ['google', 'telegram'], user, course: { results: {}, open: ['0.1', '0.2'] }, demo: { version: 0, account: null },
};
const entry = (id: string, isBundled: boolean): LessonEntry => ({
  meta: { id, module: '0', title: `Урок ${id}`, goal: '', minutes: 5, open: isBundled, task: '', sources: [] },
  load: isBundled ? () => Promise.resolve({ body: '', quiz: [], image: null }) : null,
});
const entries = [entry('0.1', true), entry('0.2', false), entry('0.3', false)];
const show = (state: AccountState, page: React.ReactNode): string =>
  renderToStaticMarkup(<AccountContext value={state}>{page}</AccountContext>);

afterEach(() => vi.unstubAllGlobals());

describe('закрытые уроки', () => {
  it('в публичную сборку попадает только название', () => {
    const index = (academyContent(contentDir).load as (id: string) => string)('\0virtual:academy-content');
    const closed = readLessons(contentDir).filter(({ meta }) => !meta.open);
    expect(closed.length).toBeGreaterThan(20);
    for (const { meta } of closed) {
      expect(index).toContain(meta.title);
      if (meta.goal) expect(index).not.toContain(JSON.stringify(meta.goal));
      if (meta.task) expect(index).not.toContain(JSON.stringify(meta.task));
    }
  });

  it('серверу уходят все уроки по порядку программы, с вопросами и порогом', () => {
    const { lessons, tests, placement } = exportCourse(contentDir);
    // Верный вариант и урок темы на сервере те же, что на странице подбора.
    expect(placement.topics.map(({ answer, control }) => [answer, control])).toEqual(TOPICS.map((topic) => [topic.options[0], topic.control.options[0]]));
    expect(placement.topics[0]?.opens).toBe(startLesson({}));
    for (const { opens } of placement.topics) expect(LESSON_IDS).toContain(opens);
    expect(lessons.map(({ id }) => id).slice(0, 4)).toEqual(['0.1', '0.2', '0.3', '1.1']);
    expect(lessons).toHaveLength(readLessons(contentDir).length);
    for (const lesson of lessons) expect(lesson.steps.length).toBeGreaterThanOrEqual(6);
    for (const { quiz, passScore } of lessons) expect([quiz.length, passScore]).toEqual([3, 2]);
    expect(tests.map(({ id, lastLesson }) => [id, lastLesson])).toEqual(
      [['module-0', '0.3'], ['module-1', '1.6'], ['module-2', '2.6'], ['module-6', '6.6'], ['module-7', '7.5']],
    );
  });

  it('открывается ровно то, что назвал сервер, и функция загрузки не меняется', () => {
    const [first] = withAccess(entries, [], ['0.1', '0.2']);
    const [second] = withAccess(entries, [], ['0.1', '0.2', '0.3']);
    expect(buildCatalog(first)[0]?.lessons.map(({ status }) => status)).toEqual(['ready', 'ready', 'locked']);
    expect(second[1]?.load).toBe(first[1]?.load);
    expect(withAccess(entries, [], [])[0][1]?.load).toBeNull();
  });

  it('верный ответ закрытого урока спрашивает у сервера, открытого берёт из сборки', async () => {
    const check = vi.spyOn(api, 'check').mockResolvedValue({ correct: 0, explanation: 'с сервера' });
    const open = [{ question: 'В?', options: ['а', 'б'], correct: 1, explainCorrect: 'да', explainWrong: 'нет' }];
    expect(await checkAnswer('0.1', open, 0, 0)).toEqual({ correct: 1, explanation: 'нет' });
    expect(check).not.toHaveBeenCalled();
    expect(await checkAnswer('0.2', [{ question: 'В?', options: ['а', 'б'] }], 0, 1)).toEqual({ correct: 0, explanation: 'с сервера' });
    check.mockRestore();
  });
});

describe('экраны входа', () => {
  const lessons = (state: AccountState): string => show(state, <LessonsPage catalog={buildCatalog(entries)} progress={{}} />);

  it('без сервера сайт выглядит как раньше', () => {
    const absent: AccountState = { status: 'absent' };
    expect(renderToStaticMarkup(<AccountMenu account={absent} onLogout={() => {}} />)).toBe('');
    expect(lessons(absent)).toContain('Откроется, когда появится вход');
    expect(show(absent, <LoginPage notice={null} returnTo="#/" />)).toContain('Вход пока не работает');
  });

  it('показывает только настроенные способы входа', () => {
    const both = show(guest, <LoginPage notice="cancelled" returnTo="#/" />);
    expect(both).toContain('Войти через Google');
    expect(both).toContain('Войти через Telegram');
    expect(both).toContain('Вход отменён');
    const single = show({ status: 'guest', providers: ['telegram'] }, <LoginPage notice={null} returnTo="#/" />);
    expect(single).not.toContain('Google');
  });

  it('объясняет, почему урок закрыт', () => {
    const page = (state: AccountState) =>
      show(state, <LessonPage id="0.3" catalog={buildCatalog(entries)} result={null} onComplete={done} />);
    expect(lessons(guest)).toContain('Откроется после входа');
    expect(page(guest)).toContain('href="#/login"');
    expect(page(member)).toContain('Сначала пройди предыдущий урок');
    expect(page(member)).not.toContain('href="#/login"');
  });

  it('учётная запись: привязка второго входа и предложение объединить', () => {
    const page = (state: AccountState) => show(state, <AccountPage notice={null} onChange={done} onLeave={() => {}} onDelete={() => {}} />);
    expect(page(member)).toContain('Привязать Telegram');
    expect(page(member)).not.toContain('Привязать Google');
    const offered = page({ ...member, user: { ...user, mergeOffer: { provider: 'telegram', label: 'anya' } } });
    expect(offered).toContain('Telegram: anya');
    expect(offered).toContain('Объединить');
    expect(page(guest)).toContain('href="#/login"');
  });

  it('адреса', () => {
    expect(parseRoute('#/login/expired')).toEqual({ page: 'login', notice: 'expired' });
    expect(parseRoute('#/account')).toEqual({ page: 'account', notice: null });
  });
});

describe('ответы сервера', () => {
  const answer = (status: number, body: string | null, type = 'application/json') =>
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(body, { status, headers: { 'Content-Type': type } })));

  it('404 и страница вместо ответа значат, что сервера нет', async () => {
    answer(404, '<html>', 'text/html');
    expect(await api.me()).toBeNull();
    answer(200, '<html>', 'text/html');
    expect(await api.me()).toBeNull();
  });

  it('пустой ответ 204 не считается ошибкой', async () => {
    answer(204, null);
    expect(await api.merge()).toBeNull();
  });

  it('конец сеанса отличается от обрыва связи, и страница узнаёт о нём сразу', async () => {
    const react = vi.fn();
    onSignedOut(react);
    answer(502, null);
    await expect(api.submit('0.1', [0])).rejects.toSatisfy((error) => !isSignedOut(error));
    expect(react).not.toHaveBeenCalled();
    answer(401, '{}');
    await expect(api.submit('0.1', [0])).rejects.toSatisfy(isSignedOut);
    expect(react).toHaveBeenCalledOnce();
    onSignedOut(() => {});
  });

  it('сбой сервера не выдаёт себя за отсутствие входа', async () => {
    answer(502, '<html>', 'text/html');
    await expect(api.me()).rejects.toMatchObject({ status: 502 });
  });
});

describe('перенос прогресса из браузера', () => {
  const played: Account = applyDeal(newAccount(), 7, -10);
  const filled = (): Store => {
    const store = memoryStore();
    saveProgress(store, withResult({}, '0.1', { correct: 3, total: 3, answers: [1, 0, 2] }));
    saveAccount(store, played);
    return store;
  };

  it('отправляет ответы и счёт, потом убирает их из браузера', async () => {
    const store = filled();
    const send = vi.fn(() => Promise.resolve({ demoTaken: true }));
    expect(await transferBrowserData(store, send, false)).toBe(true);
    expect(send).toHaveBeenCalledWith({ results: { '0.1': { correct: 3, total: 3, answers: [1, 0, 2] } }, demo: played });
    expect([loadProgress(store), loadAccount(store)]).toEqual([{}, newAccount()]);
    expect(await transferBrowserData(store, send, true)).toBe(false);
  });

  it('подобранный уровень уходит ответами, а не номером урока', async () => {
    const store = memoryStore();
    const answer = (verdict: Verdict, by: string) => ({ verdict, by, source: 'quick' as const, criteria: 1, at: '' });
    const good = { '0.2': answer('yes', '60 000 ₸'), '0.3': { ...answer('yes', 'Нет'), isControl: true }, '1.3': answer('no', 'Не знаю') };
    saveDevice(store, withPlacement({ ...loadDevice(store), notes: { goal: 'Подушка' } }, good));
    // Второй подбор вышел хуже: открытым остаётся прежний урок, и подтверждают его прежние ответы.
    saveDevice(store, withPlacement(loadDevice(store), { '0.2': answer('no', 'Не знаю') }));
    expect(loadDevice(store).start).toBe('1.1');
    const send = vi.fn(() => Promise.resolve({ demoTaken: true }));
    expect(await transferBrowserData(store, send, false)).toBe(true);
    expect(send).toHaveBeenCalledWith({
      results: {}, demo: null,
      placement: {
        '0.2': { text: '60 000 ₸', isControl: false }, '0.3': { text: 'Нет', isControl: true }, '1.3': { text: 'Не знаю', isControl: false },
      },
    });
    expect(loadDevice(store)).toMatchObject({ start: null, topics: {}, placed: {}, notes: { goal: 'Подушка' } });
    expect(await transferBrowserData(store, send, false)).toBe(false);
  });

  it('уровень, подобранный до обновления сайта, тоже переносится', () => {
    const store = memoryStore();
    store.write('course', { start: '0.3', topics: { '0.2': { verdict: 'yes', by: '60 000 ₸' } } });
    expect(placementAnswers(loadDevice(store))).toEqual({ '0.2': { text: '60 000 ₸', isControl: false } });
  });

  it('при обрыве связи всё остаётся в браузере', async () => {
    const store = filled();
    await expect(transferBrowserData(store, () => Promise.reject(new Error('нет сети')), false)).rejects.toThrow();
    expect(loadProgress(store)['0.1']).toMatchObject({ correct: 3 });
    expect(loadAccount(store)).toEqual(played);
  });

  it('второй демосчёт не затирает серверный и не пропадает молча', async () => {
    const store = filled();
    const send = vi.fn(() => Promise.resolve({ demoTaken: true }));
    await transferBrowserData(store, send, true);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ demo: null }));
    expect(loadAccount(store)).toEqual(played);
  });

  it('старый результат без ответов дополняется ответами', () => {
    const old = { '0.1': { correct: 3, total: 3 } };
    expect(withResult(old, '0.1', { correct: 3, total: 3, answers: [1, 1, 1] })['0.1']?.answers).toEqual([1, 1, 1]);
  });
});

describe('чьи данные в браузере', () => {
  const answered = { '0.1': { correct: 3, total: 3, answers: [1, 0, 2] } };
  const guestBrowser = (): Store => {
    const store = memoryStore();
    saveProgress(store, answered);
    saveDevice(store, { ...loadDevice(store), start: '1.1', steps: { '1.1': 3 }, notes: { goal: 'Подушка' } });
    saveAccount(store, applyDeal(newAccount(), 7, -10));
    return store;
  };

  it('перенос первого сорвался: второй не получает ничего, первый переносит своё позже', async () => {
    const store = guestBrowser();
    const [first, second] = [memberStore(store, 'u1'), memberStore(store, 'u2')];
    claimGuestData(store, first);
    await expect(transferBrowserData(first, () => Promise.reject(new Error('нет сети')), false)).rejects.toThrow();

    claimGuestData(store, second);
    const send = vi.fn(() => Promise.resolve({ demoTaken: true }));
    expect(await transferBrowserData(second, send, false)).toBe(false);
    expect(send).not.toHaveBeenCalled();
    for (const other of [store, second]) {
      expect(loadProgress(other)).toEqual({});
      expect(loadDevice(other)).toMatchObject({ start: null, steps: {}, notes: {} });
      expect(loadAccount(other)).toEqual(newAccount());
    }

    claimGuestData(store, first);
    expect(await transferBrowserData(first, send, false)).toBe(true);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ results: answered }));
  });

  it('сделанное в гостях потом складывается с тем, что не успело перенестись', () => {
    const store = guestBrowser();
    const own = memberStore(store, 'u1');
    claimGuestData(store, own);
    saveProgress(store, { '0.2': { correct: 2, total: 3 } });
    saveDevice(store, { ...loadDevice(store), start: '0.2', notes: { reason: 'Спокойствие' } });
    claimGuestData(store, own);
    expect(Object.keys(loadProgress(own))).toEqual(['0.1', '0.2']);
    expect(loadDevice(own)).toMatchObject({ start: '1.1', notes: { goal: 'Подушка', reason: 'Спокойствие' } });
    expect(loadAccount(own).deals).toBe(1);
  });

  it('перед выходом названо всё, чего нет на сервере, после выхода не остаётся ничего', async () => {
    const store = guestBrowser();
    const own = memberStore(store, 'u1');
    claimGuestData(store, own);
    expect(unsavedData(own)).toHaveLength(4);
    await transferBrowserData(own, () => Promise.resolve({ demoTaken: true }), false);
    expect(unsavedData(own)).toEqual(['твоя цель и записи о тратах', 'место, на котором ты остановился в уроке']);
    forgetPersonalData(own);
    expect(unsavedData(own)).toEqual([]);
    expect(loadDevice(own).notes).toEqual({});
  });

  it('кончился сеанс: страница зовёт войти ещё раз, самого вышедшего не зовёт', () => {
    const page = (isExpired: boolean) => renderToStaticMarkup(
      <Shell page="lessons" mainRef={{ current: null }} persistent account={{ status: 'guest', providers: ['google'], isExpired }} onLogout={() => {}} onRetryTransfer={done}>
        урок
      </Shell>);
    expect(page(true)).toContain('Войди ещё раз');
    expect(page(false)).not.toContain('Войди ещё раз');
  });

  it('закрытая лавка после конца сеанса говорит, что ответы целы', () => {
    const lesson = buildCatalog(entries)[0]!.lessons[1]!;
    const course = { access: () => 'locked', current: '0.1' } as unknown as Course;
    const page = (hasSavedAnswers: boolean) =>
      show({ status: 'guest', providers: ['google'], isExpired: true, hasSavedAnswers }, <LockedLesson lesson={lesson} course={course} />);
    expect(page(true)).toContain('Твои ответы сохранены в этом браузере и засчитаются после входа');
    expect(page(true).match(/href="#\/login"/g)).toHaveLength(1);
    expect(page(false)).not.toContain('ответы сохранены');
  });

  it('выход после конца сеанса стирает личное, сбой связи и удаление без сеанса не стирают', async () => {
    const own = memberStore(guestBrowser(), 'u1');
    const fill = (): void => saveProgress(own, answered);
    const fail = (status: number) => () => Promise.reject(new ApiError(status, null));
    fill();
    await expect(leaveAccount(fail(502), own)).rejects.toThrow();
    await expect(leaveAccount(fail(401), own, true)).rejects.toThrow();
    expect(loadProgress(own)).toEqual(answered);
    expect(await leaveAccount(fail(401), own)).toBe(true);
    expect(loadProgress(own)).toEqual({});
    fill();
    expect(await leaveAccount(done, own)).toBe(false);
    expect(loadProgress(own)).toEqual({});
  });

  it('уже вышедшему страница говорит правду, а не зовёт продолжить', () => {
    const page = renderToStaticMarkup(
      <Shell page="account" mainRef={{ current: null }} persistent isErased account={{ status: 'guest', providers: ['google'], isExpired: true }} onLogout={() => {}} onRetryTransfer={done}>
        запись
      </Shell>);
    expect(page).toContain('Ты уже вышел, на этом устройстве всё стёрто');
    expect(page).not.toContain('Войди ещё раз');
  });

  it('сорванный перенос виден на странице и его можно повторить', () => {
    const page = (isTransferPending: boolean) => renderToStaticMarkup(
      <Shell page="lessons" mainRef={{ current: null }} persistent account={{ ...member, isTransferPending }} onLogout={() => {}} onRetryTransfer={done}>
        урок
      </Shell>);
    expect(page(true)).toContain('Повторить перенос');
    expect(page(false)).not.toContain('Повторить перенос');
  });
});

describe('демосчёт на сервере', () => {
  const deal = (seed: number, net: number) => (account: Account): Account => applyDeal(account, seed, net);

  it('сделки отправляются по очереди, с номером версии', async () => {
    const versions: number[] = [];
    const vault = serverVault({ version: 0, account: null }, (version, account) => {
      versions.push(version);
      return Promise.resolve({ version: version + 1, account });
    });
    await Promise.all([vault.save(deal(1, 5)), vault.save(deal(2, -7))]);
    expect(versions).toEqual([0]);
    await vault.save(deal(3, 1));
    expect(versions).toEqual([0, 1]);
    expect(vault.current).toMatchObject({ balance: 9999, deals: 3 });
  });

  it('сделка с другого устройства не затирается', async () => {
    let server: DemoState = { version: 5, account: deal(1, 100)(newAccount()) };
    const vault = serverVault({ version: 4, account: newAccount() }, (version, account) => {
      if (version !== server.version) return Promise.reject(new ApiError(409, server));
      server = { version: version + 1, account };
      return Promise.resolve(server);
    });
    expect(await vault.save(deal(2, -30))).toMatchObject({ balance: 10_070, deals: 2, playedSeeds: [1, 2] });
  });

  it('после сбоя сделка уходит со следующей попыткой', async () => {
    let isDown = true;
    const vault = serverVault({ version: 1, account: newAccount() }, (version, account) =>
      isDown ? Promise.reject(new ApiError(502, null)) : Promise.resolve({ version: version + 1, account }));
    await expect(vault.save(deal(1, 5))).rejects.toThrow();
    expect(vault.current.deals).toBe(1);
    isDown = false;
    expect(await vault.save()).toMatchObject({ deals: 1, balance: 10_005 });
  });
});


describe('гостевой доступ после локального прогресса и подбора', () => {
  afterEach(() => {
    browserStore.remove('progress');
    browserStore.remove('course');
  });

  it('старые зачёты и уровень не открывают уроки или тесты без входа', () => {
    saveProgress(browserStore, Object.fromEntries(LESSON_IDS.map((id) => [id, { correct: 3, total: 3 }])));
    saveDevice(browserStore, { ...loadDevice(browserStore), start: '7.5' });
    function Probe() {
      const course = useCourse(guest, async () => {});
      expect(course.open).toEqual(['0.1']);
      expect(course.current).toBe('0.1');
      for (const id of [...LESSON_IDS.slice(1), 'module-0', 'module-7']) expect(course.access(id)).toBe('locked');
      expect(course.progress['7.5']).toBeDefined();
      return null;
    }
    renderToStaticMarkup(<Probe />);
  });

  it('вошедший получает доступ согласно ответу сервера', () => {
    function Probe() {
      const course = useCourse(member, async () => {});
      expect(course.access('0.2')).not.toBe('locked');
      expect(course.access('0.3')).toBe('locked');
      return null;
    }
    renderToStaticMarkup(<Probe />);
  });

  it('все сцены после 0.1 выдаются сервером, прямой импорт запрещён', () => {
    const load = academyContent(contentDir).load as (id: string) => string;
    const index = load('\0virtual:academy-content');
    expect(index).toContain('import("virtual:academy-scene/0.1")');
    for (const id of LESSON_IDS.slice(1)) {
      expect(index).not.toContain(`import("virtual:academy-scene/${id}")`);
      expect(index).not.toContain(`import("virtual:academy-text/${id}")`);
      expect(index).toContain(`api.scene("${id}")`);
      expect(() => load(`\0virtual:academy-scene/${id}`)).toThrow('закрыт');
      expect(() => load(`\0virtual:academy-text/${id}`)).toThrow('закрыт');
    }
    expect(LESSON_IDS).toHaveLength(26);
  });
});
