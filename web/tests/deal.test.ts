import { describe, expect, it } from 'vitest';
import { applyDeal, applyMiss, availableAmount, canTrade, defaultAmount, loadAccount, newAccount, saveAccount, START_BALANCE } from '../src/sim/account';
import { settleDeal } from '../src/sim/deal';
import type { Scenario } from '../src/sim/scenario';
import { createStore } from '../src/lib/storage';

const flat = (price: number) => ({ open: price, high: price, low: price, close: price });
const scenario = (from: number, to: number, spread: number, fee: number): Scenario => ({
  seed: 1,
  market: { name: 'А/Б', kind: '', digits: 2, priceRange: [1, 2], volatility: 0.01, spread, fee },
  history: [flat(from)],
  future: [flat(to)],
  futureTicks: [to],
});

describe('settleDeal', () => {
  it('без издержек рост на 10% приносит покупателю 100, а продавцу убыток 100', () => {
    expect(settleDeal(scenario(100, 110, 0, 0), 'buy').net).toBe(100);
    expect(settleDeal(scenario(100, 110, 0, 0), 'sell').net).toBe(-100);
  });

  it('при неизменной цене теряются только спред и комиссия', () => {
    const deal = settleDeal(scenario(100, 100, 0.02, 0.01), 'buy');
    // Вход 101, выход 99, количество 1000/101: спред 19,80, комиссии 10 + 9,80.
    expect(deal).toMatchObject({ priceResult: 0, spreadCost: 19.8, feeCost: 19.8, net: -39.6 });
  });

  it('итог всегда равен сумме показанных строк', () => {
    for (const side of ['buy', 'sell'] as const) {
      const deal = settleDeal(scenario(123.45, 119.87, 0.001, 0.001), side);
      expect(deal.net).toBeCloseTo(deal.priceResult - deal.spreadCost - deal.feeCost, 8);
    }
  });
});

describe('демосчёт', () => {
  it('учитывает сделку и не меняется при повторе того же сценария', () => {
    const once = applyDeal(newAccount(), 7, -12.345);
    expect(once).toEqual({ balance: 9987.66, deals: 1, profitable: 0, playedSeeds: [7] });
    expect(applyDeal(once, 7, 500)).toBe(once);
    expect(applyDeal(once, 8, 500)).toMatchObject({ deals: 2, profitable: 1 });
  });

  it('не уходит в минус и блокирует сделку при нехватке денег', () => {
    const poor = applyDeal({ ...newAccount(), balance: 5 }, 1, -50);
    expect(poor.balance).toBe(0);
    expect(canTrade(availableAmount(poor, 2))).toBe(false);
  });
});

describe('доступный объём', () => {
  it('равен счёту, а простая сделка уменьшается, если на 1 000 не хватает', () => {
    const account = { ...newAccount(), balance: 640.5 };
    expect(availableAmount(account, 1)).toBe(640.5);
    expect(defaultAmount(640.5)).toBe(640);
    expect(defaultAmount(START_BALANCE)).toBe(1000);
  });

  it('неисполненная заявка не меняет деньги, но сценарий уже не новый', () => {
    const missed = applyMiss(newAccount(), 7);
    expect(missed).toEqual({ ...newAccount(), playedSeeds: [7] });
    expect(applyMiss(missed, 7)).toBe(missed);
    expect(applyDeal(missed, 7, 500)).toBe(missed);
  });
});

describe('хранилище', () => {
  const memoryBackend = (initial: Record<string, string> = {}) => {
    const data = new Map(Object.entries(initial));
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };
  };

  it('сохраняет счёт между запусками', () => {
    const backend = memoryBackend();
    const account = applyDeal(newAccount(), 3, 10);
    saveAccount(createStore(() => backend), account);
    expect(loadAccount(createStore(() => backend))).toEqual(account);
  });

  it('при запрете доступа работает из памяти', () => {
    const store = createStore(() => {
      throw new Error('SecurityError');
    });
    const account = applyDeal(newAccount(), 3, 10);
    saveAccount(store, account);
    expect(store.persistent).toBe(false);
    expect(loadAccount(store)).toEqual(account);
  });

  it('переполнение посреди работы не теряет последнюю запись', () => {
    const backend = memoryBackend();
    const store = createStore(() => backend);
    backend.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    saveAccount(store, applyDeal(newAccount(), 3, 10));
    expect(loadAccount(store).balance).toBe(START_BALANCE + 10);
  });

  it.each(['не json', '{"balance":-1}', 'null', '{"balance":"много","deals":1}'])('повреждённую запись %s заменяет новым счётом', (raw) => {
    const store = createStore(() => memoryBackend({ 'shag-k-rynku:v1:demo-account': raw }));
    expect(loadAccount(store)).toEqual(newAccount());
  });
});
