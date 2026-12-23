import { formatMoney, formatNumber, formatSigned, plural } from '../lib/number';
import { cushion, goalContribution, realReturn } from './formulas';
import { defineCalculator } from './types';

const MAX_MONEY = 1e12;
const months = (count: number): string => `${formatNumber(count)} ${plural(count, 'месяц', 'месяца', 'месяцев')}`;

export const cushionCalculator = defineCalculator({
  id: 'cushion',
  title: 'Финансовая подушка',
  question: 'Сколько отложить на случай потери дохода?',
  fields: [
    { key: 'expenses', label: 'Обязательные расходы в месяц', example: '60 000', min: 0, strict: true, max: MAX_MONEY, hint: 'Жильё, еда, транспорт, платежи по долгам' },
    { key: 'months', label: 'На сколько месяцев', unit: 'мес.', example: '3', min: 0, strict: true, max: 60, hint: 'Частый ориентир: от 3 до 6' },
    { key: 'saved', label: 'Уже отложено', example: '30 000', min: 0, max: MAX_MONEY },
    { key: 'monthly', label: 'Откладываешь в месяц', example: '10 000', min: 0, max: MAX_MONEY },
  ],
  assumptions: ['Расходы и взнос не меняются.', 'Проценты по вкладу и инфляция не учтены.', 'Все суммы в одной валюте.'],
  compute(v) {
    const result = cushion(v.expenses, v.months, v.saved, v.monthly);
    const term = result.monthsLeft === null ? 'нет взноса' : result.monthsLeft === 0 ? 'уже накоплено' : months(result.monthsLeft);
    return {
      main: { label: 'Размер подушки', value: formatMoney(result.target) },
      rows: [
        { label: 'Осталось накопить', value: formatMoney(result.missing) },
        { label: 'Срок при таком взносе', value: term },
      ],
      meaning: result.monthsLeft === null
        ? 'Чтобы увидеть срок, укажи, сколько откладываешь в месяц.'
        : `Этой суммы хватит на ${formatNumber(v.months)} мес. обязательных расходов без дохода.`,
    };
  },
});

export const goalCalculator = defineCalculator({
  id: 'goal',
  title: 'Взнос на цель',
  question: 'Сколько откладывать каждый месяц?',
  fields: [
    { key: 'goal', label: 'Сколько стоит цель', example: '120 000', min: 0, strict: true, max: MAX_MONEY },
    { key: 'saved', label: 'Уже накоплено', example: '20 000', min: 0, max: MAX_MONEY },
    { key: 'months', label: 'Через сколько месяцев', unit: 'мес.', example: '10', min: 1, max: 600, integer: true },
    { key: 'rate', label: 'Ставка по вкладу в год', unit: '%', example: '0', min: 0, max: 100, hint: 'Поставь 0, если деньги лежат без процентов' },
  ],
  assumptions: ['Взнос вносится в конце каждого месяца.', 'Проценты начисляются раз в месяц: годовая ставка делится на 12 и не меняется.', 'Цена цели не растёт, налоги не учтены.'],
  compute(v) {
    const result = goalContribution(v.goal, v.saved, v.months, v.rate / 100);
    return {
      main: { label: 'Взнос в месяц', value: formatMoney(result.contribution) },
      rows: [
        { label: 'Внесёшь сам за весь срок', value: formatMoney(result.paid) },
        { label: 'Проценты за весь срок', value: formatMoney(result.interest) },
      ],
      meaning: result.contribution === 0
        ? 'Накопленного уже достаточно, дополнительный взнос не нужен.'
        : 'Если взнос велик для бюджета, увеличь срок или уменьши цель.',
    };
  },
});

export const realReturnCalculator = defineCalculator({
  id: 'real-return',
  title: 'Реальная доходность',
  question: 'Обгоняет ли ставка рост цен?',
  fields: [
    { key: 'amount', label: 'Сумма', example: '100 000', min: 0, strict: true, max: MAX_MONEY },
    { key: 'nominal', label: 'Доходность за год', unit: '%', example: '12', min: -100, max: 1000, hint: 'Убыток вводи со знаком минус' },
    { key: 'inflation', label: 'Инфляция за год', unit: '%', example: '8', min: -50, max: 1000 },
  ],
  assumptions: ['Считаем ровно один год.', 'Точная формула: (1 + доходность) ÷ (1 + инфляция) − 1.', 'Налоги и комиссии не учтены; личная инфляция может отличаться от официальной.'],
  compute(v) {
    const real = realReturn(v.nominal / 100, v.inflation / 100);
    return {
      main: { label: 'Реальная доходность за год', value: `${formatSigned(real * 100)}%` },
      rows: [
        { label: 'На счёте через год', value: formatMoney(v.amount * (1 + v.nominal / 100)) },
        { label: 'В сегодняшних ценах', value: formatMoney(v.amount * (1 + real)) },
      ],
      meaning: Math.abs(real) < 0.00005
        ? 'Купить можно будет столько же, сколько сегодня.'
        : real > 0
          ? 'В этом примере купить можно будет больше, чем сегодня.'
          : 'Купить можно будет меньше, чем сегодня, даже если сумма на счёте выросла.',
    };
  },
});
