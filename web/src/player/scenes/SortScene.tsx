import { useRef, useState, type CSSProperties } from 'react';
import { Thing } from '../../art/Thing';
import type { SortStep } from '../../content/steps';
import { Amount, tenge } from '../money';
import type { SceneProps } from '../scene';

const FLIGHT_MS = 420;

export function SortScene({ step: { bins, items, after }, onReact }: SceneProps<SortStep>) {
  const [placed, setPlaced] = useState(0);
  const [wrongBin, setWrongBin] = useState<number | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const isFlying = useRef(false);
  const item = items[placed];
  const hasAmounts = items.some(({ amount }) => amount !== undefined);

  const land = (): void => {
    isFlying.current = false;
    setPlaced(placed + 1);
    if (placed + 1 === items.length) onReact({ text: after, tone: 'right', mood: 'happy', isDone: true });
  };

  const put = (bin: number, target: HTMLElement): void => {
    if (!item || isFlying.current) return;
    if (bin !== item.bin) {
      setWrongBin(bin);
      onReact({ text: `«${item.text}»: сюда не подходит. Попробуй другое место.`, tone: 'wrong', mood: 'think' });
      return;
    }
    setWrongBin(null);
    onReact({ text: `«${item.text}» на месте.`, tone: 'right', mood: 'happy' });
    const from = card.current;
    if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return land();
    isFlying.current = true;
    const start = from.getBoundingClientRect();
    const end = target.getBoundingClientRect();
    const x = end.left + end.width / 2 - (start.left + start.width / 2);
    const y = end.top + end.height / 2 - (start.top + start.height / 2);
    from.animate([
      { transform: 'none' },
      { transform: `translate(${x / 2}px, ${Math.min(y / 2, 0) - 50}px) scale(.8) rotate(6deg)`, offset: 0.45 },
      { transform: `translate(${x}px, ${y}px) scale(.25) rotate(14deg)`, opacity: 0.7 },
    ], { duration: FLIGHT_MS, easing: 'ease-in' }).finished.then(land, land);
  };

  return (
    <div className="sort" data-size={bins.length > 4 ? 'many' : bins.length > 2 ? 'few' : 'pair'}>
      <div className="sort-top">
        {item ? (
          <div className="sort-card" ref={card} key={placed}>
            <Thing name={item.thing} />
            <strong>{item.text}</strong>
            {item.amount !== undefined && <span className="sort-amount">{tenge(item.amount)}</span>}
          </div>
        ) : <p className="sort-finished">Всё разложено</p>}
        <p className="scale-note">{Math.min(placed + 1, items.length)} из {items.length}</p>
      </div>
      <div className="bins" style={{ '--bins': bins.length } as CSSProperties}>
        {bins.map((title, index) => {
          const inside = items.slice(0, placed).filter(({ bin }) => bin === index);
          return (
            <button key={title} type="button" className="bin" data-wrong={wrongBin === index} aria-disabled={!item}
              onClick={(event) => put(index, event.currentTarget)}>
              <span className="bin-content" aria-hidden="true">{inside.map(({ thing, text }) => <Thing key={text} name={thing} />)}</span>
              <span className="bin-front">
                <strong>{title}</strong>
                {hasAmounts && <Amount value={inside.reduce((sum, { amount = 0 }) => sum + amount, 0)} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
