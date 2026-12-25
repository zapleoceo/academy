import { useState, type CSSProperties } from 'react';
import type { FormulaStep } from '../../content/steps';
import { formatNumber, parseNumber } from '../../lib/number';
import { Amount, fitTo } from '../money';
import type { Reaction, SceneProps } from '../scene';

const MAX_TILT = 9;

export function FormulaScene({ step, onReact }: SceneProps<FormulaStep>) {
  const { fields, presets, result, isFloored, isEveryPreset, factor } = step;
  const [times, setTimes] = useState(factor?.initial ?? 1);
  const [raw, setRaw] = useState(() => fields.map(() => ''));
  const [seen, setSeen] = useState<readonly number[]>([]);
  const parsed = raw.map((text) => parseNumber(text));
  const values = parsed.map((item, index) => (item.ok ? Math.max(0, item.value) * (index === 0 ? times : 1) : 0));
  const sum = fields.reduce((total, { sign }, index) => total + sign * (values[index] ?? 0), 0);
  const shown = isFloored ? Math.max(0, sum) : sum;
  const income = values[0] ?? 0;
  const outcome = income - sum;
  const isFilled = raw.every((text) => text.trim() !== '');
  const tilt = income + outcome === 0 ? 0 : ((outcome - income) / (income + outcome)) * MAX_TILT;

  const react = (next: string[], isDone: boolean, by = times): void => {
    const numbers = next.map((text) => parseNumber(text));
    if (!numbers.every((item) => item.ok)) return onReact(null);
    const total = fields.reduce((acc, { sign }, index) => acc + sign * (numbers[index]?.ok ? numbers[index].value : 0) * (index === 0 ? by : 1), 0);
    const [text, mood]: [string, Reaction['mood']] = total > 0 ? [step.plus, 'happy'] : total === 0 ? [step.zero, 'think'] : [step.minus, 'wow'];
    onReact({ text: isDone ? text : `${text} Поставь на весы и второй пример.`, tone: 'note', mood, isDone });
  };

  const type = (index: number, text: string): void => {
    const next = raw.with(index, text);
    setRaw(next);
    react(next, !isEveryPreset || seen.length === presets.length);
  };

  const multiply = (by: number): void => {
    setTimes(by);
    if (isFilled) react(raw, !isEveryPreset || seen.length === presets.length, by);
  };

  const load = (index: number, numbers: number[]): void => {
    const next = numbers.map((value) => formatNumber(value, 0));
    const all = seen.includes(index) ? seen : [...seen, index];
    setRaw(next);
    setSeen(all);
    react(next, !isEveryPreset || all.length === presets.length);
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
        <p className="balance-result"><span>{result}</span> <Amount className="big-number" value={shown} /></p>
      </div>
      <div className="formula-side">
        <div className="presets">
          {presets.map(({ label, values: numbers }, index) => (
            <button key={label} type="button" className="button" aria-pressed={seen.includes(index)} onClick={() => load(index, numbers)}>{label}</button>
          ))}
        </div>
        {fields.map(({ key, label, sign }, index) => {
          const error = raw[index]?.trim() ? parsed[index] : null;
          return (
            <label key={key} className="formula-field">
              <span><b aria-hidden="true" data-index={index - 1}>{index === 0 ? '' : sign > 0 ? '+' : '−'}</b>{label}</span>
              <input id={`formula-${key}`} inputMode="decimal" autoComplete="off" placeholder="0" value={raw[index]}
                aria-invalid={error ? !error.ok : undefined} onChange={(event) => type(index, event.target.value)} />
            </label>
          );
        })}
        {factor && (
          <div className="factor" role="group" aria-label={factor.label}>
            <span>{factor.label}</span>
            {factor.options.map((option) => (
              <button key={option} type="button" className="button" aria-pressed={times === option} onClick={() => multiply(option)}>{option}</button>
            ))}
          </div>
        )}
        <p className="scale-note">{isFilled ? 'Числа остаются на этой странице и не сохраняются.' : 'Заполни все поля. Нет такой суммы, поставь 0.'}</p>
      </div>
    </div>
  );
}

/** Высота груза на чаше: самая тяжёлая сторона занимает всю высоту. */
function weight(value: number, income: number, outcome: number): number {
  const heaviest = Math.max(income, outcome);
  return heaviest === 0 ? 0 : value / heaviest;
}
