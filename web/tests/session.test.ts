import { describe, expect, it } from 'vitest';
import { newAccount } from '../src/sim/account';
import { marketOrder, runOrder, type Order } from '../src/sim/order';
import { generateScenario } from '../src/sim/scenario';
import { openSession, revealAccount, settleOrder, type DemoSession } from '../src/sim/session';

const place = (session: DemoSession, seed: number, order: Order): DemoSession =>
  settleOrder(session, seed, runOrder(generateScenario(seed), order));

describe('счёт во время показа', () => {
  it('до последней свечи на экране прежний, хотя сделка уже учтена', () => {
    const start = openSession(newAccount());
    const playing = place(start, 3, marketOrder('buy'));
    expect(playing.shown).toBe(start.shown);
    expect(playing.account).toMatchObject({ balance: 9980.17, deals: 1, playedSeeds: [3] });
    expect(revealAccount(playing).shown).toBe(playing.account);
  });

  it('уход на середине показа не теряет сделку: следующая считается от неё', () => {
    const left = place(openSession(newAccount()), 3, marketOrder('buy'));
    // Даже если экран не успел обновиться, счёт берётся настоящий.
    for (const session of [left, revealAccount(left)]) {
      const { account } = place(session, 2, marketOrder('buy'));
      expect(account).toMatchObject({ balance: 10_035.09, deals: 2, profitable: 1, playedSeeds: [3, 2] });
    }
  });

  it('вернулся в тот же сценарий: повтор счёт не меняет', () => {
    const left = place(openSession(newAccount()), 3, marketOrder('buy'));
    expect(place(left, 3, marketOrder('sell')).account).toBe(left.account);
  });

  it('неисполненная заявка тоже остаётся сыгранной', () => {
    const left = place(openSession(newAccount()), 2, { ...marketOrder('buy'), limit: 300 });
    expect(place(left, 2, marketOrder('buy')).account).toEqual({ ...newAccount(), playedSeeds: [2] });
  });
});
