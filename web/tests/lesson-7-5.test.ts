import { describe, expect, it } from 'vitest';
import { settleDeal } from '../src/sim/deal';
import { runOrder } from '../src/sim/order';
import { generateScenario } from '../src/sim/scenario';

// Урок 7.5 приводит эти числа ученику: смена генератора должна уронить тест, а не тихо устарить урок.
const EXAMPLES = [
  { seed: 2, entry: 330.83, stop: 319.8, target: 352.89, move: 58.01, spread: 1.03, fee: 2.06, net: 54.92, stopHit: false, exit: 350.03, stopNet: 54.92 },
  { seed: 3, entry: 66.99, stop: 65.5, target: 69.97, move: -16.86, spread: 0.99, fee: 1.98, net: -19.83, stopHit: true, exit: 65.32, stopNet: -27.88 },
];

describe('примеры урока 7.5', () => {
  it.each(EXAMPLES)('сценарий $seed', (example) => {
    const scenario = generateScenario(example.seed);
    const deal = settleDeal(scenario, 'buy');
    const lows = scenario.future.map((candle) => candle.low);
    const highs = scenario.future.map((candle) => candle.high);
    expect(scenario.history.at(-1)?.close).toBeCloseTo(example.entry, 2);
    expect([deal.priceResult, deal.spreadCost, deal.feeCost, deal.net]).toEqual([
      example.move,
      example.spread,
      example.fee,
      example.net,
    ]);
    expect(Math.min(...lows) <= example.stop).toBe(example.stopHit);
    const { trade } = runOrder(scenario, { side: 'buy', amount: 1000, limit: null, stop: example.stop });
    expect(trade).toMatchObject({ isStopped: example.stopHit, exit: { price: example.exit }, deal: { net: example.stopNet } });
    expect(Math.max(...highs) < example.target).toBe(true);
  });
});
