import { DEAL_AMOUNT, directionOf, priceDeal, startPriceOf, type DealResult, type Side } from './deal';
import { TICKS_PER_CANDLE, type Scenario } from './scenario';

export interface Order {
  side: Side;
  amount: number;
  /** null: рыночная заявка, вход сразу. */
  limit: number | null;
  /** null: сделка живёт до последней свечи. */
  stop: number | null;
}

export interface Fill {
  price: number;
  /** Номер будущей свечи с нуля; −1: до первой из них. */
  candle: number;
}

export interface OrderResult {
  order: Order;
  /** null: цена не дошла до лимита, сделки не было. */
  trade: { entry: Fill; exit: Fill; isStopped: boolean; deal: DealResult } | null;
}

export const MIN_AMOUNT = 100;

export const marketOrder = (side: Side, amount = DEAL_AMOUNT): Order => ({ side, amount, limit: null, stop: null });

/**
 * Заявка исполняется по первой цене сценария, которая дошла до уровня или перескочила его.
 * Поэтому лимит получает свою цену или лучше, а стоп свою или хуже.
 * Стоп закрывает сделку рыночной заявкой и платит спред, как обычный выход.
 */
export function runOrder(scenario: Scenario, order: Order): OrderResult {
  const { futureTicks: ticks, market } = scenario;
  const { side, amount, limit, stop } = order;
  const direction = directionOf(side);
  const fillAt = (index: number): Fill => {
    const price = ticks[index];
    if (price === undefined) throw new Error('В сценарии нет такой цены');
    return { price, candle: Math.floor(index / TICKS_PER_CANDLE) };
  };

  const limitIndex = limit === null ? 0 : ticks.findIndex((price) => direction * (price - limit) <= 0);
  if (limitIndex < 0) return { order, trade: null };
  const entry = limit === null ? { price: startPriceOf(scenario), candle: -1 } : fillAt(limitIndex);

  const stopIndex = stop === null
    ? -1
    : ticks.findIndex((price, index) => index >= limitIndex && direction * (price - stop) <= 0);
  const isStopped = stopIndex >= 0;
  const exit = fillAt(isStopped ? stopIndex : ticks.length - 1);
  const deal = priceDeal(market, { side, amount, startPrice: entry.price, endPrice: exit.price, isLimitEntry: limit !== null });
  return { order, trade: { entry, exit, isStopped, deal } };
}

/** Убыток с издержками, если вход и стоп исполнятся ровно по заявленным ценам. */
export function plannedLoss(scenario: Scenario, { side, amount, limit, stop }: Order): number | null {
  if (stop === null) return null;
  const startPrice = limit ?? startPriceOf(scenario);
  const { net } = priceDeal(scenario.market, { side, amount, startPrice, endPrice: stop, isLimitEntry: limit !== null });
  return Math.max(0, -net);
}

export interface Exposure {
  /** Доля счёта в сделке; null, если на счёте меньше (бывает только при повторе сценария). */
  share: number | null;
  loss: number | null;
  lossShare: number | null;
}

export function exposureOf(scenario: Scenario, order: Order, balance: number): Exposure {
  const loss = plannedLoss(scenario, order);
  const isCovered = balance >= order.amount;
  return {
    share: isCovered ? order.amount / balance : null,
    loss,
    lossShare: isCovered && loss !== null ? loss / balance : null,
  };
}
