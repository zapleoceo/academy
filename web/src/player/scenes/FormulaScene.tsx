import { useState, type CSSProperties } from 'react';
import type { FormulaStep } from '../../content/steps';
import { formatNumber } from '../../lib/number';
import { MoneyFields, parseAll } from '../MoneyFields';
import { Amount, fitTo } from '../money';
import type { Reaction, SceneProps } from '../scene';

const MAX_TILT = 9;

export function FormulaScene({ step, onReact }: SceneProps<FormulaStep>) {
  const { fields, presets, result, isFloored, isEveryPreset, factor, divisor, unit } = step;
  /** Число месяцев: на него умножаем первое поле или делим результат. */
  const period = factor ?? divisor;
  const [months, setMonths] = useState(period?.initial ?? 1);
  const [raw, setRaw] = useState(() => fields.map(() => ''));
  const [seen, setSeen] = useState<readonly number[]>([]);

  const valuesOf = (texts: readonly string[], by: number): number[] =>
    parseAll(texts).map((item, index) => (item.ok ? Math.max(0, item.value) * (factor && index === 0 ? by : 1) : 0));
  const sumOf = (values: number[]): number => fields.reduce((total, { sign }, index) => total + sign * (values[index] ?? 0), 0);

  const values = valuesOf(raw, months);
  const sum = sumOf(values);
  const floored = isFloored ? Math.max(0, sum) : sum;
  // Округляем вверх: иначе к сроку не хватит нескольких тенге.
  const shown = divisor ? Math.ceil(floored / months) : floored;
  const income = values[0] ?? 0;
  const outcome = income - sum;
  const tilt = income + outcome === 0 ? 0 : ((outcome - income) / (income + outcome)) * MAX_TILT;

  const react = (texts: string[], isDone: boolean, by = months): void => {
    if (!parseAll(texts).every((item) => item.ok)) return onReact(null);
    const numbers = valuesOf(texts, by);
    const total = sumOf(numbers);
    const minus = numbers[0] === 0 ? step.minusAtZero ?? step.minus : step.minus;
    const [text, mood]: [string, Reaction['mood']] = total > 0 ? [step.plus, 'happy'] : total === 0 ? [step.zero, 'think'] : [minus, 'wow'];
    onReact({ text: isDone ? text : `${text} Поставь на весы и второй пример.`, tone: 'note', mood, isDone });
  };
  const isEnough = (all: readonly number[]): boolean => !isEveryPreset || all.length === presets.length;

  const type = (index: number, text: string): void => {
    const next = raw.with(index, text);
    setRaw(next);
    react(next, isEnough(seen));
  };

  const pickMonths = (by: number): void => {
    setMonths(by);
    if (raw.every((text) => text.trim() !== '')) react(raw, isEnough(seen), by);
  };

  const load = (preset: number, next: string[]): void => {
    const all = seen.includes(preset) ? seen : [...seen, preset];
    setRaw(next);
    setSeen(all);
    react(next, isEnough(all));
  };

  return (
    <div className="formula">
      <div className="balance" style={{ '--tilt': `${-tilt}deg`, ...fitTo(shown) } as CSSProperties}>
        <div className="balance-beam">
          <div className="pan"><div className="load" data-sign="1" style={{ '--h': weight(income, income, outcome) } as CSSProperties} /><span /></div>
          <div className="pan">
            {fields.slice(1).map(({ key }, index) => (
              <div key={key} className="load" data-index={index} style={{ '--h': weight(values[index + 1] ?? 0, income, outcome) } as CSSProperties} />
            ))}
            <span />
          </div>
        </div>
        <div className="balance-stand" />
        <p className="balance-result">
          <span>{result}</span>{' '}
          {unit ? <strong className="big-number">{formatNumber(shown, 1)}{unit}</strong> : <Amount className="big-number" value={shown} />}
        </p>
      </div>
      <MoneyFields raw={raw} presets={presets} isPressed={(preset) => seen.includes(preset)} onType={type} onPreset={load}
        fields={fields.map(({ key, label, sign }, index) => ({ key, label, mark: index === 0 ? '' : sign > 0 ? '+' : '−' }))}>
        {period && (
          <div className="factor" role="group" aria-label={period.label}>
            <span>{period.label}</span>
            {period.options.map((option) => (
              <button key={option} type="button" className="button" aria-pressed={months === option} onClick={() => pickMonths(option)}>{option}</button>
            ))}
          </div>
        )}
      </MoneyFields>
    </div>
  );
}

/** Высота груза на чаше: самая тяжёлая сторона занимает всю высоту. */
function weight(value: number, income: number, outcome: number): number {
  const heaviest = Math.max(income, outcome);
  return heaviest === 0 ? 0 : value / heaviest;
}
