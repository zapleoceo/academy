import { useEffect } from 'react';
import { Thing } from '../../art/Thing';
import type { GoalStep } from '../../content/steps';
import type { Notes } from '../../course/deviceState';
import type { SceneProps } from '../scene';

interface GoalSceneProps extends SceneProps<GoalStep> {
  notes: Notes;
  onNotes: (notes: Notes) => void;
}

export function GoalScene({ step: { goals, start }, onReact, notes, onNotes }: GoalSceneProps) {
  const { goal } = notes;
  useEffect(() => {
    if (goal) onReact({ text: `Твоя цель: ${goal.toLowerCase()}. Предложение можно дописать сейчас или позже.`, tone: 'right', mood: 'happy', isDone: true });
  }, [goal, onReact]);
  return (
    <div className="goal">
      <div className="objects">
        {goals.map(({ text, note, thing }) => (
          <button key={text} type="button" className="object" aria-pressed={goal === text} onClick={() => onNotes({ goal: text })}>
            <Thing name={thing} /><strong>{text}</strong><small>{note}</small>
          </button>
        ))}
      </div>
      <label className="banner">
        <span>{start}</span>
        <input id="goal-reason" value={notes.reason ?? ''} maxLength={160} autoComplete="off" placeholder="…" onChange={(event) => onNotes({ reason: event.target.value })} />
      </label>
      <p className="scale-note">Ответ остаётся в этом браузере.</p>
    </div>
  );
}
