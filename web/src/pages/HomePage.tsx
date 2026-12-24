import { CALCULATORS } from '../calc';
import { findLesson, type CatalogModule } from '../content/catalog';
import { FIRST_LESSON_ID } from '../content/plan';
import type { Progress } from '../content/progress';
import { href } from '../lib/route';
import { FUTURE_LENGTH, generateScenario, HISTORY_LENGTH } from '../sim/scenario';
import { CandleChart } from '../ui/CandleChart';

// Постоянный номер, чтобы главная выглядела одинаково при каждом заходе.
const PREVIEW = generateScenario(18);

function FirstLessonCard({ catalog, progress }: { catalog: CatalogModule[]; progress: Progress }) {
  const lesson = findLesson(catalog, FIRST_LESSON_ID);
  const isDone = Boolean(progress[FIRST_LESSON_ID]);
  const minutes = lesson?.entry?.meta.minutes;
  return (
    <div className="hero-actions">
      <a className="button primary" href={href.lesson(FIRST_LESSON_ID)}>
        {isDone ? 'Повторить первый урок' : 'Начать первый урок'}
      </a>
      <p className="muted">
        {lesson?.title}{minutes ? `, ${minutes} мин` : ''}. {lesson?.status === 'ready' ? 'Без входа.' : 'Урок готовится.'}
      </p>
    </div>
  );
}

export function HomePage({ catalog, progress }: { catalog: CatalogModule[]; progress: Progress }) {
  return (
    <div className="page">
      <section className="hero">
        <div>
          <h1>Сначала понять деньги, потом рисковать ими</h1>
          <p className="lead">Бесплатный курс для новичков: короткие уроки, демо на виртуальных деньгах и калькуляторы.</p>
          <FirstLessonCard catalog={catalog} progress={progress} />
        </div>
        <a className="preview" href={href.demo}>
          <CandleChart candles={PREVIEW.history} slots={HISTORY_LENGTH + FUTURE_LENGTH} splitAt={HISTORY_LENGTH}
            digits={PREVIEW.market.digits} label="Пример учебного графика: прошлое показано, будущее скрыто" />
          <span className="preview-caption"><strong>Купить или продать?</strong> Реши в демо и увидишь, что было дальше.</span>
        </a>
      </section>
      <section className="home-section">
        <h2>Посчитать на своих числах</h2>
        <ul className="question-list">
          {CALCULATORS.map(({ id, title, question }) => (
            <li key={id}><a href={href.calculator(id)}><strong>{question}</strong><span>{title}</span></a></li>
          ))}
        </ul>
      </section>
      <section className="protection">
        <h2>Чего здесь нет</h2>
        <p>Сигналов, обещаний дохода, реальных сделок и пополнения счёта. Если кто-то просит деньги от имени курса, это обман.</p>
      </section>
      <p className="muted home-section"><a href="./privacy.html">Какие данные хранятся</a></p>
    </div>
  );
}
