export interface FieldSpec {
  key: string;
  label: string;
  unit?: string;
  example: string;
  /** Нижняя граница; strict запрещает и само значение. */
  min: number;
  strict?: boolean;
  max?: number;
  integer?: boolean;
  hint?: string;
}

export interface ResultRow {
  label: string;
  value: string;
}

export interface CalcResult {
  main: ResultRow;
  rows: ResultRow[];
  meaning: string;
  /** Предупреждение о риске, выводится цветом «защиты». */
  warning?: string;
}

export type CalcOutcome = CalcResult | { error: string };

export interface Calculator {
  id: string;
  title: string;
  question: string;
  fields: FieldSpec[];
  assumptions: string[];
  compute: (values: Record<string, number>) => CalcOutcome;
}

/** Сохраняет точные ключи полей внутри compute, наружу отдаёт общий тип. */
export function defineCalculator<const K extends string>(spec: Omit<Calculator, 'fields' | 'compute'> & {
  fields: (FieldSpec & { key: K })[];
  compute: (values: Record<K, number>) => CalcOutcome;
}): Calculator {
  return { ...spec, compute: (values) => spec.compute(values as Record<K, number>) };
}
