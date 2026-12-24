import { useRef, useState, type FormEvent } from 'react';
import { formatMoney, formatNumber } from '../lib/number';
import { startPriceOf } from '../sim/deal';
import type { DraftCheck, OrderDraft } from '../sim/draft';
import { exposureOf, type Order } from '../sim/order';
import type { Scenario } from '../sim/scenario';

function Segmented<T extends string>({ legend, name, value, options, onChange }: {
  legend: string;
  name: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="segmented">
      <legend>{legend}</legend>
      <div className="segmented-options">
        {options.map(([option, label]) => (
          <label key={option}>
            <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TicketField({ id, label, hint, value, error, onChange }: {
  id: string;
  label: string;
  hint: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <p id={`${id}-hint`} className="hint">{hint}</p>
      <input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`} onChange={(event) => onChange(event.target.value)} />
      {error && <p id={`${id}-error`} className="field-error">{error}</p>}
    </div>
  );
}

const share = (value: number | null): string => (value === null ? '' : ` · ${formatNumber(value * 100, 2)}% счёта`);

const NO_STOP = {
  buy: 'Без стопа убыток зависит от цены последней свечи. При покупке без плеча он не больше вложенного и издержек.',
  sell: 'Без стопа убыток продажи заранее не ограничен: цена может вырасти на сколько угодно.',
};

function Exposure({ scenario, order, balance }: { scenario: Scenario; order: Order; balance: number }) {
  const exposure = exposureOf(scenario, order, balance);
  return (
    <div>
      <dl className="breakdown">
        <div><dt>В сделке</dt><dd>{formatMoney(order.amount)}{share(exposure.share)}</dd></div>
        <div>
          <dt>Под риском до стопа</dt>
          <dd>{exposure.loss === null ? 'стопа нет' : `${formatMoney(exposure.loss)}${share(exposure.lossShare)}`}</dd>
        </div>
      </dl>
      <p className="muted">
        {exposure.loss === null ? NO_STOP[order.side] : 'Издержки уже внутри. Если цена перескочит стоп, убыток будет больше.'}
      </p>
    </div>
  );
}

interface OrderTicketProps {
  scenario: Scenario;
  balance: number;
  draft: OrderDraft;
  check: DraftCheck;
  onChange: (draft: OrderDraft) => void;
  onClose: () => void;
  onPlace: (order: Order) => void;
}

export function OrderTicket({ scenario, balance, draft, check, onChange, onClose, onPlace }: OrderTicketProps) {
  const form = useRef<HTMLFormElement>(null);
  const [isSubmitted, setSubmitted] = useState(false);
  const { digits } = scenario.market;
  const { order, errors } = check;
  const isBuy = draft.side === 'buy';
  const where = isBuy ? 'Ниже' : 'Выше';
  const update = (change: Partial<OrderDraft>): void => onChange({ ...draft, ...change });
  // Пустое поле не ошибка, пока ученик не нажал кнопку.
  const errorOf = (raw: string, error: string | undefined): string | undefined => (raw.trim() || isSubmitted ? error : undefined);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (order) {
      onPlace(order);
      return;
    }
    setSubmitted(true);
    const firstWrong = (['amount', 'limit', 'stop'] as const).find((key) => errors[key]);
    form.current?.querySelector<HTMLInputElement>(`#order-${firstWrong}`)?.focus();
  };

  return (
    <form ref={form} className="ticket" onSubmit={submit} noValidate>
      <div className="ticket-head">
        <h2>Своя заявка</h2>
        <button type="button" className="link-button" onClick={onClose}>Простая сделка</button>
      </div>
      <Segmented legend="Направление" name="side" value={draft.side} options={[['buy', 'Купить'], ['sell', 'Продать']]}
        onChange={(side) => update({ side })} />
      <TicketField id="order-amount" label="Объём" hint={`Виртуальные деньги, на счёте ${formatMoney(balance)}`} value={draft.amount}
        error={errorOf(draft.amount, errors.amount)} onChange={(amount) => update({ amount })} />
      <Segmented legend="Вход" name="entry" value={draft.limit === null ? 'market' : 'limit'}
        options={[['market', 'Сразу'], ['limit', 'По своей цене']]}
        onChange={(kind) => update({ limit: kind === 'market' ? null : '' })} />
      <p className="muted">Сейчас цена {formatNumber(startPriceOf(scenario), digits, digits)}</p>
      {draft.limit !== null && (
        <TicketField id="order-limit" label="Лимитная цена" hint={`${where} текущей. Не дойдёт до неё цена, не будет и сделки`} value={draft.limit}
          error={errorOf(draft.limit, errors.limit)} onChange={(limit) => update({ limit })} />
      )}
      <TicketField id="order-stop" label="Стоп, если нужен" hint={`${where} цены входа. Здесь сделка закроется с убытком`} value={draft.stop}
        error={errorOf(draft.stop, errors.stop)} onChange={(stop) => update({ stop })} />
      {order && <Exposure scenario={scenario} order={order} balance={balance} />}
      <button type="submit" className="button primary">
        {draft.limit === null ? (isBuy ? 'Купить' : 'Продать') : `Поставить заявку на ${isBuy ? 'покупку' : 'продажу'}`}
      </button>
    </form>
  );
}
