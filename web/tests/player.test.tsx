import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { readLessons, readQuiz } from '../content-plugin/plugin';
import { parseSteps, readSteps, stepIds } from '../content-plugin/steps';
import { buildCatalog } from '../src/content/catalog';
import { lessonAccess, LESSON_IDS } from '../src/course/access';
import { formatMoney, formatSigned } from '../src/lib/number';
import { href } from '../src/lib/route';
import { marketOrder, runOrder } from '../src/sim/order';
import { generateScenario } from '../src/sim/scenario';
import { OrderReport } from '../src/ui/OrderReport';
import { TOPICS, type TopicResults } from '../src/course/qualification';
import type { Course } from '../src/course/useCourse';
import { QualificationPage } from '../src/pages/QualificationPage';
import { LessonsPage } from '../src/pages/LessonsPage';
import { FinishScene } from '../src/player/scenes/FinishScene';
import { LessonHelp } from '../src/player/LessonHelp';
import { lessonHint } from '../src/player/lessonHint';
import { guessFeedback } from '../src/player/scenes/GuessScene';
import { reminderFile } from '../src/player/reminder';
import { pictureOf, STOREFRONTS } from '../src/street/storefronts';

const CONTENT = join(import.meta.dirname, '../../content');
const FINISH = '{"kind":"finish","title":"т","say":"т","facts":[]}';
const CHECK = '{"kind":"check","title":"т","say":"т"}';

describe('шаги уроков', () => {
  it('все двадцать шесть уроков интерактивные, у каждого есть вопросы', () => {
    expect(stepIds(CONTENT).sort()).toEqual(['0.1', '0.2', '0.3', '1.1', '1.2', '1.3', '1.4', '1.5', '1.6', '2.1', '2.2', '2.3', '2.4', '2.5', '2.6', '6.1', '6.2', '6.3', '6.4', '6.5', '6.6', '7.1', '7.2', '7.3', '7.4', '7.5']);
    for (const id of stepIds(CONTENT)) {
      expect(readSteps(CONTENT, id).length).toBeGreaterThanOrEqual(6);
      expect(readQuiz(CONTENT, id)).toHaveLength(3);
    }
  });

  it('ошибка в файле шагов останавливает сборку', () => {
    expect(() => parseSteps('{"steps":[]}', 'x')).toThrow('непустой список');
    expect(() => parseSteps(`{"steps":[{"kind":"dance","title":"т","say":"т"},${CHECK},${FINISH}]}`, 'x')).toThrow('неизвестный вид');
    expect(() => parseSteps(`{"steps":[${FINISH},${CHECK}]}`, 'x')).toThrow('последние два шага');
    const pie = (values: number[]) => `{"steps":[{"kind":"pie","title":"т","say":"т","parts":["а","б"],"variants":[{"values":[1,2]},{"values":${JSON.stringify(values)}}]},${CHECK},${FINISH}]}`;
    expect(() => parseSteps(pie([1, 3]), 'x')).toThrow('разный доход');
    expect(() => parseSteps(pie([3]), 'x')).toThrow('для каждой части');
  });

  it('у последовательностей в «Разложи» каждое место существует, ответ «Угадай» помещается на шкалу', () => {
    for (const id of stepIds(CONTENT)) {
      for (const step of readSteps(CONTENT, id)) {
        if (step.kind === 'guess') expect(step.answer).toBeLessThanOrEqual(step.max);
        if (step.kind === 'simulate') expect(Math.max(...step.vessels.map(({ base, per }) => Math.max(base, base + per * step.control.max)))).toBeLessThanOrEqual(step.top);
      }
    }
  });
});

describe('подсказки из курса', () => {
  it('каждый шаг во всех уроках имеет текст без подключения модели', () => {
    const kinds = new Set<string>();
    for (const id of stepIds(CONTENT)) {
      for (const step of readSteps(CONTENT, id)) {
        kinds.add(step.kind);
        const text = lessonHint(step);
        expect(text.trim().length).toBeGreaterThan(10);
        expect(text).not.toMatch(/undefined|\[object Object\]/);
        const html = renderToStaticMarkup(<LessonHelp lessonId={id} step={step} reaction={null} />);
        expect(html).toContain('AI-наставник пока не подключён');
        expect(html).not.toContain('Где ошибка');
      }
    }
    expect(kinds.size).toBe(13);
  });

  it('разбор опирается на уже полученное объяснение ошибки', () => {
    const step = readSteps(CONTENT, '0.1').find((item) => item.kind === 'check');
    if (!step) throw new Error('Нет проверки');
    const html = renderToStaticMarkup(<LessonHelp lessonId="0.1" step={step}
      reaction={{ text: 'Разбор выбранного ответа', tone: 'wrong' }} />);
    expect(html).toContain('Где ошибка');
    expect(html).toContain('Разбор выбранного ответа');
  });
});

