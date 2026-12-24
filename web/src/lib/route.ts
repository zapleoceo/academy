import { useSyncExternalStore } from 'react';

export type Route =
  | { page: 'home' }
  | { page: 'lessons' }
  | { page: 'lesson'; id: string }
  | { page: 'moduleTest'; module: string }
  | { page: 'demo'; seed: string | null }
  | { page: 'calculators' }
  | { page: 'calculator'; id: string }
  | { page: 'missing' };

export const href = {
  home: '#/',
  lessons: '#/lessons',
  lesson: (id: string) => `#/lessons/${id}`,
  moduleTest: (module: string) => `#/tests/${module}`,
  demo: '#/demo',
  scenario: (seed: number) => `#/demo/${seed}`,
  calculators: '#/calculators',
  calculator: (id: string) => `#/calculators/${id}`,
};

export function parseRoute(hash: string): Route {
  const [page = '', param, ...rest] = hash.replace(/^#?\/?/, '').split('/');
  if (rest.length > 0) return { page: 'missing' };
  if (page === '') return { page: 'home' };
  if (page === 'lessons') return param ? { page: 'lesson', id: param } : { page: 'lessons' };
  if (page === 'tests') return param ? { page: 'moduleTest', module: param } : { page: 'missing' };
  if (page === 'demo') return { page: 'demo', seed: param || null };
  if (page === 'calculators') return param ? { page: 'calculator', id: param } : { page: 'calculators' };
  return { page: 'missing' };
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export const useHash = (): string => useSyncExternalStore(subscribe, () => window.location.hash);
