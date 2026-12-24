import { describe, expect, it } from 'vitest';
import { settleDeal, type Side } from '../src/sim/deal';
import { checkDraft, type OrderDraft } from '../src/sim/draft';
import { explainOrder } from '../src/sim/explain';
import { exposureOf, marketOrder, plannedLoss, runOrder, type Order } from '../src/sim/order';
import { generateScenario, TICKS_PER_CANDLE, type Scenario } from '../src/sim/scenario';

const flat = (price: number) => ({ open: price, high: price, low: price, close: price });

/** Сценарий с заданным путём цены: одна запись — одна сделка на рынке. */
const path = (start: number, futureTicks: number[], spread = 0, fee = 0): Scenario => ({
  seed: 1,
  market: { name: 'А/Б', kind: '', digits: 2, priceRange: [1, 2], volatility: 0.01, spread, fee },
  history: [flat(start)],
  future: [flat(futureTicks.at(-1) ?? start)],
  futureTicks,
});

const order = (side: Side, limit: number | null, stop: number | null, amount = 1000): Order => ({ side, amount, limit, stop });
const played = (scenario: Scenario, placed: Order) => {
  const { trade } = runOrder(scenario, placed);
  if (!trade) throw new Error('Сделки не было');
  return trade;
};

describe('лимитная заявка', () => {
  it('исполняется по своей цене при касании', () => {
    expect(played(path(100, [99, 98, 105]), order('buy', 98, null)).entry).toEqual({ price: 98, candle: 0 });
    expect(played(path(100, [101, 102, 95]), order('sell', 102, null)).entry).toEqual({ price: 102, candle: 0 });
  });

  it('при скачке через уровень исполняется лучше', () => {
    expect(played(path(100, [99, 96, 105]), order('buy', 98, null)).entry.price).toBe(96);
    expect(played(path(100, [101, 104, 95]), order('sell', 102, null)).entry.price).toBe(104);
  });

  it('остаётся неисполненной, если цена не дошла', () => {
    expect(runOrder(path(100, [99, 98.01, 105]), order('buy', 98, null)).trade).toBeNull();
    expect(runOrder(path(100, [101, 101.99, 95]), order('sell', 102, null)).trade).toBeNull();
  });

  it('объясняет промах по всему пути, включая цену до заявки', () => {
    const scenario = path(100, [101, 105]);
    const { headline, notes } = explainOrder(scenario, runOrder(scenario, order('buy', 98, null)));
    expect(headline).toBe('Заявка не исполнилась');
    expect(notes[0]).toBe('Цена не дошла до 98,00: ниже 100,00 она не была.');
  });

  it('на входе не платит спред, а комиссия считается за обе стороны', () => {
    const { deal } = played(path(110, [100, 100], 0.02, 0.01), order('buy', 100, null));
    // Количество 1000/100, выход 99: спред 10 × 1, комиссии 10 + 9,90.
    expect(deal).toMatchObject({ priceResult: 0, spreadCost: 10, feeCost: 19.9, net: -29.9 });
  });
});

