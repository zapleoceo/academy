import { useState, type CSSProperties } from 'react';
import type { OrderStep } from '../../content/steps';
import { districtClass } from '../../street/districts';
import type { SceneProps } from '../scene';

/** Порядок на экране не должен совпадать с верным и меняться между показами. */
const mixed = (count: number): number[] => {
  const all = Array.from({ length: count }, (_, index) => index);
  return [...all.filter((index) => index % 2 === 1), ...all.filter((index) => index % 2 === 0).reverse()];
};

export function OrderScene({ step: { items, wrong, after }, onReact }: SceneProps<OrderStep>) {
  const [built, setBuilt] = useState(0);
  const [mistake, setMistake] = useState<number | null>(null);

  const build = (index: number): void => {
    if (index < built) return;
    if (index !== built) {
      setMistake(index);
      onReact({ text: wrong, tone: 'wrong', mood: 'think' });
      return;
    }
    setMistake(null);
    setBuilt(built + 1);
    const isDone = built + 1 === items.length;
    onReact(isDone
      ? { text: after, tone: 'right', mood: 'happy', isDone }
      : { text: `«${items[index]?.text}» на месте. Что дальше?`, tone: 'right', mood: 'happy' });
  };

  return (
    <div className="order" style={{ '--count': items.length, '--columns': items.length > 5 ? 3 : items.length } as CSSProperties}>
      <ol className="plots">
        {items.map(({ text, module }, index) => (
          <li key={text} className={`plot ${districtClass(module)}`} data-built={index < built}>
            {index < built ? <span className="plot-house"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 100 50 4 100 100Z" /></svg><strong>{text}</strong></span> : <span className="plot-empty">{index + 1}</span>}
          </li>
        ))}
      </ol>
      <div className="chips">
        {mixed(items.length).map((index) => {
          const item = items[index];
          return item && (
            <button key={item.text} type="button" className="sign" aria-disabled={index < built} data-used={index < built}
              data-verdict={mistake === index ? 'wrong' : undefined} onClick={() => build(index)}>
              <strong>{item.text}</strong><small>{item.note}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}
