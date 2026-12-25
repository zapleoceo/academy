import type { CSSProperties } from 'react';
import { formatNumber } from '../lib/number';
import { useCount } from './useCount';

const NBSP = '\u00a0';
export const tenge = (value: number): string => `${formatNumber(value, 0)}${NBSP}₸`;

/** Длина самой большой суммы на экране: по ней стили подбирают размер, чтобы число влезло в свою колонку. */
export const fitTo = (...sums: number[]): CSSProperties =>
  ({ '--chars': Math.max(...sums.map((sum) => tenge(sum).length)) }) as CSSProperties;

export function Amount({ value, className, format = tenge }: { value: number; className?: string; format?: (value: number) => string }) {
  return <span className={className}>{format(useCount(value))}</span>;
}

const PER_COLUMN = 10;

/** Столбики монет: деньги видно, а не только написано. */
export function CoinPile({ count, slots, tone }: { count: number; slots: number; tone: 'mine' | 'real' }) {
  const columns = Math.ceil(slots / PER_COLUMN);
  return (
    <span className="coins" data-tone={tone} aria-hidden="true" style={{ '--columns': columns } as CSSProperties}>
      {Array.from({ length: columns }, (_, column) => (
        <span key={column} className="coins-column">
          {Array.from({ length: Math.min(PER_COLUMN, Math.max(0, count - column * PER_COLUMN)) }, (_, coin) => (
            <span key={coin} className="coin" style={{ '--delay': `${column * 60 + coin * 25}ms` } as CSSProperties} />
          ))}
        </span>
      ))}
    </span>
  );
}

interface CoinSliderProps {
  label: string;
  text: string;
  value: number;
  max: number;
  step: number;
  isDisabled?: boolean;
  onChange: (value: number) => void;
}

/** Обычный ползунок с монетой вместо кружка: клавиатура и программа чтения работают сами. */
export function CoinSlider({ label, text, value, max, step, isDisabled = false, onChange }: CoinSliderProps) {
  return (
    <input className="coin-slider" type="range" min={0} max={max} step={step} value={value} disabled={isDisabled}
      aria-label={label} aria-valuetext={text} style={{ '--at': `${(value / max) * 100}%` } as CSSProperties}
      onChange={(event) => onChange(Number(event.target.value))} />
  );
}