describe('стоп', () => {
  it('закрывает сделку при касании и спасает от дальнейшего движения', () => {
    const buy = played(path(100, [95, 90, 50]), order('buy', null, 90));
    expect(buy).toMatchObject({ isStopped: true, exit: { price: 90 }, deal: { net: -100 } });
    const sell = played(path(100, [105, 110, 150]), order('sell', null, 110));
    expect(sell).toMatchObject({ isStopped: true, exit: { price: 110 }, deal: { net: -100 } });
  });

  it('не срабатывает, если цена не дошла', () => {
    expect(played(path(100, [90.01, 104]), order('buy', null, 90))).toMatchObject({ isStopped: false, exit: { price: 104 } });
    expect(played(path(100, [109.99, 96]), order('sell', null, 110))).toMatchObject({ isStopped: false, exit: { price: 96 } });
  });

  it('разрыв исполняет стоп хуже, как в примере урока 6.5', () => {
    const placed = order('buy', null, 58_800, 120_000);
    expect(played(path(60_000, [58_800, 61_000]), placed).deal.net).toBe(-2400);
    const scenario = path(60_000, [59_500, 58_000, 61_000]);
    const result = runOrder(scenario, placed);
    expect(result.trade).toMatchObject({ exit: { price: 58_000 }, deal: { net: -4000 } });
    const text = explainOrder(scenario, result).notes.join(' ');
    expect(text).toContain('Это разрыв');
    expect(text.replace(/\s/g, ' ')).toContain('по плану 2 400,00, вышло 4 000,00');
  });

  it('скачок через лимит и стоп не называет худшим: потеряны только издержки', () => {
    const scenario = generateScenario(1);
    const placed = order('sell', 39.96, 40.01, 10_000);
    const result = runOrder(scenario, placed);
    expect(result.trade).toMatchObject({ entry: { price: 40.06 }, exit: { price: 40.06 }, deal: { net: -25 } });
    expect(explainOrder(scenario, result).notes).toEqual([
      'Цена одним скачком прошла и лимит 39,96, и стоп 40,01. Сделка открылась и сразу закрылась по 40,06, потеряны только издержки 25,00.',
    ]);
  });

  it('объясняет убыток меньше плана выгодным входом', () => {
    const scenario = path(100, [96, 94.9]);
    const text = explainOrder(scenario, runOrder(scenario, order('buy', 98, 95))).notes.join(' ');
    expect(text).toContain('исполнился хуже своей цены, по 94,90');
    expect(text).toContain('Меньше плана, потому что вход оказался выгоднее лимита');
  });

  it('до исполнения лимита не работает', () => {
    const trade = played(path(100, [104, 111, 105, 98, 103]), order('buy', 98, 95));
    expect(trade).toMatchObject({ entry: { price: 98 }, isStopped: false, exit: { price: 103 } });
  });

  it('разрыв сразу через лимит и стоп открывает и тут же закрывает сделку', () => {
    const trade = played(path(100, [90, 120]), order('buy', 98, 95));
    expect(trade).toMatchObject({ entry: { price: 90 }, exit: { price: 90 }, isStopped: true, deal: { net: 0 } });
  });
});

describe('заявки на учебных сценариях', () => {
  const scenarios = Array.from({ length: 5000 }, (_, index) => generateScenario(index + 1));

  it('цены внутри свечей совпадают с тем, что видно на графике', () => {
    for (const { future, futureTicks } of scenarios.slice(0, 500)) {
      future.forEach((candle, index) => {
        const ticks = futureTicks.slice(index * TICKS_PER_CANDLE, (index + 1) * TICKS_PER_CANDLE);
        expect(ticks).toHaveLength(TICKS_PER_CANDLE);
        expect(ticks.at(-1)).toBe(candle.close);
        expect(Math.min(candle.open, ...ticks)).toBe(candle.low);
        expect(Math.max(candle.open, ...ticks)).toBe(candle.high);
      });
    }
  });

  it('простая сделка считается как раньше', () => {
    for (const scenario of scenarios.slice(0, 500)) {
      for (const side of ['buy', 'sell'] as const) {
        expect(played(scenario, marketOrder(side)).deal).toEqual(settleDeal(scenario, side));
      }
    }
  });

  it.each(['buy', 'sell'] as const)('%s: лимит не хуже своей цены, стоп не лучше, сценарий не меняется', (side) => {
    const direction = side === 'buy' ? 1 : -1;
    const results: number[] = [];
    let missed = 0;
    let slipped = 0;
    for (const scenario of scenarios) {
      const { digits, volatility } = scenario.market;
      const start = scenario.history.at(-1)?.close ?? 0;
      const level = (steps: number): number => Number((start * (1 - direction * steps * volatility)).toFixed(digits));
      const [limit, stop] = [level(1), level(3)];
      const before = scenario.futureTicks.join();
      const { trade } = runOrder(scenario, order(side, limit, stop));
      expect(scenario.futureTicks.join()).toBe(before);
      const reached = scenario.future.some(({ low, high }) => (side === 'buy' ? low <= limit : high >= limit));
      expect(trade !== null).toBe(reached);
      if (!trade) {
        missed += 1;
        continue;
      }
      expect(direction * (trade.entry.price - limit)).toBeLessThanOrEqual(0);
      if (trade.isStopped) {
        expect(direction * (trade.exit.price - stop)).toBeLessThanOrEqual(0);
        if (trade.exit.price !== stop) slipped += 1;
      }
      results.push(trade.deal.priceResult);
    }
    expect(missed).toBeGreaterThan(0);
    expect(slipped).toBeGreaterThan(0);
    // Ни лимит, ни стоп не дают преимущества: до издержек среднее неотличимо от нуля.
    const mean = results.reduce((sum, value) => sum + value, 0) / results.length;
    const deviation = Math.sqrt(results.reduce((sum, value) => sum + (value - mean) ** 2, 0) / results.length);
    expect(Math.abs(mean)).toBeLessThan((4 * deviation) / Math.sqrt(results.length));
  });
});

