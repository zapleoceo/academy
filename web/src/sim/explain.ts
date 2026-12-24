import { formatMoney, formatNumber, formatSigned } from '../lib/number';
import { directionOf, settleDeal, startPriceOf, oppositeSide, type DealResult } from './deal';
import { plannedLoss, runOrder, type Order, type OrderResult } from './order';
import type { Scenario } from './scenario';

export interface Explanation {
  headline: string;
  reason: string;
  opposite: string;
}

function describeMove(change: number): string {
  const percent = formatNumber(Math.abs(change) * 100, 2);
  if (percent === '0') return 'Цена почти не изменилась';
  return change > 0 ? `Цена выросла на ${percent}%` : `Цена снизилась на ${percent}%`;
}

function describeReason({ side, priceResult, spreadCost, feeCost, net }: DealResult): string {
  const costs = formatMoney(spreadCost + feeCost);
  const bet = side === 'buy' ? 'Покупка выигрывает от роста' : 'Продажа выигрывает от снижения';
  if (priceResult <= 0) return `${bet}, а цена пошла не туда. Издержки ${costs} добавились к убытку.`;
  if (net <= 0) return `${bet}, и направление совпало, но издержки ${costs} оказались не меньше движения цены.`;
  return `${bet}, и направление совпало. Издержки ${costs} уменьшили результат, но не съели его.`;
}

export function explainDeal(scenario: Scenario, deal: DealResult): Explanation {
  const other = settleDeal(scenario, oppositeSide(deal.side), deal.amount);
  const otherName = other.side === 'buy' ? 'Купить' : 'Продать';
  return {
    headline: describeMove(deal.change),
    reason: describeReason(deal),
    opposite: `Свечи были созданы до твоего выбора. При выборе «${otherName}» график был бы тем же, а итог составил бы ${formatSigned(other.net)}.`,
  };
}

export interface OrderExplanation {
  headline: string;
  /** Что случилось с лимитом и стопом, по предложению на каждый. */
  notes: string[];
  reason: string | null;
  /** Чем кончилось бы без лимита или без стопа. */
  comparison: string;
}

type Trade = NonNullable<OrderResult['trade']>;

const netOf = (scenario: Scenario, order: Order): string => {
  const { trade } = runOrder(scenario, order);
  return formatSigned(trade?.deal.net ?? 0);
};

function describeLimit(limit: number, { entry }: Trade, price: (value: number) => string): string {
  return entry.price === limit
    ? `Лимитная заявка исполнилась ровно по своей цене ${price(limit)}.`
    : `Лимит ${price(limit)} исполнился по ${price(entry.price)}: цена перескочила уровень, и вышло выгоднее.`;
}

function describeStop(scenario: Scenario, order: Order, stop: number, trade: Trade, price: (value: number) => string): string {
  const { exit, isStopped, deal } = trade;
  if (!isStopped) return `Стоп ${price(stop)} не сработал: после входа цена до него не дошла.`;
  const planned = plannedLoss(scenario, order) ?? 0;
  const plan = `Убыток с издержками по плану ${formatMoney(planned)}, вышло ${formatMoney(-deal.net)}.${
    -deal.net < planned && order.limit !== null ? ' Меньше плана, потому что вход оказался выгоднее лимита.' : ''}`;
  return exit.price === stop
    ? `Стоп сработал ровно по ${price(stop)}. ${plan}`
    : `Стоп ${price(stop)} сработал, но исполнился хуже своей цены, по ${price(exit.price)}. Это разрыв: цена перескочила уровень, сделок между ними не было. ${plan}`;
}

/** Скачок сразу через оба уровня: вход уже за стопом, поэтому сделка закрывается по той же цене. */
const isJumpOverBoth = ({ side, stop }: Order, { entry, isStopped }: Trade): boolean =>
  isStopped && stop !== null && directionOf(side) * (entry.price - stop) <= 0;

function explainMiss(scenario: Scenario, order: Order, limit: number, price: (value: number) => string): OrderExplanation {
  const isBuy = order.side === 'buy';
  const prices = [startPriceOf(scenario), ...scenario.futureTicks];
  const nearest = isBuy ? Math.min(...prices) : Math.max(...prices);
  return {
    headline: 'Заявка не исполнилась',
    notes: [
      `Цена не дошла до ${price(limit)}: ${isBuy ? 'ниже' : 'выше'} ${price(nearest)} она не была.`,
      'Сделки не было, поэтому нет ни дохода, ни убытка, ни комиссии.',
    ],
    reason: null,
    comparison: `${isBuy ? 'Покупка' : 'Продажа'} сразу дала бы ${netOf(scenario, { ...order, limit: null })}. Это видно только теперь, когда свечи открыты.`,
  };
}

/** Разбор заявки с лимитом или стопом; простую сделку объясняет explainDeal. */
export function explainOrder(scenario: Scenario, { order, trade }: OrderResult): OrderExplanation {
  const { digits } = scenario.market;
  const price = (value: number): string => formatNumber(value, digits, digits);
  const { side, limit, stop } = order;
  if (!trade) {
    if (limit === null) throw new Error('Рыночная заявка исполняется всегда');
    return explainMiss(scenario, order, limit, price);
  }
  const comparison = trade.isStopped
    ? `Без стопа сделка дожила бы до последней свечи с итогом ${netOf(scenario, { ...order, stop: null })}. До кнопки этого никто не знал.`
    : limit !== null
      ? `${directionOf(side) > 0 ? 'Покупка' : 'Продажа'} сразу дала бы ${netOf(scenario, { ...order, limit: null })}. До кнопки этого никто не знал.`
      : 'Свечи были созданы до твоей заявки и от неё не зависят.';
  return {
    headline: trade.isStopped ? 'Сработал стоп' : describeMove(trade.deal.change),
    notes: limit !== null && stop !== null && isJumpOverBoth(order, trade) ? [
      `Цена одним скачком прошла и лимит ${price(limit)}, и стоп ${price(stop)}. Сделка открылась и сразу закрылась по ${price(trade.exit.price)}, потеряны только издержки ${formatMoney(-trade.deal.net)}.`,
    ] : [
      ...(limit === null ? [] : [describeLimit(limit, trade, price)]),
      ...(stop === null ? [] : [describeStop(scenario, order, stop, trade, price)]),
    ],
    reason: trade.isStopped ? null : describeReason(trade.deal),
    comparison,
  };
}
