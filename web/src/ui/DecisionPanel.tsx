import { useEffect, useRef } from 'react';
import { formatNumber } from '../lib/number';
import { canTrade, defaultAmount } from '../sim/account';
import type { Side } from '../sim/deal';
import type { DraftCheck, OrderDraft } from '../sim/draft';
import { exposureOf, marketOrder, MIN_AMOUNT, type Order } from '../sim/order';
import type { Scenario } from '../sim/scenario';
import { OrderTicket } from './OrderTicket';

const percent = (share: number): string => `${formatNumber(share * 100, 3)}%`;

interface DecisionPanelProps {
  scenario: Scenario;
  balance: number;
  available: number;
  isKnown: boolean;
  draft: OrderDraft | null;
  check: DraftCheck | null;
  onDraftChange: (draft: OrderDraft | null) => void;
  onPlace: (order: Order) => void;
}

export function DecisionPanel({ scenario, balance, available, isKnown, draft, check, onDraftChange, onPlace }: DecisionPanelProps) {
  const { spread, fee } = scenario.market;
  const isBlocked = !canTrade(available);
  const amount = defaultAmount(available);
  const { share } = exposureOf(scenario, marketOrder('buy', amount), balance);
  const placeNow = (side: Side) => (): void => onPlace(marketOrder(side, amount));
  const section = useRef<HTMLElement>(null);
  const isToggled = useRef(false);
  const isTicketOpen = draft !== null;

  const toggleTicket = (next: OrderDraft | null): void => {
    isToggled.current = true;
    onDraftChange(next);
  };

  useEffect(() => {
    // Нажатая ссылка исчезла вместе со своим видом: без переноса клавиатура начнёт с начала страницы.
    if (!isToggled.current) return;
    isToggled.current = false;
    section.current?.querySelector<HTMLElement>(isTicketOpen ? 'input:checked' : '.tune')?.focus();
  }, [isTicketOpen]);

  const costs = `Спред ${percent(spread)}, комиссия ${percent(fee)} при входе и столько же при выходе.`;
  return (
    <section ref={section} className="decision" aria-label="Решение">
      {draft && check ? (
        <OrderTicket scenario={scenario} balance={balance} draft={draft} check={check}
          onChange={onDraftChange} onClose={() => toggleTicket(null)} onPlace={onPlace} />
      ) : (
        <>
          <h2>Что будет дальше?</h2>
          <div className="choice">
            <button type="button" className="button buy" disabled={isBlocked} onClick={placeNow('buy')}>Купить</button>
            <button type="button" className="button sell" disabled={isBlocked} onClick={placeNow('sell')}>Продать</button>
          </div>
          {!isBlocked && (
            <button type="button" className="link-button tune"
              onClick={() => toggleTicket({ side: 'buy', amount: String(amount), limit: null, stop: '' })}>
              Настроить объём, цену и стоп
            </button>
          )}
          {isBlocked && <p className="notice">На демосчёте меньше {formatNumber(MIN_AMOUNT)}, сделку не открыть. Сбрось счёт, чтобы продолжить.</p>}
          <p>Покупка выигрывает, если цена вырастет. Продажа выигрывает, если цена снизится.</p>
          {!isBlocked && (
            <p className="muted">
              Сделка на {formatNumber(amount)} виртуальных денег{share !== null && `, это ${formatNumber(share * 100, 1)}% счёта`}. Без плеча и без стопа.
            </p>
          )}
        </>
      )}
      <p className="muted">{costs}</p>
      {isKnown && <p className="muted">Этот сценарий уже сыгран, поэтому счёт не изменится.</p>}
    </section>
  );
}
