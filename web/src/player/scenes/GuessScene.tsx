import { useEffect, useState } from 'react';
import { Thing } from '../../art/Thing';
import type { GuessStep } from '../../content/steps';
import { formatNumber } from '../../lib/number';
import { Amount, CoinPile, CoinSlider, fitTo, tenge } from '../money';
import type { SceneProps } from '../scene';

export function GuessScene({ step, onReact }: SceneProps<GuessStep>) {
  const [guess, setGuess] = useState(step.initial);
  const [isChecked, setChecked] = useState(false);
  const slots = Math.round(step.max / step.coin);
  const shown = (value: number): string => (step.unit ? formatNumber(value, 0) : tenge(value));
  const coins = (value: number): number => Math.round(value / step.coin);

  const check = (): void => {
    const gap = guess - step.answer;
    const isClose = Math.abs(gap) <= step.near;
    setChecked(true);
    onReact({
      text: isClose ? step.close : gap < 0 ? step.less : step.more,
      tone: isClose ? 'right' : 'note', mood: isClose ? 'happy' : 'wow', isDone: true,
    });
  };

  useEffect(() => {
    if (!isChecked) onReact({ text: '', tone: 'note', action: { label: 'Проверить', run: check } });
  }, [guess, isChecked, onReact]);

  return (
    <div className="guess" data-checked={isChecked}>
      <div className="guess-piles" style={fitTo(step.max)}>
        <div className="guess-side">
          <CoinPile count={coins(guess)} slots={slots} tone="mine" />
          <p className="guess-label">{isChecked ? 'Твоя догадка' : step.label}</p>
          <p className="big-number">{shown(guess)}</p>
        </div>
        <div className="guess-side" data-hidden={!isChecked}>
          {isChecked
            ? <><CoinPile count={coins(step.answer)} slots={slots} tone="real" /><p className="guess-label">На самом деле</p><Amount className="big-number" value={step.answer} format={shown} /></>
            : <><Thing name={step.thing} className="guess-thing" /><p className="guess-label">На самом деле</p><p className="big-number" aria-label="пока неизвестно">?</p></>}
        </div>
      </div>
      {!isChecked && (
        <div className="controls">
          <CoinSlider label={step.label} text={shown(guess)} value={guess} max={step.max} step={step.step} onChange={setGuess} />
        </div>
      )}
      <p className="scale-note">1 монета = {shown(step.coin)} {step.unit}</p>
    </div>
  );
}
