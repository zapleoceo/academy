import '../styles/player.css';
import '../styles/quest.css';
import { useEffect, useRef, useState } from 'react';
import { Artem } from '../art/Artem';
import type { Mood } from '../art/moods';
import { findLesson, type CatalogModule } from '../content/catalog';
import { frontier, spareLesson } from '../course/access';
import {
  CRITERIA_VERSION, laterLesson, nextQuestion, shuffled, startLesson, TOPICS, type TopicResults, type Verdict,
} from '../course/qualification';
import type { Course } from '../course/useCourse';
import { href } from '../lib/route';
import { Host } from '../player/Host';
import { play } from '../player/sound';
import { districtClass, moduleOf } from '../street/districts';
import { Shop } from '../street/Shop';
import { storefrontOf } from '../street/storefronts';

const HELLO = 'Подберём урок за несколько вопросов. Можно ответить «Не знаю» или пропустить подбор.';

const UNKNOWN = 'Не знаю';

/** Десять маленьких лавок: по одной на тему. Знакомая тема поднимает ставню. */
function TopicStreet({ results, active }: { results: TopicResults; active: string | null }) {
  const at = TOPICS.findIndex(({ id }) => id === active);
  const known = TOPICS.filter(({ id }) => results[id]?.verdict === 'yes').length;
  return (
    <div className="topic-street">
      <p className="visually-hidden">Знакомых тем: {known} из {TOPICS.length}</p>
      <ol aria-hidden="true">
        {TOPICS.map(({ id }, index) => (
          <li key={id} className={districtClass(moduleOf(id))} data-verdict={results[id]?.verdict} data-active={index === at}>
            <span className="mini-shop"><i /></span>
            {index === at && <Artem crop="full" className="topic-artem" />}
          </li>
        ))}
      </ol>
      <div className="road" />
    </div>
  );
}

function Outcome({ course, catalog, onAgain }: { course: Course; catalog: CatalogModule[]; onAgain: () => void }) {
  const picked = startLesson(course.topics);
  const id = course.current;
  const isPicked = id === picked;
  const allKnown = TOPICS.every((topic) => course.topics[topic.id]?.verdict === 'yes');
  const canOpenPicked = !isPicked && course.access(picked) !== 'locked' && findLesson(catalog, picked)?.status === 'ready';
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, []);
  const isReady = findLesson(catalog, id)?.status === 'ready';
  const spare = isReady ? null : spareLesson(catalog, course, course.progress);
  return (
    <div className="outcome-scene">
      <div className="outcome-shop">
        <Shop id={id} shutter={isReady ? 0 : 0.5} isOpening />
        <Artem crop="full" mood="happy" />
      </div>
      <div>
        <h1 ref={title} tabIndex={-1}>{storefrontOf(id).sign}</h1>
        <p className="lead">
          {allKnown
            ? `Тебе знакомы все ${TOPICS.length} тем. Следующий шаг по программе — урок ${id}.`
            : isPicked
              ? 'С этой темой стоит разобраться в первую очередь. Предыдущие уроки тоже доступны.'
              : `По ответам стоит разобрать урок ${picked}. Твой прогресс сохранён, можно продолжить с урока ${id}.`}
          {!isReady && ' Урок в ней ещё собирают, пройти его пока нельзя.'}
        </p>
        <div className="actions">
          {isReady && <a className="button primary" href={href.lesson(id)}>Открыть урок {id}</a>}
          {canOpenPicked && <a className="button" href={href.lesson(picked)}>Разобрать урок {picked}</a>}
          {spare && <a className="button primary" href={href.lesson(spare.id)}>Пока пройти урок {spare.id}</a>}
          <a className="button" href={href.lessons}>Посмотреть улицу</a>
        </div>
        <details className="answers">
          <summary>Что ты ответил</summary>
          <ul>
            {TOPICS.flatMap(({ id: topic, title }) => {
              const answer = course.topics[topic];
              return answer ? [<li key={topic}><strong>{title}:</strong> {answer.by}. {answer.verdict === 'yes' ? 'Знаешь.' : 'Разберём в уроке.'}</li>] : [];
            })}
          </ul>
          <button type="button" className="link-button" onClick={onAgain}>Ответить заново</button>
        </details>
      </div>
    </div>
  );
}

