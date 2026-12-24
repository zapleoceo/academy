type Backend = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface Store {
  /** false: данные живут только до закрытия вкладки. */
  readonly persistent: boolean;
  read(key: string): unknown;
  write(key: string, value: unknown): void;
  remove(key: string): void;
}

const PREFIX = 'shag-k-rynku:v1:';

function probe(getBackend: () => Backend): Backend | null {
  try {
    const backend = getBackend();
    backend.setItem(`${PREFIX}probe`, '1');
    backend.removeItem(`${PREFIX}probe`);
    return backend;
  } catch {
    // Приватный режим, запрет cookies или переполнение: работаем из памяти.
    return null;
  }
}

/** Хранилище, которое никогда не бросает: при отказе браузера значения остаются в памяти. */
export function createStore(getBackend: () => Backend): Store {
  let backend = probe(getBackend);
  const memory = new Map<string, string>();
  return {
    get persistent() {
      return backend !== null;
    },
    read(key) {
      try {
        const raw = memory.get(key) ?? backend?.getItem(PREFIX + key) ?? null;
        return raw === null ? null : JSON.parse(raw);
      } catch {
        // Повреждённая запись равна отсутствующей: ученик начинает с чистого счёта.
        return null;
      }
    },
    write(key, value) {
      const raw = JSON.stringify(value);
      try {
        if (!backend) throw new Error('Хранилище недоступно');
        backend.setItem(PREFIX + key, raw);
      } catch {
        backend = null;
        memory.set(key, raw);
      }
    },
    remove(key) {
      memory.delete(key);
      try {
        backend?.removeItem(PREFIX + key);
      } catch {
        backend = null;
      }
    },
  };
}

/** Отдельная полка в том же хранилище: другие её не видят. */
export const shelf = (store: Store, name: string): Store => ({
  get persistent() {
    return store.persistent;
  },
  read: (key) => store.read(`${name}:${key}`),
  write: (key, value) => store.write(`${name}:${key}`, value),
  remove: (key) => store.remove(`${name}:${key}`),
});

export const browserStore = createStore(() => window.localStorage);

/** Запись изменили в другой вкладке. */
export function onOtherTab(key: string, react: () => void): () => void {
  const listen = (event: StorageEvent): void => {
    if (event.key === PREFIX + key) react();
  };
  window.addEventListener('storage', listen);
  return () => window.removeEventListener('storage', listen);
}
