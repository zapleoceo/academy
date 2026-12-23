import { useState, type FormEvent } from 'react';
import { MAX_SEED, parseSeed } from '../sim/scenario';

export function SeedForm({ seed, onOpen }: { seed: number; onOpen: (seed: number) => void }) {
  const [raw, setRaw] = useState(String(seed));
  const [hasError, setError] = useState(false);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const parsed = parseSeed(raw);
    setError(parsed === null);
    if (parsed !== null) onOpen(parsed);
  };

  return (
    <form className="seed-form" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="seed">Номер сценария (seed)</label>
        <p id="seed-hint" className="hint">По этому номеру всегда строятся одни и те же свечи. Можно проверить самому.</p>
        <div className="seed-row">
          <input id="seed" inputMode="numeric" autoComplete="off" value={raw} aria-invalid={hasError}
            aria-describedby={hasError ? 'seed-hint seed-error' : 'seed-hint'} onChange={(event) => setRaw(event.target.value)} />
          <button type="submit" className="button">Открыть</button>
        </div>
        {hasError && <p id="seed-error" className="field-error" role="alert">Нужно целое число от 1 до {MAX_SEED}</p>}
      </div>
    </form>
  );
}
