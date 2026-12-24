import { useSyncExternalStore } from 'react';

export type Route =
  | { page: 'home' }
  | { page: 'lessons' }
  | { page: 'lesson'; id: string }
  | { page: 'lessonText'; id: string }
  | { page: 'start' }
  | { page: 'moduleTest'; module: string }
  | { page: 'demo'; seed: string | null }
  | { page: 'calculators' }
  | { page: 'calculator'; id: string }
  | { page: 'login'; notice: string | null }
  | { page: 'account'; notice: string | null }
  | { page: 'missing' };

export const href = {
  home: '#/',
  lessons: '#/lessons',
  lesson: (id: string) => `#/lessons/${id}`,
  lessonText: (id: string) => `#/lessons/${id}/text`,
  start: '#/start',
  moduleTest: (module: string) => `#/tests/${module}`,
  demo: '#/demo',
  scenario: (seed: number) => `#/demo/${seed}`,
  login: '#/login',
  account: '#/account',
  calculators: '#/calculators',
  calculator: (id: string) => `#/calculators/${id}`,
};

export function parseRoute(hash: string): Route {
  const [page = '', param, ...rest] = hash.replace(/^#?\/?/, '').split('/');
  if (page === 'lessons' && param && rest.length === 1 && rest[0] === 'text') return { page: 'lessonText', id: param };
  if (rest.length > 0) return { page: 'missing' };
  if (page === '') return { page: 'home' };
  if (page === 'lessons') return param ? { page: 'lesson', id: param } : { page: 'lessons' };
  if (page === 'tests') return param ? { page: 'moduleTest', module: param } : { page: 'missing' };
  if (page === 'start') return param ? { page: 'missing' } : { page: 'start' };
  if (page === 'demo') return { page: 'demo', seed: param || null };
  if (page === 'calculators') return param ? { page: 'calculator', id: param } : { page: 'calculators' };
  if (page === 'login' || page === 'account') return { page, notice: param || null };
  return { page: 'missing' };
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export const useHash = (): string => useSyncExternalStore(subscribe, () => window.location.hash);
