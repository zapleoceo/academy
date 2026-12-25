import type { Store } from '../lib/storage';
import { isSignedOut } from './api';
import { forgetPersonalData } from './memberData';

/**
 * Выход: личное стирается с устройства, даже если сеанс закончился раньше.
 * Возвращает true, если ученик уже был не в учётной записи. При сбое связи ничего не стирает и бросает ошибку.
 * Удалить учётную запись без сеанса нельзя, поэтому там конец сеанса тоже ошибка.
 */
export async function leaveAccount(action: () => Promise<unknown>, own: Store, isDeletion = false): Promise<boolean> {
  let wasSignedOut = false;
  try {
    await action();
  } catch (error) {
    if (isDeletion || !isSignedOut(error)) throw error;
    wasSignedOut = true;
  }
  forgetPersonalData(own);
  return wasSignedOut;
}
