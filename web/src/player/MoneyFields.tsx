import type { ReactNode } from 'react';
import { formatNumber, parseNumber, type ParsedNumber } from '../lib/number';

interface MoneyFieldsProps {
  fields: { key: string; label: string; mark: string }[];
  raw: readonly string[];
  presets: { label: string; values: number[] }[];
  isPressed: (preset: number) => boolean;
  onType: (index: number, text: string) => void;
  onPreset: (preset: number, raw: string[]) => void;
  children?: ReactNode;
}

export const parseAll = (raw: readonly string[]): ParsedNumber[] => raw.map((text) => parseNumber(text));

/** Поля расчёта: готовый пример одной кнопкой или свои числа. */
export function MoneyFields({ fields, raw, presets, isPressed, onType, onPreset, children }: MoneyFieldsProps) {
  const parsed = parseAll(raw);
  return (
    <div className="formula-side">
      <div className="presets">
        {presets.map(({ label, values }, preset) => (
          <button key={label} type="button" className="button" aria-pressed={isPressed(preset)}
            onClick={() => onPreset(preset, values.map((value) => formatNumber(value, 0)))}>{label}</button>
        ))}
      </div>
      {fields.map(({ key, label, mark }, index) => (
        <label key={key} className="formula-field">
          <span><b aria-hidden="true" data-index={index - 1}>{mark}</b>{label}</span>
          <input id={`formula-${key}`} inputMode="decimal" autoComplete="off" placeholder="0" value={raw[index]}
            aria-invalid={raw[index]?.trim() ? !parsed[index]?.ok : undefined} onChange={(event) => onType(index, event.target.value)} />
        </label>
      ))}
      {children}
      <p className="scale-note">
        {raw.every((text) => text.trim() !== '') ? 'Числа остаются на этой странице и не сохраняются.' : 'Заполни все поля. Нет такого числа, поставь 0.'}
      </p>
    </div>
  );
}
