import { useState, type CSSProperties } from 'react';
import type { SimulateStep } from '../../content/steps';
import { formatNumber } from '../../lib/number';
import { Amount, CoinSlider, fitTo, tenge } from '../money';
import type { SceneProps } from '../scene';

export function SimulateScene({ step: { control, vessels, top, line, preset, after }, onReact }: SceneProps<SimulateStep>) {
  const [value, setValue] = useState(control.initial);
  const shown = `${formatNumber(value, 0)}${control.unit}`;

  const move = (next: number): void => {
    setValue(next);
    onReact({ text: after, tone: 'note', mood: next === preset.value ? 'happy' : 'calm', isDone: true });
  };

  return (
    <div className="simulate">
      <div className="vessels" style={fitTo(top)}>
        {vessels.map(({ label, base, per, rate = 0, color }) => {
          const amount = Math.max(0, base * (1 + rate / 100) ** value + per * value);
          return (
            <div key={label} className="vessel" data-color={color}>
              <div className="jar" style={{ '--level': Math.min(1, amount / top) } as CSSProperties}>
                <span className="jar-liquid" />
                <span className="jar-shine" />
                {line && <span className="jar-line" style={{ '--line': line.value / top } as CSSProperties} />}
              </div>
              <p><Amount className="vessel-number" value={amount} /><span>{label}</span></p>
            </div>
          );
        })}
      </div>
      <div className="controls">
        <p className="control-value"><span>{control.label}</span> <strong>{shown}</strong></p>
        <CoinSlider label={control.label} text={shown} value={value} max={control.max} step={control.step} onChange={move} />
        <button type="button" className="button" onClick={() => move(preset.value)}>{preset.label}</button>
      </div>
      {line && <p className="scale-note"><span className="line-key" /> {line.label}: {tenge(line.value)}</p>}
    </div>
  );
}
