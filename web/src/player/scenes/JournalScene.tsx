import { useState, type FormEvent } from 'react';
import { Thing } from '../../art/Thing';
import type { JournalStep } from '../../content/steps';
import type { Notes } from '../../course/deviceState';
import { parseNumber } from '../../lib/number';
import { Amount, tenge } from '../money';
import type { SceneProps } from '../scene';

interface JournalSceneProps extends SceneProps<JournalStep> {
  notes: Notes;
  onNotes: (notes: Notes) => void;
}

export function JournalScene({ step: { methods }, onReact, notes, onNotes }: JournalSceneProps) {
  const [text, setText] = useState('');
  const [sum, setSum] = useState('');
  const [error, setError] = useState<string | null>(null);
  const entries = notes.journal ?? [];

  const choose = (method: string, note: string): void => {
    onNotes({ method });
    onReact({ text: `${method}. ${note}.`, tone: 'right', mood: 'happy', isDone: true });
  };

  const add = (event: FormEvent): void => {
    event.preventDefault();
    const parsed = parseNumber(sum);
    if (!text.trim()) return setError('Напиши одно слово, например: обед');
    if (!parsed.ok) return setError(parsed.error);
    if (parsed.value <= 0) return setError('Сумма должна быть больше нуля');
    setError(null);
    onNotes({ journal: [...entries, { text: text.trim(), sum: parsed.value }] });
    setText('');
    setSum('');
  };

  return (
    <div className="journal">
      <div className="objects">
        {methods.map((method) => (
          <button key={method.text} type="button" className="object" aria-pressed={notes.method === method.text}
            onClick={() => choose(method.text, method.note)}>
            <Thing name={method.thing} /><strong>{method.text}</strong><small>{method.note}</small>
          </button>
        ))}
      </div>
      <form className="notebook" onSubmit={add} noValidate>
        <h2>Сегодня</h2>
        <ul>{entries.map((entry, index) => <li key={index}><span>{entry.text}</span> <span>{tenge(entry.sum)}</span></li>)}</ul>
        <div className="notebook-fields">
          <label>Что<input id="journal-text" value={text} placeholder="обед" autoComplete="off" onChange={(event) => setText(event.target.value)} /></label>
          <label>Сколько, ₸<input id="journal-sum" value={sum} placeholder="2 500" inputMode="decimal" autoComplete="off" onChange={(event) => setSum(event.target.value)} /></label>
          <button type="submit" className="button">Записать</button>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <p className="notebook-total">Итого <Amount value={entries.reduce((total, entry) => total + entry.sum, 0)} /></p>
        <p className="scale-note">
          Записи остаются в этом браузере.
          {entries.length > 0 && <> <button type="button" className="link-button" onClick={() => onNotes({ journal: [] })}>Стереть</button></>}
        </p>
      </form>
    </div>
  );
}
