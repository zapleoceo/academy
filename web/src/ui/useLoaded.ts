import { useEffect, useState } from 'react';

export type Loading<T> = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; content: T };

/** Подгружает отдельный кусок сборки. load должен быть одной и той же функцией между рендерами. */
export function useLoaded<T>(load: (() => Promise<T>) | null): Loading<T> {
  const [loading, setLoading] = useState<Loading<T>>({ state: 'loading' });
  useEffect(() => {
    let isCurrent = true;
    load?.().then(
      (content) => isCurrent && setLoading({ state: 'ready', content }),
      (error: unknown) => {
        console.error('Не удалось загрузить материал', error);
        if (isCurrent) setLoading({ state: 'failed' });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [load]);
  return loading;
}