describe('проверка формы', () => {
  const scenario = path(100, [100]);
  const draft = (change: Partial<OrderDraft>): OrderDraft => ({ side: 'buy', amount: '1000', limit: null, stop: '', ...change });
  const check = (change: Partial<OrderDraft>) => checkDraft(scenario, draft(change), 10_000);

  it('принимает объём до размера счёта и отклоняет больший', () => {
    expect(check({ amount: '10 000' }).order?.amount).toBe(10_000);
    const over = check({ amount: '10000,01' });
    expect(over.order).toBeNull();
    expect(over.errors.amount).toContain('плеча в демо нет');
  });

  it.each(['', '0', '-500', '99', 'много'])('отклоняет объём «%s»', (amount) => {
    expect(check({ amount }).order).toBeNull();
  });

  it('лимит и стоп стоят с нужной стороны', () => {
    expect(check({ limit: '98', stop: '95' }).order).toEqual({ side: 'buy', amount: 1000, limit: 98, stop: 95 });
    expect(check({ side: 'sell', limit: '102', stop: '105' }).order).toMatchObject({ limit: 102, stop: 105 });
    expect(check({ limit: '100' }).errors.limit).toContain('ниже текущей');
    expect(check({ side: 'sell', limit: '98' }).errors.limit).toContain('выше текущей');
    expect(check({ stop: '101' }).errors.stop).toContain('ниже цены входа');
    expect(check({ side: 'sell', stop: '99' }).errors.stop).toContain('выше цены входа');
    expect(check({ limit: '98', stop: '99' }).errors.stop).toBeDefined();
    expect(check({ limit: '' }).order).toBeNull();
  });

  it('у продажи лимит и стоп не дальше двойной цены', () => {
    expect(check({ side: 'sell', limit: '150', stop: '200' }).order).toMatchObject({ limit: 150, stop: 200 });
    for (const far of ['200,01', '9'.repeat(30)]) {
      expect(check({ side: 'sell', stop: far })).toMatchObject({ order: null, stop: null });
      expect(check({ side: 'sell', limit: far }).errors.limit).toContain('не выше 200,00');
    }
  });
});

describe('риск', () => {
  it('показывает долю счёта в сделке и под риском', () => {
    const scenario = path(100, [100]);
    expect(exposureOf(scenario, order('buy', null, 90, 2000), 10_000)).toEqual({ share: 0.2, loss: 200, lossShare: 0.02 });
    expect(exposureOf(scenario, order('buy', null, null, 2000), 10_000)).toEqual({ share: 0.2, loss: null, lossShare: null });
    expect(exposureOf(scenario, order('buy', null, 90), 500)).toMatchObject({ share: null, lossShare: null });
  });

  it('учитывает издержки', () => {
    // Вход 101, выход 90 × 0,99: движение 99,01, спред 18,81, комиссии 10 + 8,82.
    expect(plannedLoss(path(100, [100], 0.02, 0.01), order('buy', null, 90))).toBeCloseTo(136.64, 2);
  });
});
