import { useEffect, useMemo, useRef, useState } from 'react';
import { browserStore } from '../lib/storage';
import { applyDeal, applyMiss, availableAmount, isPlayed, saveAccount, type Account } from '../sim/account';
import { checkDraft, type OrderDraft } from '../sim/draft';
import { runOrder, type Order, type OrderResult } from '../sim/order';
import { FUTURE_LENGTH, generateScenario, HISTORY_LENGTH } from '../sim/scenario';
import { CandleChart, type ChartLevel } from './CandleChart';
import { DecisionPanel } from './DecisionPanel';
import { OrderProgress } from './OrderProgress';
import { OrderReport } from './OrderReport';
import { usePlayback } from './usePlayback';

/** Одна попытка: счёт в ней уже посчитан, но показывается после последней свечи. */
interface Round {
  result: OrderResult;
  account: Account;
  isRepeat: boolean;
}

/** Лимит покупки выше стопа, лимит продажи ниже: подписи смотрят в разные стороны. */
function chartLevels(side: Order['side'], limit: number | null, stop: number | null): ChartLevel[] {
  const isBuy = side === 'buy';
  return [
    ...(limit === null ? [] : [{ kind: 'limit' as const, price: limit, isLabelAbove: isBuy }]),
    ...(stop === null ? [] : [{ kind: 'stop' as const, price: stop, isLabelAbove: !isBuy }]),
  ];
}

interface ScenarioPlayerProps {
  seed: number;
  account: Account;
  onAccountChange: (account: Account) => void;
  onNewScenario: () => void;
}

export function ScenarioPlayer({ seed, account, onAccountChange, onNewScenario }: ScenarioPlayerProps) {
  const scenario = useMemo(() => generateScenario(seed), [seed]);
  const [round, setRound] = useState<Round | null>(null);
  /** null: простая сделка двумя кнопками, без настройки. */
  const [draft, setDraft] = useState<OrderDraft | null>(null);
  const { shown, isFinished, showAll, rewind } = usePlayback(FUTURE_LENGTH, round !== null);
  const panel = useRef<HTMLDivElement>(null);
  const chart = useRef<HTMLElement>(null);
  const isKnown = isPlayed(account, seed);
  const available = availableAmount(account, seed);
  const { market, history, future } = scenario;

  const check = draft && checkDraft(scenario, draft, available);
  const planned = round?.result.order ?? (draft && check && { side: draft.side, limit: check.limit, stop: check.stop });
  // Вход и выход появляются на графике только вместе со своей свечой.
  const trade = round?.result.trade;
  const entry = trade && trade.entry.candle < shown ? trade.entry : null;
  const exit = trade?.isStopped && trade.exit.candle < shown ? trade.exit : null;

  const place = (order: Order): void => {
    const result = runOrder(scenario, order);
    const next = result.trade ? applyDeal(account, seed, result.trade.deal.net) : applyMiss(account, seed);
    // Сохраняем до показа: закрытая на середине вкладка не отменяет убыток.
    saveAccount(browserStore, next);
    setRound({ result, account: next, isRepeat: isKnown });
    panel.current?.focus({ preventScroll: true });
  };

  const repeat = (): void => {
    setRound(null);
    rewind();
    panel.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    // На телефоне кнопка заявки ниже графика: возвращаем ученика к свечам.
    if (round && chart.current && chart.current.getBoundingClientRect().top < 0) chart.current.scrollIntoView();
  }, [round]);

  useEffect(() => {
    if (round && isFinished) onAccountChange(round.account);
  }, [round, isFinished, onAccountChange]);

  return (
    <div className="player">
      <section ref={chart} className="market" aria-label="График">
        <p className="market-name"><strong>{market.name}</strong> <span className="muted">{market.kind}</span></p>
        <CandleChart candles={[...history, ...future.slice(0, shown)]} slots={HISTORY_LENGTH + FUTURE_LENGTH} splitAt={HISTORY_LENGTH}
          digits={market.digits} entry={entry && round && { ...entry, side: round.result.order.side }} exit={exit}
          levels={planned ? chartLevels(planned.side, planned.limit, planned.stop) : []}
          label={`Свечной график ${market.name}: показано ${HISTORY_LENGTH + shown} свечей из ${HISTORY_LENGTH + FUTURE_LENGTH}`} />
        <p className="legend muted">
          <span><span className="key rising" /> рост</span>
          <span><span className="key falling" /> снижение</span>
          <span>свеча 4 ч</span>
          <span>№ {seed}</span>
        </p>
      </section>
      <div ref={panel} className="panel" tabIndex={-1} aria-live="polite">
        {!round && (
          <DecisionPanel scenario={scenario} balance={account.balance} available={available} isKnown={isKnown}
            draft={draft} check={check} onDraftChange={setDraft} onPlace={place} />
        )}
        {round && !isFinished && (
          <OrderProgress order={round.result.order} digits={market.digits} isOpen={entry !== null} isStopped={exit !== null} onShowAll={showAll} />
        )}
        {round && isFinished && (
          <OrderReport scenario={scenario} result={round.result} isRepeat={round.isRepeat} onRepeat={repeat} onNewScenario={onNewScenario} />
        )}
      </div>
    </div>
  );
}
