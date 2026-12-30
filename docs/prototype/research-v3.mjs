export const VERSION = 'v3.2';
export const initial = () => ({
  stage: 'goal', goal: null, attempts: 0, corrected: false, wrong: null, transferAttempts: 0
});
export function advance(state, action) {
  if (action === 'restart') return initial();
  if (state.stage === 'goal' && ['budget','safety','market'].includes(action))
    return { ...state, goal: action, stage: 'practice' };
  if (state.stage === 'practice' && ['signals','study','charts'].includes(action))
    return { ...state, attempts: state.attempts + 1, wrong: action === 'study' ? null : action,
      stage: action === 'study' ? 'transfer' : 'feedback' };
  if (state.stage === 'feedback' && action === 'retry')
    return { ...state, stage: 'practice', corrected: true };
  if (state.stage === 'transfer' && ['needed','spare'].includes(action))
    return { ...state, transferAttempts: state.transferAttempts + 1,
      stage: action === 'needed' ? 'summary' : 'transfer-feedback' };
  if (state.stage === 'transfer-feedback' && action === 'retry') return { ...state, stage: 'transfer' };
  if (state.stage === 'summary' && action === 'demo') return { ...state, stage: 'demo' };
  if (state.stage === 'summary' && action === 'skip') return { ...state, stage: 'next' };
  if (state.stage === 'demo' && action === 'explain') return { ...state, stage: 'mentor' };
  if (state.stage === 'mentor' && action === 'next') return { ...state, stage: 'next' };
  return state;
}

export const routes = {
  budget: {
    name: 'Разобраться в расходах', tag: 'Бюджет', ticket: ['Подписка', '20 000 ₸ в месяц'],
    ask: 'Сколько Артём заплатит за год?',
    intro: 'Чат с биржевыми подсказками стоит 20 000 ₸ в месяц. Артём оплатит 12 месяцев без скидки. Какую сумму заложить в бюджет?',
    options: [['signals','20 000 ₸'],['study','240 000 ₸'],['charts','120 000 ₸']],
    signals: 'Это плата только за первый месяц. Сколько таких платежей будет за год?',
    charts: 'Такой суммы хватит на полгода. Для расчёта за год возьми все 12 платежей.',
    transfer: 'До аренды остался месяц',
    example: 'На карте ровно столько, сколько нужно за квартиру. Друг предлагает вложить деньги на месяц. Что выбрать?',
    choices: [['spare','Вложить до дня оплаты'],['needed','Оставить деньги на аренду']],
    reason: 'Аренду надо заплатить в срок. Цена может упасть как раз к этой дате.',
    recap: 'За чат уйдёт 20 000 × 12 = 240 000 ₸. Доход от подсказок неизвестен. Деньги на аренду понадобятся даже при убытке.'
  },
  safety: {
    name: 'Проверить предложение', tag: 'Защита', ticket: ['Сообщение', '«Осталось 10 минут»'],
    ask: 'Брокер торопит. Что проверить?',
    intro: 'В чате обещают прибыль и просят внести деньги прямо сейчас. На фото видна лицензия. С чего начать проверку?',
    options: [['study','Остановиться и открыть реестр регулятора самостоятельно'],['charts','Найти знакомый логотип на фото'],['signals','Перейти по ссылке отправителя']],
    signals: 'Отправитель выбирает, на какой сайт ты попадёшь. Где искать сведения независимо от него?',
    charts: 'Логотип легко скопировать. Нужен независимый источник, в котором можно проверить организацию.',
    transfer: 'Имя компании совпало',
    example: 'В реестре есть такая компания. Человек в чате предлагает перевести деньги на личную карту. Что делать?',
    choices: [['needed','Прервать перевод и связаться с компанией по официальным контактам'],['spare','Перевести небольшую сумму для проверки']],
    reason: 'Совпадение названия не подтверждает личность собеседника. Даже небольшой перевод можно потерять.',
    recap: 'Сначала остановись. Отдельно проверь организацию и канал связи. Даже настоящая лицензия не гарантирует доход.'
  },
  market: {
    name: 'Понять цену сделки', tag: 'Рынок', ticket: ['Учебный счёт', '10 × 100 ₸'],
    ask: 'Цена осталась прежней. А баланс?',
    intro: 'Артём купил и продал 10 единиц по 100 ₸. За обе операции вместе списали 2 ₸. Других расходов нет. Как изменился баланс?',
    options: [['charts','Остался прежним'],['signals','Уменьшился на 20 ₸'],['study','Уменьшился на 2 ₸']],
    charts: 'Цена осталась прежней, но комиссия уже списана. Учти её в итоге.',
    signals: 'Здесь 2 ₸ берут за обе операции вместе. Умножать эту сумму на каждую единицу не нужно.',
    transfer: 'Цена выросла на 1 ₸',
    example: 'Куплено 5 единиц по 100 ₸, продано по 101 ₸. Общая комиссия 6 ₸, других затрат нет. Каков итог?',
    choices: [['spare','Прибыль 5 ₸'],['needed','Убыток 1 ₸']],
    reason: 'Цена дала 5 ₸, а комиссия забрала 6 ₸. Изменение цены и результат на счёте могут иметь разные знаки.',
    recap: 'При неизменной цене потеря составила 2 ₸. Во второй задаче 5 × (101 − 100) − 6 = −1 ₸. Считай результат вместе с расходами.'
  }
};
