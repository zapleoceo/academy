import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { LessonResult } from '../content/progress';
import { browserStore, onOtherTab } from '../lib/storage';
import { api, COURSE, onSignedOut, type CourseState, type DemoState, type ProviderId, type User } from './api';
import { claimGuestData, memberStore } from './memberData';
import { transferBrowserData } from './transfer';

export type AccountState =
  /** Ещё не знаем, вошёл ли ученик. */
  | { status: 'loading' }
  /** Входа на сайте нет: сервер не подключён или ключи не заданы. */
  | { status: 'absent' }
  /** Вход на сайте есть, но сервер сейчас не отвечает. */
  | { status: 'failed' }
  | { status: 'guest'; providers: ProviderId[];
      /** Только что был в учётной записи и сам в этой вкладке не выходил. */
      isExpired?: boolean }
  | { status: 'member'; providers: ProviderId[]; user: User; course: CourseState; demo: DemoState;
      /** Накопленное до входа ещё не попало на сервер: ученик может повторить перенос. */
      isTransferPending?: boolean };

const HAS_LOGIN_KEY = 'has-login';
/** Кто вошёл. По этой записи другие вкладки узнают о входе и выходе. */
const SESSION_KEY = 'session';

/** На сайте уже видели вход: пока сервер отвечает, гостевые страницы не показываем. */
export const mayBeMember = (): boolean => browserStore.read(HAS_LOGIN_KEY) === true;
const NO_COURSE: CourseState = { results: {}, open: [] };

async function loadState(): Promise<AccountState> {
  let me = await api.me();
  let isTransferPending = false;
  if (me?.user) {
    const own = memberStore(browserStore, me.user.id);
    claimGuestData(browserStore, own);
    try {
      if (await transferBrowserData(own, api.importBrowserData, me.demo.version > 0)) me = await api.me();
    } catch (error) {
      // Данные остались за учеником в этом браузере: перенос повторит он сам или следующее открытие сайта.
      isTransferPending = true;
      console.error('Прогресс из браузера пока не перенесён', error);
    }
  }
  browserStore.write(SESSION_KEY, me?.user?.id ?? null);
  browserStore.write(HAS_LOGIN_KEY, me !== null && me.providers.length > 0);
  if (me?.user) {
    const { providers, user, courses, demo } = me;
    return { status: 'member', providers, user, course: courses[COURSE] ?? NO_COURSE, demo, isTransferPending };
  }
  return me && me.providers.length > 0 ? { status: 'guest', providers: me.providers } : { status: 'absent' };
}

export interface AccountActions {
  /** isLeaving: ученик сам вышел, напоминать о входе не нужно. */
  refresh: (isLeaving?: boolean) => Promise<void>;
  /** Ответы проверяет и засчитывает сервер. */
  submit: (item: string, result: LessonResult) => Promise<void>;
}

const wasMember = (state: AccountState): boolean =>
  state.status === 'member' || (state.status === 'guest' && state.isExpired === true);

export function useAccountState(): [AccountState, AccountActions] {
  const [state, setState] = useState<AccountState>({ status: 'loading' });

  const refresh = useCallback(async (isLeaving = false) => {
    try {
      const next = await loadState();
      setState((current) => (next.status === 'guest' && !isLeaving && wasMember(current) ? { ...next, isExpired: true } : next));
    } catch (error) {
      console.error('Сервер академии не ответил', error);
      setState({ status: browserStore.read(HAS_LOGIN_KEY) === true ? 'failed' : 'absent' });
    }
  }, []);

  useEffect(() => {
    onSignedOut(() => void refresh());
    void refresh();
    return onOtherTab(SESSION_KEY, () => void refresh());
  }, [refresh]);

  const submit = useCallback(async (item: string, { answers = [] }: LessonResult) => {
    const { course } = await api.submit(item, answers);
    setState((current) => (current.status === 'member' ? { ...current, course } : current));
  }, []);

  return [state, useMemo(() => ({ refresh, submit }), [refresh, submit])];
}

export const AccountContext = createContext<AccountState>({ status: 'absent' });

export const useAccount = (): AccountState => useContext(AccountContext);
