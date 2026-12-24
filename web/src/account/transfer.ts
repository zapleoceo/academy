import { loadProgress, saveProgress } from '../content/progress';
import { forgetPlacement, loadDevice, placementAnswers } from '../course/deviceState';
import type { Store } from '../lib/storage';
import { loadAccount, newAccount, saveAccount } from '../sim/account';
import type { api } from './api';

/**
 * Отправляет на сервер то, что ученик накопил до входа. Из браузера данные убираются только после ответа сервера,
 * поэтому обрыв связи ничего не теряет. store: личная полка ученика, см. memberData.
 */
export async function transferBrowserData(
  store: Store, send: typeof api.importBrowserData, hasServerDemo: boolean,
): Promise<boolean> {
  const results = loadProgress(store);
  const account = loadAccount(store);
  // Два счёта не складываются: на сервере остаётся прежний, о втором ученик узнает перед выходом.
  const demo = account.playedSeeds.length > 0 && !hasServerDemo ? account : null;
  const placement = placementAnswers(loadDevice(store));
  if (Object.keys(results).length === 0 && !demo && !placement) return false;
  const { demoTaken } = await send({ results, demo, ...(placement && { placement }) });
  saveProgress(store, {});
  if (placement) forgetPlacement(store);
  if (demo && demoTaken) saveAccount(store, newAccount());
  return true;
}
