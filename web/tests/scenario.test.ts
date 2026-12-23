import { describe, expect, it } from 'vitest';
import { layoutChart } from '../src/sim/chartLayout';
import { settleDeal, type DealResult } from '../src/sim/deal';
import { explainDeal } from '../src/sim/explain';
import { FUTURE_LENGTH, generateScenario, HISTORY_LENGTH, MAX_SEED, parseSeed, randomSeed, type Scenario } from '../src/sim/scenario';

const SEEDS = Array.from({ length: 20_000 }, (_, index) => index + 1);
const scenarios = SEEDS.map(generateScenario);
const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
const share = (values: boolean[]): number => mean(values.map(Number));

/** Допуск в 4 стандартные ошибки среднего: случайный сбой почти невозможен, перекос заметен. */
const tolerance = (values: number[]): number => {
  const center = mean(values);
  return 4 * Math.sqrt(mean(values.map((value) => (value - center) ** 2)) / values.length);
};

const play = (seed: number, side: 'buy' | 'sell'): { scenario: Scenario; deal: DealResult } => {
  const scenario = generateScenario(seed);
  return { scenario, deal: settleDeal(scenario, side) };
};

describe('сценарий создан до выбора', () => {
  it('один seed даёт одинаковые свечи при покупке и продаже', () => {
    for (const seed of [1, 42, 777, 123_456, MAX_SEED]) {
      const buy = play(seed, 'buy');
      const sell = play(seed, 'sell');
      expect(buy.scenario).toEqual(sell.scenario);
      expect(buy.deal.endPrice).toBe(sell.deal.endPrice);
    }
  });

  it('расчёт сделки не меняет свечи', () => {
    const scenario = generateScenario(42);
    const before = structuredClone(scenario);
    settleDeal(scenario, 'buy');
    settleDeal(scenario, 'sell');
    expect(scenario).toEqual(before);
  });

  it('алгоритм не изменился: контрольные значения для seed 42', () => {
    const { market, history, future } = generateScenario(42);
    expect([market.name, history.at(-1)?.close, future.at(-1)?.close]).toMatchInlineSnapshot(`
      [
        "НОВА/ТЕЛ",
        387.4,
        392.35,
      ]
    `);
  });

  it('разные seed дают разные свечи', () => {
    expect(generateScenario(1).future).not.toEqual(generateScenario(2).future);
  });

  it('свечи корректны и продолжают друг друга', () => {
    for (const { history, future } of scenarios.slice(0, 500)) {
      expect([history.length, future.length]).toEqual([HISTORY_LENGTH, FUTURE_LENGTH]);
      [...history, ...future].forEach((candle, index, all) => {
        expect(candle.low).toBeGreaterThan(0);
        expect(candle.low).toBeLessThanOrEqual(Math.min(candle.open, candle.close));
        expect(candle.high).toBeGreaterThanOrEqual(Math.max(candle.open, candle.close));
        if (index > 0) expect(candle.open).toBe(all[index - 1]?.close);
      });
    }
  });
});

describe('распределение результатов без перекоса', () => {
  const buys = scenarios.map((scenario) => settleDeal(scenario, 'buy'));
  const sells = scenarios.map((scenario) => settleDeal(scenario, 'sell'));

  it('до издержек средний результат неотличим от нуля', () => {
    for (const deals of [buys, sells]) {
      const results = deals.map((deal) => deal.priceResult);
      expect(Math.abs(mean(results))).toBeLessThan(tolerance(results));
    }
  });

  it('в среднем ученик теряет ровно издержки', () => {
    for (const deals of [buys, sells]) {
      const nets = deals.map((deal) => deal.net);
      const costs = mean(deals.map((deal) => deal.spreadCost + deal.feeCost));
      expect(costs).toBeGreaterThan(0);
      expect(Math.abs(mean(nets) + costs)).toBeLessThan(tolerance(nets));
    }
  });

  it('прибыль и убыток встречаются часто, но прибыль чуть реже половины', () => {
    for (const deals of [buys, sells]) {
      const wins = share(deals.map((deal) => deal.net > 0));
      expect(wins).toBeGreaterThan(0.4);
      expect(wins).toBeLessThan(0.5);
    }
  });

  it('прошлое не подсказывает будущее: следование за ростом преимущества не даёт', () => {
    const results = scenarios.map((scenario, index) => {
      const first = scenario.history[0]?.open ?? 0;
      const last = scenario.history.at(-1)?.close ?? 0;
      return (last > first ? buys : sells)[index]?.priceResult ?? 0;
    });
    expect(Math.abs(mean(results))).toBeLessThan(tolerance(results));
  });
});

describe('seed', () => {
  it('случайный номер всегда допустим', () => {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const seed = randomSeed();
      expect(parseSeed(String(seed))).toBe(seed);
    }
  });

  it.each(['', '0', '-5', '1,5', 'abc', '1000000'])('отклоняет «%s»', (raw) => {
    expect(parseSeed(raw)).toBeNull();
  });
});

describe('показ', () => {
  it('масштаб до решения не зависит от скрытых свечей', () => {
    const { history } = generateScenario(42);
    const { shapes, ticks } = layoutChart(history, HISTORY_LENGTH + FUTURE_LENGTH, HISTORY_LENGTH, { width: 300, height: 200 });
    expect(shapes).toHaveLength(HISTORY_LENGTH);
    expect(ticks[0]?.price).toBe(Math.max(...history.map((candle) => candle.high)));
    expect(ticks.at(-1)?.price).toBeCloseTo(Math.min(...history.map((candle) => candle.low)), 10);
  });

  it('объяснение не хвалит за убыток и не противоречит знаку итога', () => {
    for (const scenario of scenarios.slice(0, 2000)) {
      for (const side of ['buy', 'sell'] as const) {
        const deal = settleDeal(scenario, side);
        const { reason } = explainDeal(scenario, deal);
        expect(reason.includes('не съели')).toBe(deal.net > 0);
      }
    }
  });
});