export function QualificationPage({ course, catalog }: { course: Course; catalog: CatalogModule[] }) {
  const { topics, saveTopics, finishQualification } = course;
  const question = nextQuestion(topics);
  const [mood, setMood] = useState<Mood>('calm');
  const heading = useRef<HTMLHeadingElement>(null);
  const hasAnswered = useRef(false);
  const key = question ? `${question.topic.id}${question.isControl}` : 'done';

  useEffect(() => {
    if (hasAnswered.current) heading.current?.focus({ preventScroll: true });
  }, [key]);

  if (!course.canQualify) {
    return (
      <div className="quest district-0"><div className="quest-stage">
        <Host say="В учётной записи уроки открываются по порядку. Зачёты сохраняются, а номер шага внутри урока остаётся в этом браузере." mood="calm" />
        <div className="quest-question">
          <h1>Твой следующий урок: {storefrontOf(course.current).sign}</h1>
          <div className="actions"><a className="button primary" href={href.lesson(course.current)}>Открыть урок {course.current}</a></div>
        </div>
      </div></div>
    );
  }

  const answer = (text: string, verdict: Verdict): void => {
    if (!question) return;
    hasAnswered.current = true;
    const next: TopicResults = {
      ...topics,
      [question.topic.id]: {
        verdict, by: text, source: 'quick', criteria: CRITERIA_VERSION, at: new Date().toISOString(),
        ...(question.isControl && { isControl: true }),
      },
    };
    setMood(verdict === 'yes' ? 'happy' : 'calm');
    play(verdict === 'yes' ? 'right' : 'wrong');
    if (nextQuestion(next)) saveTopics(next);
    else finishQualification(next);
  };

  const skip = (): void => {
    finishQualification({});
    window.location.hash = href.lessons;
  };

  const count = Object.keys(topics).length;
  const suggested = frontier(laterLesson(course.start, startLesson({})), course.done);
  const skipTarget = course.open.includes(suggested) ? suggested : course.current;
  return (
    <div className={`quest ${districtClass(question ? moduleOf(question.topic.id) : '0')}`}>
      {question ? (
        <div className="quest-stage">
          <Host say={count === 0 ? HELLO : question.isControl ? 'Проверю ещё раз одну тему: вдруг это была случайная оговорка.' : 'Отвечай как думаешь. Правильный ответ разберём в уроке.'} mood={mood} />
          <div className="quest-question" key={key}>
            <p className="quest-topic">{question.isControl ? 'Ещё раз про тему' : `Вопрос ${count + 1}`}: {question.topic.title}</p>
            <h1 ref={heading} tabIndex={-1}>{question.ask}</h1>
            <div className="signs">
              {shuffled(question.options, question.topic.id + question.isControl).map((option) => (
                <button key={option} type="button" className="sign" onClick={() => answer(option, option === question.options[0] ? 'yes' : 'no')}>{option}</button>
              ))}
              <button type="button" className="sign quiet" onClick={() => answer(UNKNOWN, 'no')}>{UNKNOWN}</button>
            </div>
            <button type="button" className="link-button" onClick={skip}>Пропустить и перейти к {skipTarget}</button>
          </div>
        </div>
      ) : <Outcome course={course} catalog={catalog} onAgain={() => saveTopics({})} />}
      <TopicStreet results={topics} active={question?.topic.id ?? null} />
      <p className="quest-urgent"><strong>Деньги уходят прямо сейчас?</strong> Останови платёж и сам позвони в банк по номеру с карты.</p>
    </div>
  );
}
