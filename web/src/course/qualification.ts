import { LESSON_IDS } from './access';

export type Verdict = 'yes' | 'no';

export interface TopicResult {
  verdict: Verdict;
  /** Слова ученика, по которым принято решение. */
  by: string;
  /** talk: разговор с моделью, quick: вопросы с вариантами. */
  source: 'talk' | 'quick';
  /** Версия критериев из docs/qualification.md. */
  criteria: number;
  at: string;
  /** Итог уже уточнён контрольным вопросом. */
  isControl?: boolean;
}

export type TopicResults = Record<string, TopicResult>;

interface Ask {
  ask: string;
  /** Первый вариант верный; на экране порядок другой. */
  options: string[];
}

export interface Topic extends Ask {
  id: string;
  /** Урок, который откроется, если тему человек не знает. */
  opens: string;
  title: string;
  control: Ask;
}

export const CRITERIA_VERSION = 1;
export const ALL_KNOWN_OPENS = '7.3';
const MAX_CONTROLS = 2;

/** Темы, критерии и контрольные вопросы: docs/qualification.md. */
export const TOPICS: Topic[] = [
  {
    id: '0.2', opens: '0.2', title: 'Долг и проценты',
    ask: 'Долг 200 000 ₸ под 30% годовых, и сам долг не уменьшается. Сколько примерно процентов набежит за год?',
    options: ['60 000 ₸', '30 000 ₸', '6 000 ₸'],
    control: { ask: 'А долг 100 000 ₸ под 24% годовых: сколько процентов за год?', options: ['24 000 ₸', '2 400 ₸', '12 000 ₸'] },
  },
  {
    id: '0.3', opens: '0.3', title: 'Чем можно рисковать',
    ask: 'Деньги отложены на учёбу, платить через полгода. Стоит вложить их в рынок, чтобы стало больше?',
    options: ['Нет, у этих денег есть срок, ими не рискуют', 'Да, за полгода рынок вырастет', 'Да, если вложить половину'],
    control: { ask: 'Отложено на ремонт к лету. Друг советует вложить. Что скажешь?', options: ['Нет: деньги нужны к сроку', 'Да, до лета ещё далеко', 'Да, если друг опытный'] },
  },
  {
    id: '1.3', opens: '1.1', title: 'Финансовая подушка',
    ask: 'Обязательные расходы 150 000 ₸ в месяц. Какая подушка нужна на три месяца и где её держать?',
    options: ['450 000 ₸, на счёте с быстрым доступом', '450 000 ₸, в акциях', '150 000 ₸, наличными у друга'],
    control: { ask: 'Расходы 120 000 ₸ в месяц, запас нужен на шесть месяцев. Сколько и где?', options: ['720 000 ₸, где можно быстро снять', '720 000 ₸, в акциях', '120 000 ₸, на карте'] },
  },
  {
    id: '1.5', opens: '1.4', title: 'Инфляция',
    ask: 'Вклад даёт 9% в год, а цены растут на 11%. Через год на эти деньги можно купить больше или меньше?',
    options: ['Меньше: цены выросли сильнее', 'Больше: на счёте стало больше денег', 'Столько же'],
    control: { ask: 'А если вклад даёт 12%, а цены растут на 7%?', options: ['Больше, примерно на 5%', 'Меньше, цены всё равно растут', 'Больше на 12%'] },
  },
  {
    id: '2.1', opens: '2.1', title: 'Признаки обмана',
    ask: 'Площадка показывает прибыль, но перед выводом просит перевести ещё денег «за налог». Что ты сделаешь?',
    options: ['Это признак обмана, платить не буду', 'Заплачу: иначе прибыль пропадёт', 'Попрошу вычесть половину'],
    control: { ask: 'Обещают 3% в день и говорят, что риска нет. Что это?', options: ['Обман', 'Редкая удача', 'Обычный вклад'] },
  },
  {
    id: '2.5', opens: '2.2', title: 'Звонок «из банка»',
    ask: 'Звонит «служба безопасности» и просит перевести деньги на безопасный счёт. Твои действия?',
    options: ['Положу трубку и сам наберу номер с карты', 'Попрошу назвать мои данные и поверю', 'Переведу часть денег'],
    control: { ask: 'Пришло голосовое от сестры: срочно нужны деньги. Что сделаешь?', options: ['Свяжусь с ней сам другим способом', 'Помогу, голос же её', 'Переведу половину и спрошу потом'] },
  },
  {
    id: '6.2', opens: '6.1', title: 'Цена и спред',
    ask: 'Покупатели дают 100 ₸, продавцы просят 102 ₸. По какой цене ты купишь прямо сейчас и что будет, если сразу продать?',
    options: ['Куплю по 102, продам по 100, потеряю 2 ₸', 'Куплю по 100, продам по 102', 'Куплю и продам по 101'],
    control: { ask: 'Покупают по 500 ₸, продают по 505 ₸. А здесь?', options: ['Куплю по 505, при продаже потеряю 5 ₸', 'Куплю по 500, получу 5 ₸', 'Куплю по 505, ничего не потеряю'] },
  },
  {
    id: '6.4', opens: '6.3', title: 'Лимитный ордер',
    ask: 'Ты поставил лимитную заявку на покупку по 500 ₸, а цена не опускалась ниже 510 ₸. Что с заявкой?',
    options: ['Она не исполнится', 'Исполнится по 510 ₸', 'Исполнится по 500 ₸'],
    control: { ask: 'Продажа с лимитом 1 000 ₸, а цена не поднималась выше 990 ₸. Что с заявкой?', options: ['Она не исполнится', 'Исполнится по 990 ₸', 'Исполнится по 1 000 ₸'] },
  },
  {
    id: '7.1', opens: '7.1', title: 'Риск сделки',
    ask: 'Купил 50 акций по 200 ₸, стоп на 190 ₸. Сколько потеряешь по плану, если сработает стоп?',
    options: ['500 ₸', '10 000 ₸', '10 ₸'],
    control: { ask: '20 штук по 1 000 ₸, стоп 950 ₸. Сколько потеряешь по плану?', options: ['1 000 ₸', '20 000 ₸', '50 ₸'] },
  },
  {
    id: '7.2', opens: '7.2', title: 'Объём по правилу 1%',
    ask: 'Счёт 100 000 ₸, риск 1%, от входа до стопа 20 ₸. Сколько штук купить?',
    options: ['50 штук', '5 000 штук', '5 штук'],
    control: { ask: 'Счёт 300 000 ₸, риск 1%, до стопа 60 ₸. Сколько штук?', options: ['50 штук', '5 000 штук', '500 штук'] },
  },
];