describe('оценка догадки', () => {
  const first = readSteps(CONTENT, '0.1')[0];
  if (first?.kind !== 'guess') throw new Error('Вступительный шаг изменился');

  it('засчитывает как точный только верный расчёт', () => {
    expect(guessFeedback(first, 240000)).toMatchObject({ text: first.close, tone: 'right', isDone: true });
    expect(guessFeedback(first, 220000)).toMatchObject({ text: `Близко. ${first.less}`, tone: 'note' });
    expect(guessFeedback(first, 260000)).toMatchObject({ text: `Близко. ${first.more}`, tone: 'note' });
    expect(guessFeedback(first, 210000).text).toBe(first.less);
    expect(guessFeedback(first, 270000).text).toBe(first.more);
  });

  it('не называет точное совпадение приблизительным в других уроках', () => {
    for (const id of stepIds(CONTENT)) {
      for (const step of readSteps(CONTENT, id)) {
        if (step.kind !== 'guess') continue;
        expect(guessFeedback(step, step.answer).text).not.toMatch(/^Почти точно/);
      }
    }
  });
});

describe('улица', () => {
  const catalog = buildCatalog(readLessons(CONTENT).map(({ meta }) => ({ meta, load: null })), []);

  it('подбор честно объясняет результат и сохраняет доступ при повторном выборе', () => {
    const available = buildCatalog(readLessons(CONTENT).map(({ meta }) => ({
      meta, load: async () => ({ body: '', quiz: [], image: null }),
    })));
    const answers = (known: boolean): TopicResults => Object.fromEntries(
      TOPICS.slice(0, known ? TOPICS.length : 2).map(({ id }) => [id, {
        verdict: known ? 'yes' : 'no', by: 'Ответ', source: 'quick', criteria: 1, at: '2026-12-30',
      }]),
    );
    const render = (topics: TopicResults, start: string | null) => {
      const course: Course = {
        topics, start, current: start ?? '0.1', done: [], open: LESSON_IDS, steps: {}, notes: {}, placed: {}, progress: {},
        access: () => 'review', canQualify: true, saveResult: async () => {}, saveStep() {}, saveNotes() {},
        saveTopics() {}, finishQualification() {},
      };
      return renderToStaticMarkup(<QualificationPage course={course} catalog={available} />);
    };
    expect(render({}, null)).toContain('Пропустить и перейти к 0.2');
    expect(render({}, '7.3')).toContain('Пропустить и перейти к 7.3');
    expect(render(answers(true), '7.3')).toContain('Тебе знакомы все 10 тем');
    const second = render(answers(false), '7.3');
    expect(second).toContain('Открыть урок 7.3');
    expect(second).toContain('Разобрать урок 0.2');
  });

  it('у каждого урока своя лавка и картинка', () => {
    expect(Object.keys(STOREFRONTS).sort()).toEqual([...LESSON_IDS].sort());
    for (const id of LESSON_IDS) expect(pictureOf(id), id).toBeTruthy();
  });

  it('честно помечает неготовый урок и не обещает прохождения', () => {
    const done = ['0.1', '0.2', '0.3', '1.1'];
    const open = [...done, '1.2'];
    const html = renderToStaticMarkup(
      <LessonsPage catalog={catalog} progress={{}} scenes={new Set(done)}
        course={{ current: '1.2', steps: {}, access: (id) => lessonAccess(id, open, done, '1.2') }} />,
    );
    expect(html).toContain('пройти его пока нельзя');
    expect(html).toContain('Готовим урок');
    expect(html).toContain('Откроется после 1.2');
    expect(html).not.toContain('Войти в урок 1.2');
  });
});

it('последний урок модуля называет открытый итоговый тест', () => {
  const finish = (testModule: string | null) => renderToStaticMarkup(
    <FinishScene step={{ kind: 'finish', title: 'т', say: 'т', facts: [] }} lessonId="1.6" nextId="2.1" isNextReady testModule={testModule} notes={{}} />);
  expect(finish('1')).toContain('Открылся итоговый тест модуля 1');
  expect(finish(null)).not.toContain('итоговый тест');
});

it('разбор демо показывает расчёт с обеими издержками и путь к урокам', () => {
  const scenario = generateScenario(42);
  const report = (limit: number | null) => {
    const result = runOrder(scenario, { ...marketOrder('buy'), limit });
    const html = renderToStaticMarkup(<OrderReport scenario={scenario} result={result} isRepeat={false}
      onNewScenario={() => {}} onRepeat={() => {}} />);
    return { html, deal: result.trade?.deal };
  };
  const { html, deal } = report(null);
  if (!deal) throw new Error('Рыночная заявка не исполнена');
  expect(html).toContain(`${formatSigned(deal.priceResult)} − ${formatMoney(deal.spreadCost)} − ${formatMoney(deal.feeCost)} = ${formatSigned(deal.net)}`);
  expect(html).toContain(href.lessons);
  const unfilled = report(0.000001);
  expect(unfilled.deal).toBeUndefined();
  expect(unfilled.html).not.toContain('Как получился итог');
  expect(unfilled.html).toContain(href.lessons);
});

it('напоминание: событие на весь день через нужный срок', () => {
  const file = reminderFile({ days: 14, title: 'Посчитай, что вышло', text: 'По категориям' }, new Date(2026, 11, 25, 12));
  expect(file).toContain('DTSTART;VALUE=DATE:20270108');
  expect(file).toContain('SUMMARY:Посчитай\\, что вышло');
});
