type Backend = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface Store {
  /** false: данные живут только до закрытия вкладки. */
  readonly persistent: boolean;
  read(key: string): unknown;
  write(key: string, value: unknown): void;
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
  };
}

export const browserStore = createStore(() => window.localStorage);
