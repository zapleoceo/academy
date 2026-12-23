import { between, createRng, gaussian, pick, type Rng } from '../lib/random';

export interface Candle {
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface Market {
  name: string;
  kind: string;
  digits: number;
  priceRange: [number, number];
  /** Обычный размах одной свечи, доля от цены. */
  volatility: number;
  /** Полный спред и комиссия за каждую сторону сделки, доли от цены. */
  spread: number;
  fee: number;
}

export interface Scenario {
  seed: number;
  market: Market;
  history: readonly Candle[];
  future: readonly Candle[];
}

export const HISTORY_LENGTH = 30;
export const FUTURE_LENGTH = 15;
export const MAX_SEED = 999_999;
const TICKS_PER_CANDLE = 12;

// Названия выдуманы намеренно: ученик не должен принять график за реальный рынок.
export const MARKETS: readonly [Market, ...Market[]] = [
  { name: 'ОРИ/ТЕЛ', kind: 'условная валютная пара', digits: 4, priceRange: [0.7, 1.8], volatility: 0.003, spread: 0.0002, fee: 0.0002 },
  { name: 'НОВА/ТЕЛ', kind: 'условная криптопара', digits: 2, priceRange: [40, 900], volatility: 0.012, spread: 0.001, fee: 0.001 },
];

function nextCandle(rng: Rng, open: number, sigma: number, digits: number): Candle {
  const tickSigma = sigma / Math.sqrt(TICKS_PER_CANDLE);
  let price = open;
  let high = open;
  let low = open;
  for (let tick = 0; tick < TICKS_PER_CANDLE; tick += 1) {
    // Поправка −σ²/2 убирает скрытый рост: ожидаемая цена равна текущей.
    price *= Math.exp(tickSigma * gaussian(rng) - tickSigma ** 2 / 2);
    high = Math.max(high, price);
    low = Math.min(low, price);
  }
  const round = (value: number): number => Number(value.toFixed(digits));
  return { open: round(open), high: round(high), low: round(low), close: round(price) };
}

/**
 * Создаёт прошлое и будущее сразу, до решения ученика. Выбора «Купить» или
 * «Продать» здесь нет даже в параметрах, поэтому подыграть сценарий не может.
 */
export function generateScenario(seed: number): Scenario {
  const rng = createRng(seed);
  const market = pick(rng, MARKETS);
  const candles: Candle[] = [];
  let price = Number(between(rng, ...market.priceRange).toFixed(market.digits));
  let activity = between(rng, 0.7, 1.4);
  for (let index = 0; index < HISTORY_LENGTH + FUTURE_LENGTH; index += 1) {
    // Меняется только размах: тихие и бурные участки есть, подсказки направления нет.
    activity = Math.min(1.8, Math.max(0.5, activity * Math.exp(0.12 * gaussian(rng))));
    const candle = nextCandle(rng, price, market.volatility * activity, market.digits);
    candles.push(candle);
    price = candle.close;
  }
  return {
    seed,
    market,
    history: candles.slice(0, HISTORY_LENGTH),
    future: candles.slice(HISTORY_LENGTH),
  };
}

export function parseSeed(raw: string): number | null {
  const compact = raw.replace(/\s/g, '');
  const seed = Number(compact);
  return /^\d{1,6}$/.test(compact) && seed >= 1 && seed <= MAX_SEED ? seed : null;
}

export function randomSeed(): number {
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
  return 1 + (value % MAX_SEED);
}
