import { formatMoney, formatSigned } from '../lib/number';
import type { DealResult } from '../sim/deal';
import { explainDeal } from '../sim/explain';
import type { Scenario } from '../sim/scenario';

interface DealReportProps {
  scenario: Scenario;
  deal: DealResult;
  isRepeat: boolean;
  onRepeat: () => void;
  onNewScenario: () => void;
}

export function DealReport({ scenario, deal, isRepeat, onRepeat, onNewScenario }: DealReportProps) {
  const { headline, reason, opposite } = explainDeal(scenario, deal);
  return (
    <section aria-label="Результат сделки">
      <h2>{deal.side === 'buy' ? 'Куплено.' : 'Продано.'} {headline}</h2>
      <p className="net" data-testid="net" data-sign={deal.net > 0 ? 'plus' : 'minus'}>{formatSigned(deal.net)}</p>
      <dl className="breakdown">
        <div><dt>Движение цены</dt><dd>{formatSigned(deal.priceResult)}</dd></div>
        <div><dt>Спред</dt><dd>−{formatMoney(deal.spreadCost)}</dd></div>
        <div><dt>Комиссия за вход и выход</dt><dd>−{formatMoney(deal.feeCost)}</dd></div>
      </dl>
      <p>{reason}</p>
      <p>{opposite}</p>
      <p className="muted">
        Одна сделка ничего не говорит об умении: свечи случайны.{isRepeat && ' Это повтор, счёт не изменился.'}
      </p>
      <div className="actions">
        <button type="button" className="button primary" onClick={onNewScenario}>Новый сценарий</button>
        <button type="button" className="button" onClick={onRepeat}>Повторить</button>
      </div>
    </section>
  );
}
