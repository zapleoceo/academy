import { useState } from 'react';
import { Artem } from '../../art/Artem';
import { Thing } from '../../art/Thing';
import type { MarkStep } from '../../content/steps';
import type { SceneProps } from '../scene';

export function MarkScene({ step: { items, after }, onReact }: SceneProps<MarkStep>) {
  const [marked, setMarked] = useState<readonly number[]>([]);
  const [isChecked, setChecked] = useState(false);
  const missed = items.filter((item, index) => item.isRight && !marked.includes(index)).length;
  const extra = items.filter((item, index) => !item.isRight && marked.includes(index)).length;
  const isPerfect = missed + extra === 0;

  const toggle = (index: number): void =>
    setMarked((current) => (current.includes(index) ? current.filter((item) => item !== index) : [...current, index]));

  const check = (): void => {
    setChecked(true);
    const verdict = isPerfect ? 'Ты нашёл все строки.' : 'Посмотри на чек: верные строки теперь подписаны.';
    onReact({ text: `${verdict} ${after}`, tone: isPerfect ? 'right' : 'note', mood: isPerfect ? 'happy' : 'think', isDone: true });
  };

  const stamp = (index: number, isRight: boolean): string | null => {
    if (!isChecked) return null;
    if (isRight) return marked.includes(index) ? 'утечка' : 'пропущена';
    return marked.includes(index) ? 'не утечка' : null;
  };

  return (
    <div className="mark">
      <div className="paper">
        <ul>
          {items.map(({ text, note, thing, isRight }, index) => (
            <li key={text}>
              <button type="button" className="paper-row" aria-pressed={marked.includes(index)} aria-disabled={isChecked}
                data-verdict={isChecked ? (isRight ? 'right' : marked.includes(index) ? 'wrong' : undefined) : undefined}
                onClick={() => !isChecked && toggle(index)}>
                <Thing name={thing} />
                <span><strong>{text}</strong><small>{note}</small></span>
                {stamp(index, isRight) && <em>{stamp(index, isRight)}</em>}
              </button>
            </li>
          ))}
        </ul>
        {!isChecked && (
          <button type="button" className="button primary" disabled={marked.length === 0} onClick={check}>
            {marked.length === 0 ? 'Отметь строки маркером' : `Проверить: отмечено ${marked.length}`}
          </button>
        )}
      </div>
      <Artem mood={isChecked ? (isPerfect ? 'happy' : 'think') : marked.length > 1 ? 'wow' : 'calm'} className="mark-artem" />
    </div>
  );
}
