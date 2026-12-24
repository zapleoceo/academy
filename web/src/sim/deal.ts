import type { Market, Scenario } from './scenario';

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

export const directionOf = (side: Side): 1 | -1 => (side === 'buy' ? 1 : -1);

export const startPriceOf = (scenario: Scenario): number => lastClose(scenario.history);

interface DealTerms {
  side: Side;
  amount: number;
  startPrice: number;
  endPrice: number;
  /** Лимитная заявка сама ждёт встречную, поэтому на входе половину спреда не платит. */
  isLimitEntry?: boolean;
}

/** Сделка без плеча между двумя ценами графика. */
export function priceDeal({ spread, fee }: Market, terms: DealTerms): DealResult {
  const { side, amount, startPrice, endPrice, isLimitEntry = false } = terms;
  const direction = directionOf(side);
  const entrySpread = isLimitEntry ? 0 : spread / 2;
  // Покупают дороже средней цены, продают дешевле: на входе и на выходе по половине спреда.
  const entry = startPrice * (1 + direction * entrySpread);
  const exit = endPrice * (1 - (direction * spread) / 2);
  const quantity = amount / entry;

  const priceResult = toCents(direction * quantity * (endPrice - startPrice));
  const spreadCost = toCents(quantity * (entrySpread * startPrice + (spread / 2) * endPrice));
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

/** Простая сделка: вход по последней цене прошлого, выход по последней цене будущего. */
export const settleDeal = (scenario: Scenario, side: Side, amount = DEAL_AMOUNT): DealResult =>
  priceDeal(scenario.market, { side, amount, startPrice: startPriceOf(scenario), endPrice: lastClose(scenario.future) });