export interface Question {
  topic: Topic;
  isControl: boolean;
  ask: string;
  options: string[];
}

type Verdicts = Record<string, Pick<TopicResult, 'verdict' | 'isControl'>>;

/** Две незнакомые темы подряд заканчивают разговор: дальше темы сложнее. */
function nextMain(results: Verdicts): Topic | null {
  const index = TOPICS.findIndex(({ id }) => !results[id]);
  if (index < 0) return null;
  const isNo = (topic: Topic | undefined): boolean => topic !== undefined && results[topic.id]?.verdict === 'no';
  return isNo(TOPICS[index - 1]) && isNo(TOPICS[index - 2]) ? null : TOPICS[index] ?? null;
}

/** Одиночное «нет» проверяем ещё раз: одна оговорка не должна отправить человека назад. */
function nextControl(results: Verdicts): Topic | null {
  if (TOPICS.filter(({ id }) => results[id]?.isControl).length >= MAX_CONTROLS) return null;
  const isNo = (topic: Topic | undefined): boolean => topic !== undefined && results[topic.id]?.verdict === 'no';
  return TOPICS.find((topic, index) =>
    isNo(topic) && !results[topic.id]?.isControl && !isNo(TOPICS[index - 1]) && !isNo(TOPICS[index + 1])) ?? null;
}

export function nextQuestion(results: Verdicts): Question | null {
  const main = nextMain(results);
  if (main) return { topic: main, isControl: false, ask: main.ask, options: main.options };
  const control = nextControl(results);
  return control && { topic: control, isControl: true, ...control.control };
}

/** Первая тема без «да» определяет урок. Одинаковые итоги всегда дают один и тот же урок. */
export function startLesson(results: Verdicts): string {
  return TOPICS.find(({ id }) => results[id]?.verdict !== 'yes')?.opens ?? ALL_KNOWN_OPENS;
}

/** Повторная квалификация открывает дальше, но никогда не закрывает открытое. */
export function laterLesson(current: string | null, next: string): string {
  return current && LESSON_IDS.indexOf(current) > LESSON_IDS.indexOf(next) ? current : next;
}

/** Место верного варианта не должно подсказывать ответ, но и не прыгать при обновлении страницы. */
export function shuffled(options: string[], salt: string): string[] {
  const shift = [...salt].reduce((sum, char) => sum + char.charCodeAt(0), 0) % options.length;
  return [...options.slice(shift), ...options.slice(0, shift)];
}
