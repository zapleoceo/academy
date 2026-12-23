import { formatMoney, formatNumber } from '../lib/number';
import { leverageLoss, monthlyFees, positionSize } from './formulas';
import { defineCalculator } from './types';

const MAX_MONEY = 1e12;
const percent = (share: number): string => `${formatNumber(share * 100)}%`;

export const feesCalculator = defineCalculator({
  id: 'fees',
  title: 'Комиссии за месяц',
  question: 'Во что обходятся частые сделки?',
  fields: [
    { key: 'deposit', label: 'Сумма на счёте', example: '100 000', min: 0, strict: true, max: MAX_MONEY },
    { key: 'deals', label: 'Сделок в месяц', example: '20', min: 0, strict: true, max: 100_000, integer: true, hint: 'Открыть и закрыть позицию: это одна сделка' },
    { key: 'amount', label: 'Сумма одной сделки', example: '10 000', min: 0, strict: true, max: MAX_MONEY },
    { key: 'fee', label: 'Комиссия за одну операцию', unit: '%', example: '0,1', min: 0, max: 100, hint: 'Берётся дважды: при открытии и при закрытии' },
    { key: 'spread', label: 'Спред', unit: '%', example: '0,05', min: 0, max: 100, hint: 'Разница между ценой покупки и продажи' },
  ],
  assumptions: ['Все сделки одного размера, цена между открытием и закрытием не меняется.', 'Плата за перенос позиции, конвертацию и вывод не учтена.'],
  compute(v) {
    const result = monthlyFees(v.deals, v.amount, v.fee / 100, v.spread / 100, v.deposit);
    return {
      main: { label: 'Издержки за месяц', value: formatMoney(result.total) },
      rows: [
        { label: 'Комиссии', value: formatMoney(result.fees) },
        { label: 'Спред', value: formatMoney(result.spreadCost) },
        { label: 'Доля от счёта', value: percent(result.shareOfDeposit) },
      ],
      meaning: `Чтобы просто остаться при своих, сделки должны принести ${percent(result.shareOfDeposit)} от счёта за месяц.`,
    };
  },
});

export const positionCalculator = defineCalculator({
  id: 'position',
  title: 'Объём по правилу 1%',
  question: 'Какой объём взять при таком стопе?',
  fields: [
    { key: 'account', label: 'Сумма на счёте', example: '100 000', min: 0, strict: true, max: MAX_MONEY },
    { key: 'risk', label: 'Риск на сделку', unit: '%', example: '1', min: 0, strict: true, max: 100, hint: 'Правило 1%: больше этого на одну сделку не ставят' },
    { key: 'entry', label: 'Цена входа', example: '200', min: 0, strict: true, max: MAX_MONEY },
    { key: 'stop', label: 'Цена стопа', example: '190', min: 0, strict: true, max: MAX_MONEY, hint: 'Цена, на которой ты закроешь сделку с убытком' },
  ],
  assumptions: ['Стоп исполняется точно по своей цене. На реальном рынке бывает хуже.', 'Комиссии и спред не учтены.', 'Счёт и цены в одной валюте, объём может быть дробным.'],
  compute(v) {
    if (v.entry === v.stop) return { error: 'Цена стопа совпадает с ценой входа. Разведи их, иначе объём посчитать нельзя.' };
    const result = positionSize(v.account, v.risk / 100, v.entry, v.stop);
    const warnings = [
      v.risk > 1 && `Ты рискуешь ${formatNumber(v.risk)}% счёта: это больше правила 1%.`,
      result.shareOfAccount > 1 && 'Стоимость позиции больше счёта: без плеча её не открыть. Уменьши объём, а не бери плечо.',
    ].filter((line) => line !== false);
    return {
      main: { label: 'Объём сделки', value: `${formatNumber(result.units, 6)} ед.` },
      rows: [
        { label: 'Убыток, если сработает стоп', value: formatMoney(result.riskMoney) },
        { label: 'Расстояние до стопа', value: formatNumber(result.distance, 6) },
        { label: 'Стоимость позиции', value: formatMoney(result.value) },
      ],
      meaning: v.stop < v.entry
        ? 'Стоп ниже входа: это покупка. Чем дальше стоп, тем меньше объём.'
        : 'Стоп выше входа: это продажа. Чем дальше стоп, тем меньше объём.',
      ...(warnings.length > 0 && { warning: warnings.join(' ') }),
    };
  },
});

export const leverageCalculator = defineCalculator({
  id: 'leverage',
  title: 'Плечо и убыток',
  question: 'Что будет, если цена пойдёт против?',
  fields: [
    { key: 'own', label: 'Свои деньги в сделке', example: '1 000', min: 0, strict: true, max: MAX_MONEY },
    { key: 'leverage', label: 'Плечо', unit: '×', example: '10', min: 1, max: 1000, hint: '1 означает без плеча' },
    { key: 'move', label: 'Движение цены против тебя', unit: '%', example: '5', min: 0, max: 100, hint: 'Вводи без минуса' },
  ],
  assumptions: ['Комиссии и плата за заёмные деньги не учтены.', 'Брокер может закрыть позицию раньше, чем закончатся твои деньги.'],
  compute(v) {
    const result = leverageLoss(v.own, v.leverage, v.move / 100);
    const wipedOut = result.shareOfOwn >= 1;
    return {
      main: { label: 'Убыток', value: formatMoney(result.loss) },
      rows: [
        { label: 'Доля от своих денег', value: percent(result.shareOfOwn) },
        { label: 'Тот же ход без плеча', value: formatMoney(result.lossWithoutLeverage) },
        { label: 'Размер позиции с плечом', value: formatMoney(result.position) },
      ],
      meaning: `Свои деньги закончатся, когда цена пройдёт против тебя ${percent(result.wipeoutMove)}.`,
      ...(wipedOut && {
        warning: result.shareOfOwn > 1
          ? 'Свои деньги потеряны полностью, а расчётный убыток больше них. У некоторых брокеров разницу придётся вернуть.'
          : 'Свои деньги потеряны полностью.',
      }),
    };
  },
});
