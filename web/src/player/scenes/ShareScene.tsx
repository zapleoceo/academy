import { useState, type CSSProperties } from 'react';
import type { ShareStep } from '../../content/steps';
import { formatNumber } from '../../lib/number';
import { MoneyFields, parseAll } from '../MoneyFields';
import { Amount, fitTo } from '../money';
import type { SceneProps } from '../scene';

/** Два дохода и общие расходы: каждый платит ту же долю, какую приносит. */
export function ShareScene({ step: { people, fields, presets, after, tooMuch }, onReact }: SceneProps<ShareStep>) {
  const [raw, setRaw] = useState(() => fields.map(() => ''));
  const [loaded, setLoaded] = useState<number | null>(null);
  const [first = 0, second = 0, common = 0] = parseAll(raw).map((item) => (item.ok ? Math.max(0, item.value) : 0));
  const income = first + second;
  const part = income === 0 ? 0.5 : first / income;
  const payments = income === 0 ? [0, 0] : [common * part, common * (1 - part)];

  const fill = (next: string[], preset: number | null): void => {
    setRaw(next);
    setLoaded(preset);
    const numbers = parseAll(next).map((item) => (item.ok && item.value >= 0 ? item.value : null));
    const [mine = null, theirs = null, spent = null] = numbers;
    if (mine === null || theirs === null || spent === null || mine + theirs === 0) return onReact(null);
    const isTooMuch = spent > mine + theirs;
    onReact({ text: isTooMuch ? tooMuch : after, tone: 'note', mood: isTooMuch ? 'think' : 'happy', isDone: true });
  };

  return (
    <div className="formula">
      <div className="share" style={fitTo(common, income)}>
        <div className="share-bar" aria-hidden="true" style={{ '--part': part } as CSSProperties}><i /><i /></div>
        {people.map((person, index) => (
          <p key={person} data-part={index}>
            <span>{person}: {income === 0 ? 0 : formatNumber((index === 0 ? part : 1 - part) * 100, 0)}% расходов</span>
            <Amount className="big-number" value={Math.round(payments[index] ?? 0)} />
            <small>себе остаётся <Amount value={Math.round((index === 0 ? first : second) - (payments[index] ?? 0))} /></small>
          </p>
        ))}
      </div>
      <MoneyFields raw={raw} presets={presets} isPressed={(preset) => loaded === preset}
        fields={fields.map((label, index) => ({ key: `share-${index}`, label, mark: '' }))}
        onType={(index, text) => fill(raw.with(index, text), null)} onPreset={(preset, next) => fill(next, preset)} />
    </div>
  );
}
