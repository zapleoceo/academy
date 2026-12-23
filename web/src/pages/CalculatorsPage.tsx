import { CALCULATORS } from '../calc';
import { href } from '../lib/route';

export function CalculatorsPage() {
  return (
    <div className="page narrow">
      <h1>Калькуляторы</h1>
      <p className="lead">Подставь свои числа. Они никуда не отправляются и не сохраняются.</p>
      <ul className="question-list single">
        {CALCULATORS.map(({ id, title, question }) => (
          <li key={id}><a href={href.calculator(id)}><strong>{title}</strong><span>{question}</span></a></li>
        ))}
      </ul>
    </div>
  );
}
