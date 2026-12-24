import { loadProgress, saveProgress } from '../content/progress';
import type { Store } from '../lib/storage';
import { loadAccount, newAccount, saveAccount } from '../sim/account';
import type { api } from './api';

/**
 * Переносит прогресс гостя в учётную запись. Из браузера данные убираются только после ответа сервера,
 * поэтому обрыв связи ничего не теряет, а следующий ученик за этим компьютером чужого не получит.
 */
export async function transferBrowserData(
  store: Store, send: typeof api.importBrowserData, hasServerDemo: boolean,
): Promise<boolean> {
  const results = loadProgress(store);
  const account = loadAccount(store);
  // Второй счёт складывать не с чем: он остаётся в браузере и виден после выхода.
  const demo = account.playedSeeds.length > 0 && !hasServerDemo ? account : null;
  if (Object.keys(results).length === 0 && !demo) return false;
  const { demoTaken } = await send(results, demo);
  saveProgress(store, {});
  if (demo && demoTaken) saveAccount(store, newAccount());
  return true;
}
