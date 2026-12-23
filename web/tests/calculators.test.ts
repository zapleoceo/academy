import { describe, expect, it } from 'vitest';
import { CALCULATORS } from '../src/calc';
import { cushion, goalContribution, leverageLoss, monthlyFees, positionSize, realReturn } from '../src/calc/formulas';
import { checkField, readForm } from '../src/calc/validate';
import { formatSigned, parseNumber, plural } from '../src/lib/number';

describe('формулы', () => {
  it('подушка: размер, остаток и срок', () => {
    expect(cushion(60_000, 3, 30_000, 10_000)).toEqual({ target: 180_000, missing: 150_000, monthsLeft: 15 });
    expect(cushion(60_000, 3, 30_000, 40_000).monthsLeft).toBe(4);
    expect(cushion(60_000, 3, 200_000, 0)).toMatchObject({ missing: 0, monthsLeft: 0 });
    expect(cushion(60_000, 3, 0, 0).monthsLeft).toBeNull();
  });

  it('взнос на цель без процентов', () => {
    expect(goalContribution(120_000, 20_000, 10, 0)).toEqual({ contribution: 10_000, paid: 100_000, interest: 0 });
  });

  it('взнос с процентами действительно приводит к цели', () => {
    const { contribution, paid, interest } = goalContribution(500_000, 50_000, 24, 0.12);
    let balance = 50_000;
    for (let month = 0; month < 24; month += 1) balance = balance * 1.01 + contribution;
    expect(balance).toBeCloseTo(500_000, 6);
    expect(50_000 + paid + interest).toBeCloseTo(500_000, 6);
  });

  it('взнос не нужен, если накопленного хватает', () => {
    expect(goalContribution(100, 200, 5, 0).contribution).toBe(0);
  });

  it('реальная доходность считается точно, а не вычитанием', () => {
    expect(realReturn(0.12, 0.08)).toBeCloseTo(0.037037, 6);
    expect(realReturn(0.08, 0.08)).toBe(0);
    expect(realReturn(0, 0.25)).toBeCloseTo(-0.2, 12);
  });

  it('комиссии берутся дважды, спред один раз', () => {
    const result = monthlyFees(20, 10_000, 0.001, 0.0005, 100_000);
    expect(result.fees).toBeCloseTo(400, 8);
    expect(result.spreadCost).toBeCloseTo(100, 8);
    expect(result.shareOfDeposit).toBeCloseTo(0.005, 10);
  });

  it('объём от стопа: убыток на стопе равен выбранному риску', () => {
    const result = positionSize(100_000, 0.01, 200, 190);
    expect(result).toMatchObject({ riskMoney: 1000, distance: 10, units: 100, value: 20_000 });
    expect(positionSize(100_000, 0.01, 190, 200).units).toBe(100);
  });

  it('плечо умножает убыток', () => {
    const result = leverageLoss(1000, 10, 0.05);
    expect(result).toMatchObject({ position: 10_000, loss: 500, shareOfOwn: 0.5, wipeoutMove: 0.1, lossWithoutLeverage: 50 });
    expect(leverageLoss(1000, 10, 0.15).shareOfOwn).toBeCloseTo(1.5, 12);
  });
});

describe('ввод чисел', () => {
  it.each([['12,5', 12.5], ['12.5', 12.5], ['12 500,50', 12_500.5], ['1\u00A0000', 1000], ['−3', -3], ['0', 0], [',5', 0.5]])('понимает «%s»', (raw, value) => {
    expect(parseNumber(raw)).toEqual({ ok: true, value });
  });

  it.each(['', '   ', 'abc', '1e5', '1,000.50', '1.000.000', '--1', '-', ',', '12руб'])('отклоняет «%s» с объяснением', (raw) => {
    const parsed = parseNumber(raw);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error.length).toBeGreaterThan(5);
  });

  it('проверяет ноль, минус, предел и целое', () => {
    const field = { key: 'x', label: '', example: '', min: 0 };
    expect(checkField({ ...field, strict: true }, '0')).toEqual({ error: 'Нужно число больше 0' });
    expect(checkField(field, '0')).toEqual({ value: 0 });
    expect(checkField(field, '-1')).toEqual({ error: 'Число не может быть отрицательным' });
    expect(checkField({ ...field, max: 10 }, '11')).toEqual({ error: 'Нужно число не больше 10' });
    expect(checkField({ ...field, integer: true }, '1,5')).toEqual({ error: 'Нужно целое число' });
  });

  it('форматирует знак и склонения', () => {
    expect([formatSigned(5), formatSigned(-5), formatSigned(-0.001)]).toEqual(['+5,00', '−5,00', '0,00']);
    expect([1, 2, 5, 11, 21, 112].map((count) => plural(count, 'a', 'b', 'c'))).toEqual(['a', 'b', 'c', 'c', 'a', 'c']);
  });
});

describe.each(CALCULATORS)('калькулятор «$title»', ({ fields, assumptions, compute }) => {
  const example = Object.fromEntries(fields.map((field) => [field.key, field.example]));

  it('считает свой пример и показывает допущения', () => {
    const { values, errors } = readForm(fields, example);
    expect(errors).toEqual({});
    expect(assumptions.length).toBeGreaterThan(0);
    const result = compute(values ?? {});
    expect(result).toHaveProperty('main');
    expect(JSON.stringify(result)).not.toMatch(/NaN|Infinity|undefined|∞|не число/);
  });

  it('на крайних допустимых значениях не выводит NaN и бесконечность', () => {
    for (const edge of ['min', 'max'] as const) {
      const values = Object.fromEntries(fields.map((field) => {
        const low = field.strict ? field.min + (field.integer ? 1 : 0.01) : field.min;
        return [field.key, edge === 'min' ? low : (field.max ?? 1e6)];
      }));
      expect(JSON.stringify(compute(values))).not.toMatch(/NaN|Infinity|∞|не число/);
    }
  });

  it('пустое поле не даёт результата', () => {
    const { values, errors } = readForm(fields, { ...example, [fields[0]?.key ?? '']: '' });
    expect(values).toBeNull();
    expect(Object.values(errors)).toEqual(['Введи число']);
  });
});

describe('предупреждения', () => {
  const run = (id: string, values: Record<string, number>) => CALCULATORS.find((item) => item.id === id)?.compute(values);

  it('стоп, равный входу, объясняется вместо деления на ноль', () => {
    expect(run('position', { account: 1000, risk: 1, entry: 5, stop: 5 })).toHaveProperty('error');
  });

  it('риск выше 1% и позиция больше счёта отмечаются', () => {
    const result = run('position', { account: 1000, risk: 5, entry: 100, stop: 99 });
    expect(result).toHaveProperty('warning', expect.stringMatching(/больше правила 1%.*больше счёта/));
  });

  it('полная потеря своих денег отмечается', () => {
    expect(run('leverage', { own: 1000, leverage: 10, move: 5 })).not.toHaveProperty('warning');
    expect(run('leverage', { own: 1000, leverage: 10, move: 15 })).toHaveProperty('warning');
  });
});
