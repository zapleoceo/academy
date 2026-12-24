import type { Store } from '../lib/storage';
import { loadAccount, newAccount, saveAccount, type Account } from '../sim/account';
import { ApiError, type DemoState } from './api';

export type AccountChange = (account: Account) => Account;

/** Где лежит демосчёт: в браузере гостя или на сервере ученика. */
export interface DemoVault {
  readonly current: Account;
  /** Возвращает сохранённый счёт. При ошибке изменение не теряется: его повторит следующий save. */
  save(change?: AccountChange): Promise<Account>;
}

export function browserVault(store: Store): DemoVault {
  return {
    get current() {
      return loadAccount(store);
    },
    save(change) {
      if (change) saveAccount(store, change(loadAccount(store)));
      return Promise.resolve(loadAccount(store));
    },
  };
}

type Send = (version: number, account: Account) => Promise<DemoState>;

export function serverVault(initial: DemoState, send: Send): DemoVault {
  let saved = initial;
  let pending: AccountChange[] = [];
  let queue: Promise<unknown> = Promise.resolve();
  const withPending = (): Account => pending.reduce((account, change) => change(account), saved.account ?? newAccount());

  const flush = async (): Promise<Account> => {
    while (pending.length > 0) {
      const sending = pending.length;
      try {
        saved = await send(saved.version, withPending());
        pending = pending.slice(sending);
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409) throw error;
        // Счёт изменили на другом устройстве: берём его и применяем свои сделки поверх.
        saved = error.body as DemoState;
      }
    }
    return withPending();
  };

  return {
    get current() {
      return withPending();
    },
    save(change) {
      if (change) pending.push(change);
      const result = queue.then(flush);
      queue = result.catch(() => undefined);
      return result;
    },
  };
}
