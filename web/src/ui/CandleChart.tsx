import { formatNumber } from '../lib/number';
import { layoutChart } from '../sim/chartLayout';
import type { Side } from '../sim/deal';
import type { Candle } from '../sim/scenario';
import { useWidth } from './useWidth';

export interface ChartLevel {
  kind: 'limit' | 'stop';
  price: number;
  /** С какой стороны линии подпись: у лимита и стопа разные, чтобы не слипались. */
  isLabelAbove: boolean;
}

const LEVEL_NAMES = { limit: 'лимит', stop: 'стоп' };

interface CandleChartProps {
  candles: readonly Candle[];
  slots: number;
  splitAt: number;
  digits: number;
  label: string;
  /** Свеча будущего, на которой открыта сделка; −1: на границе прошлого и будущего. */
  entry?: { price: number; side: Side; candle: number } | null;
  /** Закрытие по стопу; обычная сделка закрывается на последней свече и отметки не требует. */
  exit?: { price: number; candle: number } | null;
  levels?: readonly ChartLevel[];
}

export function CandleChart({ candles, slots, splitAt, digits, label, entry, exit, levels = [] }: CandleChartProps) {
  const { ref, width } = useWidth(320);
  // На телефоне график ниже, чтобы кнопки решения были видны без прокрутки.
  const height = width < 480 ? 220 : 300;
  const { shapes, ticks, plotRight, splitX, priceY } = layoutChart(candles, slots, splitAt, { width, height },
    levels.map((level) => level.price));
  const hiddenX = Math.max(splitX, (plotRight / slots) * candles.length);
  const entryY = entry ? priceY(entry.price) : 0;
  const futureX = (candle: number): number => (candle < 0 ? splitX : (plotRight / slots) * (splitAt + candle + 0.5));
  // Отметка закрытия у правого края накрыла бы подпись стопа.
  const isLabelLeft = (kind: ChartLevel['kind']): boolean => kind === 'stop' && Boolean(exit) && futureX(exit?.candle ?? 0) > (splitX + plotRight) / 2;
  return (
    <div ref={ref} className="chart" style={{ height }}>
      <svg width={width} height={height} role="img" aria-label={label}>
        {ticks.map(({ y, price }) => (
          <g key={y}>
            <line className="grid" x1={0} x2={plotRight} y1={y} y2={y} />
            <text className="tick" x={plotRight + 8} y={y + 4}>{formatNumber(price, digits, digits)}</text>
          </g>
        ))}
        {hiddenX < plotRight && <rect className="unknown" x={hiddenX} y={0} width={plotRight - hiddenX} height={height} />}
        {candles.length === splitAt && levels.length === 0 && <text className="unknown-mark" x={(splitX + plotRight) / 2} y={height / 2 + 12}>?</text>}
        {shapes.map((shape, index) => (
          <g key={index} className={shape.rising ? 'candle rising' : 'candle falling'}>
            <line x1={shape.x} x2={shape.x} y1={shape.highY} y2={shape.lowY} />
            <rect x={shape.x - shape.bodyWidth / 2} y={shape.bodyY} width={shape.bodyWidth} height={shape.bodyHeight} />
          </g>
        ))}
        {levels.map(({ kind, price, isLabelAbove }) => (
          <g key={kind} className={`level ${kind}`}>
            <text x={isLabelLeft(kind) ? splitX + 3 : plotRight - 3} y={priceY(price) + (isLabelAbove ? -4 : 12)}
              textAnchor={isLabelLeft(kind) ? 'start' : 'end'}>{LEVEL_NAMES[kind]}</text>
            <line x1={splitX} x2={plotRight} y1={priceY(price)} y2={priceY(price)} />
          </g>
        ))}
        {entry && (
          <g className="entry">
            <line x1={futureX(entry.candle)} x2={exit ? futureX(exit.candle) : plotRight} y1={entryY} y2={entryY} />
            <path d={entry.side === 'buy' ? 'm-5 4 5-8 5 8z' : 'm-5-4 5 8 5-8z'} transform={`translate(${futureX(entry.candle)} ${entryY})`} />
          </g>
        )}
        {exit && <circle className="exit" cx={futureX(exit.candle)} cy={priceY(exit.price)} r={5} />}
      </svg>
    </div>
  );
}
