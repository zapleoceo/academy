export type ParsedNumber = { ok: true; value: number } | { ok: false; error: string };

const fail = (error: string): ParsedNumber => ({ ok: false, error });

/** Понимает «12 500», «12,5» и «12.5»; всё неоднозначное честно отклоняет. */
export function parseNumber(raw: string): ParsedNumber {
  const compact = raw.replace(/[\s\u00A0\u202F]/g, '').replace(/^[−–]/, '-');
  if (!compact) return fail('Введи число');
  if ((compact.match(/[.,]/g) ?? []).length > 1) {
    return fail('Оставь один разделитель дробной части, например 12500,50');
  }
  if (!/^[+-]?(\d+[.,]?\d*|[.,]\d+)$/.test(compact)) {
    return fail('Здесь должно быть только число, например 12,5');
  }
  const value = Number(compact.replace(',', '.'));
  return Number.isFinite(value) ? { ok: true, value } : fail('Слишком большое число');
}

export function formatNumber(value: number, maxDigits = 2, minDigits = 0): string {
  const options = { maximumFractionDigits: maxDigits, minimumFractionDigits: minDigits };
  // Без этого крошечный минус показывается как «-0».
  const clean = Number(value.toFixed(maxDigits)) === 0 ? 0 : value;
  return clean.toLocaleString('ru-RU', options).replace('-', '−');
}

export const formatMoney = (value: number): string => formatNumber(value, 2, 2);

export const formatSigned = (value: number): string =>
  `${Number(value.toFixed(2)) > 0 ? '+' : ''}${formatMoney(value)}`;

export function plural(count: number, one: string, few: string, many: string): string {
  const tail = Math.abs(count) % 100;
  const digit = tail % 10;
  if (tail > 10 && tail < 20) return many;
  if (digit === 1) return one;
  return digit > 1 && digit < 5 ? few : many;
}

/** Сумма не рвётся на границе строки: пробел внутри числа и перед знаком становится неразрывным. */
export const keepNumbers = (text: string): string => text.replace(/(\d) (?=\d{3}|₸)/g, '$1\u00a0');
