import { applyDeal, applyMiss, type Account } from './account';
import type { OrderResult } from './order';

/**
 * Счёт меняется в момент заявки, а на экране обновляется после последней свечи.
 * Следующая заявка всегда считается от account, поэтому уход на середине показа ничего не теряет.
 */
export interface DemoSession {
  account: Account;
  shown: Account;
}

export const openSession = (account: Account): DemoSession => ({ account, shown: account });

export function settleOrder(session: DemoSession, seed: number, { trade }: OrderResult): DemoSession {
  const { account, shown } = session;
  return { account: trade ? applyDeal(account, seed, trade.deal.net) : applyMiss(account, seed), shown };
}

export const revealAccount = (session: DemoSession): DemoSession =>
  session.shown === session.account ? session : openSession(session.account);
