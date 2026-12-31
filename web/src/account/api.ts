import type { LessonResult, Progress } from '../content/progress';
import type { LessonContent, QuizVerdict, SceneContent } from '../content/types';
import type { PlacementAnswer } from '../course/deviceState';
import type { Account } from '../sim/account';

export type ProviderId = 'google' | 'telegram';

export interface Identity {
  provider: ProviderId;
  /** Почта Google или имя в Telegram; бывает пустым. */
  label: string;
}

export interface User {
  id: string;
  name: string;
  identities: Identity[];
  /** Привязываемый вход уже ведёт в другую учётную запись: ждём решения ученика. */
  mergeOffer: Identity | null;
}

export interface CourseState {
  results: Progress;
  /** Уроки и тесты, которые сервер сейчас отдаст. */
  open: string[];
  /** Уровень, который записал сервер по ответам на подбор урока. */
  qualification?: { startLesson: string } | null;
}

export interface DemoState {
  /** 0: счёта на сервере ещё нет. */
  version: number;
  account: Account | null;
}

export type Me = { providers: ProviderId[]; mentor?: boolean } & (
  | { user: null; courses: null; demo: null }
  | { user: User; courses: Record<string, CourseState>; demo: DemoState; teacherVoice?: boolean }
);

/** Всё, что гость накопил до входа. Зачёты и уровень сервер считает по ответам сам. */
export interface BrowserData {
  results: Progress;
  demo: Account | null;
  placement?: Record<string, PlacementAnswer>;
}

export const COURSE = 'finance';
const TIMEOUT_MS = 12_000;

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    super(`Сервер ответил ${status}`);
    this.status = status;
    this.body = body;
  }
}

/** Сеанс закончился: ученик вошёл давно, вышел в другой вкладке или на всех устройствах. */
export const isSignedOut = (error: unknown): boolean => error instanceof ApiError && error.status === 401;

let reportSignedOut = (): void => {};
export const onSignedOut = (react: () => void): void => {
  reportSignedOut = react;
};

async function call<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? null : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    // Сделка сохраняется, даже если вкладку закрыли сразу после заявки.
    keepalive: method === 'PUT',
  });
  // У ответа 204 тела нет, хотя тип бывает указан.
  const isJson = response.status !== 204 && response.headers.get('Content-Type')?.startsWith('application/json');
  const answer: unknown = isJson ? await response.json() : null;
  if (response.status === 401) reportSignedOut();
  if (!response.ok) throw new ApiError(response.status, answer);
  return answer as T;
}

const material = (item: string): string => `courses/${COURSE}/materials/${item}`;

export const api = {
  /** null: на этом сайте сервера нет, он работает без входа. */
  async me(): Promise<Me | null> {
    try {
      return await call<Me | null>('GET', 'me');
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
  startLogin: (provider: ProviderId, returnTo: string, link: boolean) =>
    call<{ url: string }>('POST', `auth/${provider}/start`, { returnTo, link }),
  logout: () => call<null>('POST', 'logout'),
  logoutEverywhere: () => call<null>('POST', 'logout-everywhere'),
  deleteAccount: () => call<null>('DELETE', 'account'),
  merge: () => call<null>('POST', 'account/merge'),
  cancelMerge: () => call<null>('DELETE', 'account/merge'),
  importBrowserData: (data: BrowserData) => call<{ demoTaken: boolean }>('POST', `courses/${COURSE}/import`, data),
  saveDemo: (version: number, account: Account) => call<DemoState>('PUT', 'demo', { version, account }),
  mentor: (item: string, step: number, intent: 'example' | 'idea') =>
    call<{ passage: string | null }>('POST', `${material(item)}/mentor`, { step, intent }),
  scene: (item: string) => call<SceneContent>('GET', `${material(item)}/scene`),
  material: (item: string) => call<LessonContent>('GET', material(item)),
  check: (item: string, question: number, option: number) =>
    call<QuizVerdict>('POST', `${material(item)}/check`, { question, option }),
  submit: (item: string, answers: number[]) =>
    call<LessonResult & { course: CourseState }>('POST', `${material(item)}/answers`, { answers }),
};
