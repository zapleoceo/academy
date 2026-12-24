import '../styles/calculator.css';
import { useState } from 'react';
import { CALCULATORS } from '../calc';
import type { CalcOutcome, Calculator, FieldSpec } from '../calc/types';
import { readForm } from '../calc/validate';
import { href } from '../lib/route';
import { MissingPage } from './MissingPage';

interface FieldProps {
  field: FieldSpec;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}

function Field({ field, value, error, onChange }: FieldProps) {
  const id = `field-${field.key}`;
  const described = [field.hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="field">
      <label htmlFor={id}>{field.label}{field.unit && <span className="unit">, {field.unit}</span>}</label>
      {field.hint && <p id={`${id}-hint`} className="hint">{field.hint}</p>}
      <input id={id} type="text" inputMode={field.min < 0 ? 'text' : 'decimal'} autoComplete="off" value={value}
        aria-invalid={Boolean(error)} aria-describedby={described || undefined}
        onChange={(event) => onChange(event.target.value)} />
      {error && <p id={`${id}-error`} className="field-error">{error}</p>}
    </div>
  );
}

function Outcome({ outcome }: { outcome: CalcOutcome | null }) {
  if (!outcome || 'error' in outcome) {
    return <p className="outcome-empty">{outcome?.error ?? 'Исправь отмеченные поля, и расчёт появится здесь.'}</p>;
  }
  return (
    <>
      <p className="outcome-label">{outcome.main.label}</p>
      <p className="outcome-value">{outcome.main.value}</p>
      <dl className="breakdown">
        {outcome.rows.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <p>{outcome.meaning}</p>
      {outcome.warning && <p className="notice">{outcome.warning}</p>}
    </>
  );
}

function CalculatorForm({ calculator }: { calculator: Calculator }) {
  const { title, question, fields, assumptions, compute } = calculator;
  const [raw, setRaw] = useState(() => Object.fromEntries(fields.map((field) => [field.key, field.example])));
  const { values, errors } = readForm(fields, raw);
  return (
    <div className="page">
      <a className="back" href={href.calculators}>Все калькуляторы</a>
      <h1>{title}</h1>
      <p className="lead">{question}</p>
      <div className="calculator">
        <form onSubmit={(event) => event.preventDefault()} noValidate>
          {fields.map((field) => (
            <Field key={field.key} field={field} value={raw[field.key] ?? ''} error={errors[field.key]}
              onChange={(value) => setRaw((current) => ({ ...current, [field.key]: value }))} />
          ))}
        </form>
        <section className="outcome" aria-label="Результат" aria-live="polite">
          <Outcome outcome={values && compute(values)} />
          <p className="disclaimer">Это расчёт примера, а не прогноз.</p>
        </section>
        <section className="assumptions">
          <h2>Что мы допустили</h2>
          <ul>{assumptions.map((line) => <li key={line}>{line}</li>)}</ul>
        </section>
      </div>
    </div>
  );
}

export function CalculatorPage({ id }: { id: string }) {
  const calculator = CALCULATORS.find((item) => item.id === id);
  return calculator ? <CalculatorForm calculator={calculator} /> : <MissingPage />;
}
