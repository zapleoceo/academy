import type { Candle } from './scenario';

export interface ChartSize {
  width: number;
  height: number;
}

export interface CandleShape {
  x: number;
  bodyWidth: number;
  highY: number;
  lowY: number;
  bodyY: number;
  bodyHeight: number;
  rising: boolean;
}

export interface ChartLayout {
  shapes: CandleShape[];
  ticks: { y: number; price: number }[];
  plotRight: number;
  /** Граница между уже показанным прошлым и неизвестным будущим. */
  splitX: number;
  priceY: (price: number) => number;
}

const PADDING_Y = 14;
const AXIS_WIDTH = 54;
const TICK_COUNT = 4;
const LEVEL_REACH = 0.6;

/**
 * Масштаб считается только по видимым свечам: если учесть скрытые,
 * пустое место сверху или снизу выдаст ученику будущее направление.
 * Линии самого ученика (levels) масштаб раздвигают, но далёкие не сплющивают свечи.
 */
export function layoutChart(visible: readonly Candle[], slots: number, splitAt: number, size: ChartSize, levels: readonly number[] = []): ChartLayout {
  const candleHigh = Math.max(...visible.map((candle) => candle.high));
  const candleLow = Math.min(...visible.map((candle) => candle.low));
  const reach = (candleHigh - candleLow) * LEVEL_REACH;
  const near = levels.filter((level) => level <= candleHigh + reach && level >= candleLow - reach);
  const high = Math.max(candleHigh, ...near);
  const low = Math.min(candleLow, ...near);
  const range = high - low || high * 0.01;
  const plotRight = size.width - AXIS_WIDTH;
  const step = plotRight / slots;
  const plotHeight = size.height - PADDING_Y * 2;
  const priceY = (price: number): number => PADDING_Y + ((high - price) / range) * plotHeight;
  const bodyWidth = Math.max(2, Math.min(12, step * 0.64));

  return {
    shapes: visible.map((candle, index) => {
      const top = priceY(Math.max(candle.open, candle.close));
      const bottom = priceY(Math.min(candle.open, candle.close));
      return {
        x: step * (index + 0.5),
        bodyWidth,
        highY: priceY(candle.high),
        lowY: priceY(candle.low),
        bodyY: top,
        bodyHeight: Math.max(1.5, bottom - top),
        rising: candle.close >= candle.open,
      };
    }),
    ticks: Array.from({ length: TICK_COUNT }, (_, index) => {
      const price = high - (range * index) / (TICK_COUNT - 1);
      return { price, y: priceY(price) };
    }),
    plotRight,
    splitX: step * splitAt,
    priceY,
  };
}
