import { useState } from 'react';
import { Artem } from '../../art/Artem';
import type { ChoiceStep } from '../../content/steps';
import type { SceneProps } from '../scene';

export function ChoiceScene({ step: { board, options, after }, onReact }: SceneProps<ChoiceStep>) {
  const [chosen, setChosen] = useState<number | null>(null);
  const option = chosen === null ? null : options[chosen];
  const isSolved = option?.isRight ?? false;

  const choose = (index: number): void => {
    const next = options[index];
    if (!next || isSolved) return;
    setChosen(index);
    onReact({
      text: next.isRight ? `${next.reply} ${after}` : `${next.reply} Попробуй другое решение.`,
      tone: next.isRight ? 'right' : 'wrong', mood: next.isRight ? 'happy' : 'sad', isDone: next.isRight,
    });
  };

  return (
    <div className="choice-scene">
      <div className="consequence" data-chosen={chosen !== null}>
        <Artem mood={option?.mood ?? 'think'} />
        <div className="notebook">
          <h2>{board.title}</h2>
          <ul>
            {board.lines.map((text, index) => {
              const isKept = option ? option.keeps.includes(index) : null;
              return (
                <li key={text} data-kept={isKept ?? undefined}>
                  {text}{isKept === false && <span className="visually-hidden"> (пропало)</span>}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="signs">
        {options.map(({ text, isRight }, index) => (
          <button key={text} type="button" className="sign" aria-pressed={chosen === index} aria-disabled={isSolved}
            data-verdict={chosen === index ? (isRight ? 'right' : 'wrong') : undefined} onClick={() => choose(index)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
