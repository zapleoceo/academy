import { formatNumber } from '../lib/number';
import { layoutChart } from '../sim/chartLayout';
import type { Side } from '../sim/deal';
import type { Candle } from '../sim/scenario';
import { useWidth } from './useWidth';

interface CandleChartProps {
  candles: readonly Candle[];
  slots: number;
  splitAt: number;
  digits: number;
  label: string;
  entry?: { price: number; side: Side } | null;
}

export function CandleChart({ candles, slots, splitAt, digits, label, entry }: CandleChartProps) {
  const { ref, width } = useWidth(320);
  // На телефоне график ниже, чтобы кнопки решения были видны без прокрутки.
  const height = width < 480 ? 220 : 300;
  const { shapes, ticks, plotRight, splitX, priceY } = layoutChart(candles, slots, splitAt, { width, height });
  const hiddenX = Math.max(splitX, (plotRight / slots) * candles.length);
  const entryY = entry ? priceY(entry.price) : 0;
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
        {candles.length === splitAt && <text className="unknown-mark" x={(splitX + plotRight) / 2} y={height / 2 + 12}>?</text>}
        {shapes.map((shape, index) => (
          <g key={index} className={shape.rising ? 'candle rising' : 'candle falling'}>
            <line x1={shape.x} x2={shape.x} y1={shape.highY} y2={shape.lowY} />
            <rect x={shape.x - shape.bodyWidth / 2} y={shape.bodyY} width={shape.bodyWidth} height={shape.bodyHeight} />
          </g>
        ))}
        {entry && (
          <g className="entry">
            <line x1={splitX} x2={plotRight} y1={entryY} y2={entryY} />
            <path d={entry.side === 'buy' ? 'm-5 4 5-8 5 8z' : 'm-5-4 5 8 5-8z'} transform={`translate(${splitX} ${entryY})`} />
          </g>
        )}
      </svg>
    </div>
  );
}
