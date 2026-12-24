import { useState, type CSSProperties } from 'react';
import type { PieStep } from '../../content/steps';
import { formatNumber } from '../../lib/number';
import { Amount, tenge } from '../money';
import type { SceneProps } from '../scene';

/** Круг дохода: выбираешь правило, и куски меняются на глазах. */
export function PieScene({ step: { total, parts, variants, after }, onReact }: SceneProps<PieStep>) {
  const [chosen, setChosen] = useState(0);
  const [seen, setSeen] = useState<readonly number[]>([]);
  const values = variants[chosen]?.values ?? [];
  const sum = values.reduce((acc, value) => acc + value, 0);

  const show = (index: number): void => {
    const all = seen.includes(index) ? seen : [...seen, index];
    const isDone = all.length === variants.length;
    setChosen(index);
    setSeen(all);
    onReact({
      text: `${variants[index]?.reply} ${isDone ? after : 'Посмотри и остальные варианты.'}`,
      tone: 'note', mood: isDone ? 'happy' : 'calm', isDone,
    });
  };

  let start = 0;
  return (
    <div className="pie-scene">
      <div className="pie">
        <svg viewBox="-60 -60 120 120" aria-hidden="true">
          <circle r="55" className="pie-edge" />
          {values.map((value, index) => {
            const share = (value / sum) * 100;
            const offset = -start;
            start += share;
            return <circle key={parts[index]} r="42" pathLength="100" className="pie-part" data-part={index}
              style={{ strokeDasharray: `${Math.max(0, share - 0.9)} 100`, strokeDashoffset: offset } as CSSProperties} />;
          })}
        </svg>
        <p><strong>{tenge(sum)}</strong><span>{total}</span></p>
      </div>
      <div className="pie-side">
        <div className="presets">
          {variants.map(({ label }, index) => (
            <button key={label} type="button" className="button" aria-pressed={seen.includes(index) && chosen === index} data-seen={seen.includes(index)} onClick={() => show(index)}>{label}</button>
          ))}
        </div>
        <dl className="pie-legend">
          {parts.map((part, index) => (
            <div key={part}>
              <dt><i data-part={index} />{part}</dt>
              <dd><Amount value={values[index] ?? 0} /> <small>{formatNumber(((values[index] ?? 0) / sum) * 100, 0)}%</small></dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
