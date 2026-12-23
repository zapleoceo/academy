import { useEffect, useMemo, useRef, useState } from 'react';
import { formatNumber } from '../lib/number';
import { browserStore } from '../lib/storage';
import { applyDeal, canTrade, isPlayed, saveAccount, type Account } from '../sim/account';
import { DEAL_AMOUNT, settleDeal, type DealResult, type Side } from '../sim/deal';
import { FUTURE_LENGTH, generateScenario, HISTORY_LENGTH, type Scenario } from '../sim/scenario';
import { CandleChart } from './CandleChart';
import { DealReport } from './DealReport';
import { usePlayback } from './usePlayback';

/** Одна попытка: счёт в ней уже посчитан, но показывается после последней свечи. */
interface Round {
  deal: DealResult;
  account: Account;
  isRepeat: boolean;
}

const percent = (share: number): string => `${formatNumber(share * 100, 3)}%`;

function DecisionPanel({ scenario, isKnown, isBlocked, onDecide }: {
  scenario: Scenario;
  isKnown: boolean;
  isBlocked: boolean;
  onDecide: (side: Side) => void;
}) {
  const { spread, fee } = scenario.market;
  return (
    <section className="decision" aria-label="Решение">
      <h2>Что будет дальше?</h2>
      <div className="choice">
        <button type="button" className="button buy" disabled={isBlocked} onClick={() => onDecide('buy')}>Купить</button>
        <button type="button" className="button sell" disabled={isBlocked} onClick={() => onDecide('sell')}>Продать</button>
      </div>
      {isBlocked && <p className="notice">На демосчёте меньше {formatNumber(DEAL_AMOUNT)}, сделку не открыть. Сбрось счёт, чтобы продолжить.</p>}
      <p>Покупка выигрывает, если цена вырастет. Продажа выигрывает, если цена снизится.</p>
      <p className="muted">
        Сделка на {formatNumber(DEAL_AMOUNT)} виртуальных денег, без плеча. Спред {percent(spread)}, комиссия {percent(fee)} при входе и столько же при выходе.
      </p>
      {isKnown && <p className="muted">Этот сценарий уже сыгран, поэтому счёт не изменится.</p>}
    </section>
  );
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
  const { shown, isFinished, showAll, rewind } = usePlayback(FUTURE_LENGTH, round !== null);
  const panel = useRef<HTMLDivElement>(null);
  const isKnown = isPlayed(account, seed);
  const deal = round?.deal ?? null;
  const { market, history, future } = scenario;

  const decide = (side: Side): void => {
    const result = settleDeal(scenario, side);
    const next = applyDeal(account, seed, result.net);
    // Сохраняем до показа: закрытая на середине вкладка не отменяет убыток.
    saveAccount(browserStore, next);
    setRound({ deal: result, account: next, isRepeat: isKnown });
    panel.current?.focus({ preventScroll: true });
  };

  const repeat = (): void => {
    setRound(null);
    rewind();
    panel.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (round && isFinished) onAccountChange(round.account);
  }, [round, isFinished, onAccountChange]);

  return (
    <div className="player">
      <section className="market" aria-label="График">
        <p className="market-name"><strong>{market.name}</strong> <span className="muted">{market.kind}</span></p>
        <CandleChart candles={[...history, ...future.slice(0, shown)]} slots={HISTORY_LENGTH + FUTURE_LENGTH} splitAt={HISTORY_LENGTH}
          digits={market.digits} entry={deal && { price: deal.startPrice, side: deal.side }}
          label={`Свечной график ${market.name}: показано ${HISTORY_LENGTH + shown} свечей из ${HISTORY_LENGTH + FUTURE_LENGTH}`} />
        <p className="legend muted">
          <span><span className="key rising" /> рост</span>
          <span><span className="key falling" /> снижение</span>
          <span>свеча 4 ч</span>
          <span>№ {seed}</span>
        </p>
      </section>
      <div ref={panel} className="panel" tabIndex={-1} aria-live="polite">
        {!deal && <DecisionPanel scenario={scenario} isKnown={isKnown} isBlocked={!canTrade(account) && !isKnown} onDecide={decide} />}
        {deal && !isFinished && (
          <section>
            <h2>{deal.side === 'buy' ? 'Куплено' : 'Продано'}</h2>
            <p>Открываем следующие свечи…</p>
            <button type="button" className="button" onClick={showAll}>Показать сразу</button>
          </section>
        )}
        {round && isFinished && (
          <DealReport scenario={scenario} deal={round.deal} isRepeat={round.isRepeat} onRepeat={repeat} onNewScenario={onNewScenario} />
        )}
      </div>
    </div>
  );
}
