import type { Store } from '../lib/storage';
import { DEAL_AMOUNT } from './deal';

export interface Account {
  balance: number;
  deals: number;
  profitable: number;
  playedSeeds: number[];
}

export const START_BALANCE = 10_000;
const KEY = 'demo-account';
const MAX_REMEMBERED_SEEDS = 1000;

export const newAccount = (): Account => ({ balance: START_BALANCE, deals: 0, profitable: 0, playedSeeds: [] });

export const canTrade = (account: Account): boolean => account.balance >= DEAL_AMOUNT;

export const isPlayed = (account: Account, seed: number): boolean => account.playedSeeds.includes(seed);

/** Знакомый сценарий счёт не меняет: иначе, подсмотрев будущее, можно «заработать» на повторах. */
export function applyDeal(account: Account, seed: number, net: number): Account {
  if (isPlayed(account, seed)) return account;
  return {
    balance: Math.max(0, Math.round((account.balance + net) * 100) / 100),
    deals: account.deals + 1,
    profitable: account.profitable + (net > 0 ? 1 : 0),
    playedSeeds: [...account.playedSeeds, seed].slice(-MAX_REMEMBERED_SEEDS),
  };
}

function isAccount(value: unknown): value is Account {
  const account = value as Account | null;
  return typeof account === 'object' && account !== null
    && Number.isFinite(account.balance) && account.balance >= 0
    && Number.isInteger(account.deals) && Number.isInteger(account.profitable)
    && account.profitable >= 0 && account.profitable <= account.deals
    && Array.isArray(account.playedSeeds) && account.playedSeeds.every(Number.isInteger);
}

export function loadAccount(store: Store): Account {
  const saved = store.read(KEY);
  return isAccount(saved) ? saved : newAccount();
}

export function saveAccount(store: Store, account: Account): void {
  store.write(KEY, account);
}
