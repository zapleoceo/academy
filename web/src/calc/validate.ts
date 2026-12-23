import { formatNumber, parseNumber } from '../lib/number';
import type { FieldSpec } from './types';

export interface FormReading {
  /** null, пока хотя бы одно поле заполнено неверно. */
  values: Record<string, number> | null;
  errors: Record<string, string>;
}

export function checkField(field: FieldSpec, raw: string): { value: number } | { error: string } {
  const parsed = parseNumber(raw);
  if (!parsed.ok) return { error: parsed.error };
  const { value } = parsed;
  if (field.strict && value <= field.min) return { error: `Нужно число больше ${formatNumber(field.min)}` };
  if (value < field.min) {
    return { error: field.min === 0 ? 'Число не может быть отрицательным' : `Нужно число не меньше ${formatNumber(field.min)}` };
  }
  if (field.max !== undefined && value > field.max) return { error: `Нужно число не больше ${formatNumber(field.max)}` };
  if (field.integer && !Number.isInteger(value)) return { error: 'Нужно целое число' };
  return { value };
}

export function readForm(fields: FieldSpec[], raw: Record<string, string>): FormReading {
  const values: Record<string, number> = {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const checked = checkField(field, raw[field.key] ?? '');
    if ('error' in checked) errors[field.key] = checked.error;
    else values[field.key] = checked.value;
  }
  return { values: Object.keys(errors).length === 0 ? values : null, errors };
}
