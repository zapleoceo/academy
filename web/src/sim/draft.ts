import { formatNumber, parseNumber } from '../lib/number';
import { directionOf, startPriceOf, type Side } from './deal';
import { MIN_AMOUNT, type Order } from './order';
import type { Scenario } from './scenario';

/** Поля заявки так, как их ввёл ученик. */
export interface OrderDraft {
  side: Side;
  amount: string;
  /** null: вход сразу, лимитной цены нет. */
  limit: string | null;
  /** Пустая строка: без стопа. */
  stop: string;
}

export interface DraftCheck {
  /** null, пока хотя бы одно поле заполнено неверно. */
  order: Order | null;
  /** Верные цены видны на графике, даже если остальная форма ещё не готова. */
  limit: number | null;
  stop: number | null;
  errors: Partial<Record<'amount' | 'limit' | 'stop', string>>;
}

type Checked = { value: number; error?: undefined } | { value: null; error: string };

const fail = (error: string): Checked => ({ value: null, error });

function checkAmount(raw: string, available: number): Checked {
  const parsed = parseNumber(raw);
  if (!parsed.ok) return fail(parsed.error);
  const value = Number(parsed.value.toFixed(2));
  if (value < MIN_AMOUNT) return fail(`Нужно не меньше ${formatNumber(MIN_AMOUNT)}`);
  if (value > available) return fail(`Доступно ${formatNumber(available)}. Больше нельзя: плеча в демо нет`);
  return { value };
}

/** Дальше этой цены продажа теряет больше, чем вложено; у покупки такой предел даёт ноль. */
const MAX_PRICE_RATIO = 2;

/** Лимит и стоп покупки стоят ниже опорной цены, у продажи выше. */
function checkLevel(raw: string, { side, digits, base, max, wrongSide }: {
  side: Side;
  digits: number;
  base: number;
  max: number;
  wrongSide: string;
}): Checked {
  const parsed = parseNumber(raw);
  if (!parsed.ok) return fail(parsed.error);
  const value = Number(parsed.value.toFixed(digits));
  if (value <= 0) return fail('Цена должна быть больше нуля');
  if (directionOf(side) * (value - base) >= 0) return fail(wrongSide);
  return value <= max ? { value } : fail(`Слишком далеко: поставь не выше ${formatNumber(max, digits, digits)}, это вдвое больше текущей цены`);
}

export function checkDraft(scenario: Scenario, draft: OrderDraft, available: number): DraftCheck {
  const { side } = draft;
  const { digits } = scenario.market;
  const start = startPriceOf(scenario);
  const price = (value: number): string => formatNumber(value, digits, digits);
  const [deal, where] = side === 'buy' ? ['покупки', 'ниже'] : ['продажи', 'выше'];
  const max = start * MAX_PRICE_RATIO;
  const skipped: Checked = { value: null, error: '' };

  const amount = checkAmount(draft.amount, available);
  const limit = draft.limit === null ? skipped : checkLevel(draft.limit, {
    side, digits, base: start, max,
    wrongSide: `Для ${deal} нужна цена ${where} текущей ${price(start)}. Иначе ждать нечего, выбери «Сразу»`,
  });
  const entry = limit.value ?? start;
  const stop = draft.stop.trim() === '' ? skipped : checkLevel(draft.stop, {
    side, digits, base: entry, max,
    wrongSide: `Для ${deal} стоп ставят ${where} цены входа ${price(entry)}`,
  });

  const errors: DraftCheck['errors'] = {
    ...(amount.error && { amount: amount.error }),
    ...(limit.error && { limit: limit.error }),
    ...(stop.error && { stop: stop.error }),
  };
  const isReady = amount.value !== null && Object.keys(errors).length === 0;
  return {
    order: isReady ? { side, amount: amount.value, limit: limit.value, stop: stop.value } : null,
    limit: limit.value,
    stop: stop.value,
    errors,
  };
}
