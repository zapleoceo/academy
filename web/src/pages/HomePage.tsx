import { useState } from 'react';
import { Artem } from '../art/Artem';
import { Thing } from '../art/Thing';
import { CALCULATORS } from '../calc';
import type { CatalogModule } from '../content/catalog';
import { FIRST_LESSON_ID } from '../content/plan';
import type { Course } from '../course/useCourse';
import { plural } from '../lib/number';
import { href } from '../lib/route';
import { CoinPile, tenge } from '../player/money';
import { play } from '../player/sound';
import { DISTRICT_LINES, districtClass } from '../street/districts';
import { Shop } from '../street/Shop';
import { storefrontOf } from '../street/storefronts';

/** Кусочек урока 0.1: одна монета равна 10 000 ₸. */
const ANSWERS = [24_000, 240_000, 120_000].map((sum) => ({ text: tenge(sum), coins: Math.round(sum / 10_000) }));
const RIGHT = 1;

function TryIt() {
  const [picked, setPicked] = useState<number | null>(null);
  const answer = picked === null ? null : ANSWERS[picked];
  const isRight = picked === RIGHT;
  return (
    <span className="try">
      <span className="try-ask">Чат с сигналами стоит {tenge(20_000)} в месяц. Сколько это за год?</span>
      <CoinPile count={answer?.coins ?? 2} slots={30} tone={isRight ? 'real' : 'mine'} />
      <span className="try-options">
        {ANSWERS.map(({ text }, index) => (
          <button key={text} type="button" aria-pressed={picked === index} data-verdict={picked === index ? (isRight ? 'right' : 'wrong') : undefined}
            onClick={() => { setPicked(index); play(index === RIGHT ? 'right' : 'wrong'); }}>{text}</button>
        ))}
      </span>
      <span className="try-reply" role="status">
        {isRight && `Да: ${tenge(20_000)} × 12 = ${tenge(240_000)}. Дальше решим, стоит ли он того.`}
        {picked !== null && !isRight && 'Не совсем. В году 12 месяцев, попробуй ещё.'}
      </span>
    </span>
  );
}

/** Лавка первого урока. Ставню поднимает посетитель, внутри настоящий вопрос из урока. */
function HeroShop() {
  const [isOpen, setOpen] = useState(false);
  return (
    <div className="hero-shop" data-open={isOpen}>
      <Shop id={FIRST_LESSON_ID} shutter={isOpen ? 0 : 0.8} sign="Первый урок" teaser="">
        {isOpen ? <TryIt /> : <img src="./hero-peek.svg" alt="" width="360" height="300" />}
      </Shop>
      {!isOpen && <button type="button" className="hero-lift" onClick={() => { setOpen(true); play('open'); }}>Подними ставню</button>}
    </div>
  );
}

const ABSENT = ['Сигналов', 'Обещаний дохода', 'Реальных сделок', 'Пополнения счёта'];

export function HomePage({ catalog, course }: { catalog: CatalogModule[]; course: Course }) {
  const hasStarted = course.done.length > 0 || course.start !== null || (course.steps[course.current] ?? 0) > 0;
  const lessonCount = catalog.reduce((sum, { lessons }) => sum + lessons.length, 0);
  return (
    <div className="home">
      <section className="hero">
        <div className="hero-text">
          <h1>Сначала понять деньги, потом рисковать ими</h1>
          <p>Бесплатный курс для новичков. Идёшь по улице, заходишь в лавки и в каждой решаешь одну задачу про деньги.</p>
          <div className="actions">
            {hasStarted
              ? <a className="button primary" href={href.lessons}>Вернуться на улицу</a>
              : <a className="button primary" href={href.lesson(FIRST_LESSON_ID)}>Начать первый урок</a>}
            {course.canQualify && <a className="button" href={href.start}>{hasStarted ? 'Проверить себя заново' : 'Подобрать урок по знаниям'}</a>}
          </div>
        </div>
        <div className="hero-street">
          <Artem crop="full" mood="calm" className="hero-artem" />
          <HeroShop />
          <Shop id="1.2" shutter={0.72} className="hero-side" />
          <Shop id="1.3" shutter={0.6} className="hero-side tall" />
        </div>
        <div className="road" aria-hidden="true" />
      </section>

      <section className="quarters" aria-labelledby="quarters-title">
        <h2 id="quarters-title">{lessonCount} уроков, пять кварталов, одна улица</h2>
        <ol>
          {catalog.map(({ id, title, lessons }) => (
            <li key={id} className={districtClass(id)}>
              <a href={href.lessons}>
                <h3>{title}</h3>
                <p>{DISTRICT_LINES[id]}</p>
                <span className="quarter-count">{lessons.length} {plural(lessons.length, 'урок', 'урока', 'уроков')}</span>
                <Shop id={lessons[0]?.id ?? id} shutter={0.45} teaser={storefrontOf(lessons[0]?.id ?? id).teaser} />
              </a>
            </li>
          ))}
        </ol>
      </section>

      <section className="absent">
        <h2>Чего здесь нет</h2>
        <ul>{ABSENT.map((text) => <li key={text}><s>{text}</s></li>)}</ul>
        <p>Если кто-то просит деньги от имени курса, это обман.</p>
      </section>

      <section className="practice">
        <a className="practice-demo" href={href.demo}>
          <Thing name="screen" />
          <span><strong>Купить или продать?</strong> Реши в демо на виртуальных деньгах и увидишь, что было дальше.</span>
        </a>
        <div>
          <h2>Посчитать на своих числах</h2>
          <ul className="question-list">
            {CALCULATORS.map(({ id, title, question }) => (
              <li key={id}><a href={href.calculator(id)}><strong>{question}</strong><span>{title}</span></a></li>
            ))}
          </ul>
        </div>
      </section>
      <p className="home-foot"><a href="./privacy.html">Какие данные хранятся</a></p>
    </div>
  );
}
