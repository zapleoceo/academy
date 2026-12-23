import type { Scenario } from './scenario';

export type Side = 'buy' | 'sell';

export interface DealResult {
  side: Side;
  amount: number;
  /** Средняя цена графика в момент решения и в конце сценария. */
  startPrice: number;
  endPrice: number;
  /** Изменение цены за сценарий, доля. */
  change: number;
  /** Доход или убыток только от движения цены, до издержек. */
  priceResult: number;
  spreadCost: number;
  feeCost: number;
  net: number;
}

export const DEAL_AMOUNT = 1000;

export const oppositeSide = (side: Side): Side => (side === 'buy' ? 'sell' : 'buy');

const toCents = (value: number): number => Math.round(value * 100) / 100;

const lastClose = (candles: Scenario['history']): number => {
  const last = candles.at(-1);
  if (!last) throw new Error('В сценарии нет свечей');
  return last.close;
};

/** Сделка без плеча: вход по последней цене прошлого, выход по последней цене будущего. */
export function settleDeal(scenario: Scenario, side: Side, amount = DEAL_AMOUNT): DealResult {
  const { spread, fee } = scenario.market;
  const startPrice = lastClose(scenario.history);
  const endPrice = lastClose(scenario.future);
  const direction = side === 'buy' ? 1 : -1;
  // Покупают дороже средней цены, продают дешевле: на входе и на выходе по половине спреда.
  const entry = startPrice * (1 + (direction * spread) / 2);
  const exit = endPrice * (1 - (direction * spread) / 2);
  const quantity = amount / entry;

  const priceResult = toCents(direction * quantity * (endPrice - startPrice));
  const spreadCost = toCents(quantity * (spread / 2) * (startPrice + endPrice));
  const feeCost = toCents(quantity * (entry + exit) * fee);
  return {
    side,
    amount,
    startPrice,
    endPrice,
    change: endPrice / startPrice - 1,
    priceResult,
    spreadCost,
    feeCost,
    // Итог складывается из уже округлённых строк, чтобы сумма на экране сходилась до копейки.
    net: toCents(priceResult - spreadCost - feeCost),
  };
}
