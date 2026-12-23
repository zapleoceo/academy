import { formatMoney, formatNumber, formatSigned } from '../lib/number';
import { settleDeal, oppositeSide, type DealResult } from './deal';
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
