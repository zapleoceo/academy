import { formatMoney, formatNumber, formatSigned } from '../lib/number';
import { href } from '../lib/route';
import type { DealResult } from '../sim/deal';
import { explainDeal, explainOrder } from '../sim/explain';
import type { OrderResult } from '../sim/order';
import type { Scenario } from '../sim/scenario';

interface OrderReportProps {
  scenario: Scenario;
  result: OrderResult;
  isRepeat: boolean;
  onRepeat: () => void;
  onNewScenario: () => void;
}

interface ReportText {
  headline: string;
  paragraphs: string[];
}

function describe(scenario: Scenario, result: OrderResult): ReportText {
  const { order, trade } = result;
  const done = order.side === 'buy' ? 'Куплено.' : 'Продано.';
  if (trade && order.limit === null && order.stop === null) {
    const { headline, reason, opposite } = explainDeal(scenario, trade.deal);
    return { headline: `${done} ${headline}`, paragraphs: [reason, opposite] };
  }
  const { headline, notes, reason, comparison } = explainOrder(scenario, result);
  return {
    headline: trade ? `${done} ${headline}` : headline,
    paragraphs: [...notes, ...(reason ? [reason] : []), comparison],
  };
}

function Breakdown({ deal, digits, isDetailed }: { deal: DealResult; digits: number; isDetailed: boolean }) {
  const price = (value: number): string => formatNumber(value, digits, digits);
  return (
    <dl className="breakdown">
      {isDetailed && <div><dt>Объём</dt><dd>{formatMoney(deal.amount)}</dd></div>}
      {isDetailed && <div><dt>Цена входа и выхода</dt><dd>{price(deal.startPrice)} → {price(deal.endPrice)}</dd></div>}
      <div><dt>Движение цены</dt><dd>{formatSigned(deal.priceResult)}</dd></div>
      <div><dt>Спред</dt><dd>−{formatMoney(deal.spreadCost)}</dd></div>
      <div><dt>Комиссия за вход и выход</dt><dd>−{formatMoney(deal.feeCost)}</dd></div>
    </dl>
  );
}

export function OrderReport({ scenario, result, isRepeat, onRepeat, onNewScenario }: OrderReportProps) {
  const { order, trade } = result;
  const { headline, paragraphs } = describe(scenario, result);
  const net = trade?.deal.net ?? 0;
  const sign = !trade ? 'zero' : net > 0 ? 'plus' : 'minus';
  return (
    <section aria-label="Результат сделки">
      <h2>{headline}</h2>
      <p className="net" data-testid="net" data-sign={sign}>{formatSigned(net)}</p>
      {trade && (
        <Breakdown deal={trade.deal} digits={scenario.market.digits} isDetailed={order.limit !== null || order.stop !== null} />
      )}
      {trade && (
        <details>
          <summary>Как получился итог?</summary>
          <p>Из результата движения цены вычитаются спред и комиссия. Спред — разница между ценами покупки и продажи. Комиссия берётся с суммы сделки при входе и при выходе.</p>
          <p>{formatSigned(trade.deal.priceResult)} − {formatMoney(trade.deal.spreadCost)} − {formatMoney(trade.deal.feeCost)} = {formatSigned(net)}</p>
        </details>
      )}
      {paragraphs.map((text) => <p key={text}>{text}</p>)}
      <p className="muted">
        {trade ? 'Одна сделка ничего не говорит об умении: свечи случайны.' : 'Счёт не изменился.'}
        {trade && isRepeat && ' Это повтор, счёт не изменился.'}
      </p>
      <div className="actions">
        <button type="button" className="button primary" onClick={onNewScenario}>Новый сценарий</button>
        <button type="button" className="button" onClick={onRepeat}>Повторить</button>
        <a className="button" href={href.lessons}>К урокам</a>
      </div>
    </section>
  );
}
