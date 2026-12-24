export type Roof = 'gable' | 'flat' | 'dome' | 'step' | 'columns' | 'slope';

export interface Storefront {
  /** Короткое имя на вывеске. */
  sign: string;
  /** Вопрос на ставне закрытой лавки. */
  teaser: string;
  roof: Roof;
  wall: string;
  awning: string;
  /** Сколько этажей над витриной. */
  floors: 0 | 1 | 2 | 3;
  /** Какая часть картинки видна в узкой витрине, проценты. */
  focus?: number;
}

const BLUE = '#2e46e6';
const YELLOW = '#ffdf57';
const CORAL = '#f2643d';
const GREEN = '#1f9468';
const SAND = '#f0c9a0';
const SKY = '#c9d3f5';
const PINK = '#f7b3a1';
const PAPER = '#fffdf6';

/** Одна лавка на урок. Новый урок получает лавку строкой здесь, вёрстка не меняется. */
export const STOREFRONTS: Record<string, Storefront> = {
  '0.1': { sign: 'Как устроена академия', teaser: 'Кто здесь отвечает?', roof: 'gable', wall: BLUE, awning: CORAL, floors: 1, focus: 12 },
  '0.2': { sign: 'Финансовый профиль', teaser: 'Сколько остаётся?', roof: 'flat', wall: CORAL, awning: BLUE, floors: 2, focus: 18 },
  '0.3': { sign: 'Сколько можно потерять', teaser: 'А если всё пропадёт?', roof: 'step', wall: SKY, awning: GREEN, floors: 0, focus: 50 },
  '1.1': { sign: 'Куда уходят деньги', teaser: 'Куда всё делось?', roof: 'gable', wall: YELLOW, awning: BLUE, floors: 2, focus: 92 },
  '1.2': { sign: 'Бюджет 50/30/20', teaser: 'Как делить зарплату?', roof: 'flat', wall: BLUE, awning: YELLOW, floors: 0, focus: 8 },
  '1.3': { sign: 'Финансовая подушка', teaser: 'А если завтра без работы?', roof: 'dome', wall: SAND, awning: BLUE, floors: 1, focus: 96 },
  '1.4': { sign: 'Цели и взнос', teaser: 'Когда хватит на мечту?', roof: 'slope', wall: GREEN, awning: YELLOW, floors: 2, focus: 90 },
  '1.5': { sign: 'Инфляция', teaser: 'Почему деньги «тают»?', roof: 'step', wall: SKY, awning: BLUE, floors: 0, focus: 4 },
  '1.6': { sign: 'Семейный бюджет', teaser: 'Чьи это деньги?', roof: 'gable', wall: PINK, awning: GREEN, floors: 1, focus: 50 },
  '2.1': { sign: 'Пирамиды и лжеброкеры', teaser: 'Щедрость или ловушка?', roof: 'step', wall: CORAL, awning: PAPER, floors: 1, focus: 4 },
  '2.2': { sign: '«Знакомый учит торговать»', teaser: 'Кто такая Алина?', roof: 'flat', wall: YELLOW, awning: CORAL, floors: 0, focus: 8 },
  '2.3': { sign: 'Как проверить лицензию', teaser: 'А лицензия есть?', roof: 'columns', wall: SAND, awning: GREEN, floors: 1, focus: 40 },
  '2.4': { sign: 'Пароли и коды', teaser: 'Сколько у тебя ключей?', roof: 'dome', wall: GREEN, awning: YELLOW, floors: 2, focus: 2 },
  '2.5': { sign: 'Звонки и дипфейки', teaser: 'Кто звонит?', roof: 'slope', wall: SKY, awning: CORAL, floors: 0, focus: 22 },
  '2.6': { sign: 'Если уже обманули', teaser: 'Что делать первым?', roof: 'gable', wall: PINK, awning: BLUE, floors: 1, focus: 96 },
  '6.1': { sign: 'Биржа, брокер, обменник', teaser: 'Кто стоит между вами?', roof: 'columns', wall: SAND, awning: BLUE, floors: 1, focus: 4 },
  '6.2': { sign: 'Цена и спред', teaser: 'Почему цен две?', roof: 'flat', wall: YELLOW, awning: GREEN, floors: 0, focus: 50 },
  '6.3': { sign: 'Комиссии', teaser: 'Кто взял монетку?', roof: 'dome', wall: CORAL, awning: YELLOW, floors: 2, focus: 20 },
  '6.4': { sign: 'Рыночный и лимитный ордер', teaser: 'Взять или ждать?', roof: 'gable', wall: SKY, awning: BLUE, floors: 0, focus: 40 },
  '6.5': { sign: 'Стоп-лосс и тейк-профит', teaser: 'Где остановиться?', roof: 'step', wall: PINK, awning: CORAL, floors: 1, focus: 96 },
  '6.6': { sign: 'Плечо', teaser: 'Что поднимет рычаг?', roof: 'slope', wall: BLUE, awning: YELLOW, floors: 1, focus: 92 },
  '7.1': { sign: 'Риск сделки', teaser: 'Высоко ли падать?', roof: 'step', wall: YELLOW, awning: BLUE, floors: 0, focus: 50 },
  '7.2': { sign: 'Правило 1%', teaser: 'Сколько штук взять?', roof: 'dome', wall: CORAL, awning: YELLOW, floors: 1, focus: 10 },
  '7.3': { sign: 'Риск и прибыль', teaser: 'Стоит ли того?', roof: 'gable', wall: SKY, awning: GREEN, floors: 2, focus: 50 },
  '7.4': { sign: 'Серия убытков', teaser: 'А если семь раз подряд?', roof: 'flat', wall: GREEN, awning: CORAL, floors: 0, focus: 96 },
  '7.5': { sign: 'Практика на демо', teaser: 'Сможешь по плану?', roof: 'columns', wall: SAND, awning: BLUE, floors: 1, focus: 50 },
};

const FALLBACK: Storefront = { sign: '', teaser: 'Что внутри?', roof: 'flat', wall: SKY, awning: BLUE, floors: 0 };

export const storefrontOf = (id: string): Storefront => STOREFRONTS[id] ?? FALLBACK;

const files = import.meta.glob<string>('../../../content/images/*.svg', { eager: true, query: '?url', import: 'default' });
const PICTURES = new Map(Object.entries(files).map(([path, url]) => [path.match(/([\d.]+)\.svg$/)?.[1] ?? '', url]));

export const pictureOf = (id: string): string | null => PICTURES.get(id) ?? null;
