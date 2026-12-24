import { describe, expect, it } from 'vitest';
import { lessonPassScore } from '../src/content/plan';
import type { Progress } from '../src/content/progress';
import { doneLessons, frontier, LESSON_IDS, lessonAccess, openItems } from '../src/course/access';
import {
  ALL_KNOWN_OPENS, laterLesson, nextQuestion, shuffled, startLesson, TOPICS, type TopicResults, type Verdict,
} from '../src/course/qualification';
import { loadDevice, saveDevice } from '../src/course/deviceState';
import { keepNumbers } from '../src/content/numbers';

const passed = (...ids: string[]): Progress => Object.fromEntries(ids.map((id) => [id, { correct: 2, total: 3 }]));
const accessOf = (id: string, start: string | null, progress: Progress) => {
  const done = doneLessons(progress);
  return lessonAccess(id, openItems(start, done), done, frontier(start, done));
};

describe('порядок уроков без входа', () => {
  it('сначала открыт только урок 0.1', () => {
    expect(openItems(null, [])).toEqual(['0.1']);
    expect(accessOf('0.1', null, {})).toBe('current');
    expect(accessOf('0.2', null, {})).toBe('locked');
  });

  it('зачёт: две трети верных, как на сервере', () => {
    expect(lessonPassScore(3)).toBe(2);
    expect(accessOf('0.2', null, { '0.1': { correct: 1, total: 3 } })).toBe('locked');
    expect(accessOf('0.2', null, { '0.1': { correct: 2, total: 3 } })).toBe('current');
  });

  it('пройденный урок открывает ровно один следующий', () => {
    const progress = passed('0.1', '0.2', '0.3', '1.1');
    expect(accessOf('1.1', null, progress)).toBe('done');
    expect(accessOf('1.2', null, progress)).toBe('current');
    expect(accessOf('1.3', null, progress)).toBe('locked');
  });

  it('уроки ниже уровня открыты для повтора, дальше закрыто', () => {
    expect(accessOf('0.1', '1.1', {})).toBe('review');
    expect(accessOf('0.3', '1.1', {})).toBe('review');
    expect(accessOf('1.1', '1.1', {})).toBe('current');
    expect(accessOf('1.2', '1.1', {})).toBe('locked');
  });

  it('пройденное до подбора засчитывается, последний урок дальше не ведёт', () => {
    expect(frontier('0.2', ['0.1', '0.2', '0.3'])).toBe('1.1');
    expect(frontier('7.5', LESSON_IDS)).toBe('7.5');
  });

  it('тест модуля открывает последний урок или уровень выше модуля', () => {
    expect(openItems(null, ['0.1'])).not.toContain('module-0');
    expect(openItems(null, ['0.3'])).toContain('module-0');
    expect(openItems('1.1', [])).toContain('module-0');
    expect(openItems('0.3', [])).not.toContain('module-0');
  });
});

/** Отвечает по списку знаний и возвращает итоги, как их сохранит страница. */
function talk(known: Record<string, Verdict>, controls: Record<string, Verdict> = {}): { results: TopicResults; asked: string[] } {
  const results: TopicResults = {};
  const asked: string[] = [];
  for (let question = nextQuestion(results); question; question = nextQuestion(results)) {
    const { topic: { id }, isControl } = question;
    asked.push(isControl ? `${id}!` : id);
    results[id] = {
      verdict: (isControl ? controls[id] : known[id]) ?? 'no', by: '', source: 'quick', criteria: 1, at: '',
      ...(isControl && { isControl: true }),
    };
    if (asked.length > 20) throw new Error('разговор не заканчивается');
  }
  return { results, asked };
}

const knowsAllBut = (...unknown: string[]): Record<string, Verdict> =>
  Object.fromEntries(TOPICS.map(({ id }) => [id, unknown.includes(id) ? 'no' : 'yes']));

describe('квалификация: разговоры из docs/qualification.md', () => {
  it('1. просит без вопросов', () => expect(startLesson({})).toBe('0.2'));

  it('2. умеет копить, об обмане не думал', () => {
    const { results, asked } = talk({ '0.2': 'yes', '0.3': 'yes', '1.3': 'yes', '1.5': 'yes' });
    expect(asked).toEqual(['0.2', '0.3', '1.3', '1.5', '2.1', '2.5']);
    expect(startLesson(results)).toBe('2.1');
  });

  it('3. опытный трейдер верит звонкам', () => {
    const { results, asked } = talk(knowsAllBut('2.5'), { '2.5': 'no' });
    expect(asked.at(-1)).toBe('2.5!');
    expect(startLesson(results)).toBe('2.2');
  });

  it('4. одна оговорка исправляется контрольным вопросом', () => {
    const { results } = talk(knowsAllBut('1.5', '7.2'), { '1.5': 'yes', '7.2': 'no' });
    expect(startLesson(results)).toBe('7.2');
  });

  it('5. отвечает наугад: два «нет» подряд заканчивают вопросы', () => {
    const { results, asked } = talk({});
    expect(asked).toEqual(['0.2', '0.3']);
    expect(startLesson(results)).toBe('0.2');
  });

  it('6. знает всё и делает паузу', () => {
    const { results, asked } = talk(knowsAllBut());
    expect(asked).toHaveLength(TOPICS.length);
    expect(startLesson(results)).toBe(ALL_KNOWN_OPENS);
    const half = Object.fromEntries(Object.entries(results).slice(0, 7));
    expect(nextQuestion(half)?.topic.id).toBe(TOPICS[7]?.id);
  });

  it('контрольных вопросов не больше двух', () => {
    const { asked } = talk(knowsAllBut('0.2', '1.3', '2.1'));
    expect(asked.filter((id) => id.endsWith('!'))).toHaveLength(2);
  });

  it('повтор открывает дальше, но не закрывает', () => {
    expect(laterLesson('1.4', '0.2')).toBe('1.4');
    expect(laterLesson('0.2', '1.4')).toBe('1.4');
    expect(laterLesson(null, '0.2')).toBe('0.2');
  });

  it('варианты перемешаны, но ни один не потерян', () => {
    for (const { id, options, opens } of TOPICS) {
      expect([...shuffled(options, id)].sort()).toEqual([...options].sort());
      expect(LESSON_IDS).toContain(opens);
    }
    expect(new Set(TOPICS.map(({ id, options }) => shuffled(options, id).indexOf(options[0] ?? ''))).size).toBeGreaterThan(1);
  });
});

describe('состояние в браузере', () => {
  const memory = () => {
    const data = new Map<string, unknown>();
    return {
      persistent: true,
      read: (key: string) => data.get(key) ?? null,
      write: (key: string, value: unknown) => void data.set(key, structuredClone(value)),
      remove: (key: string) => void data.delete(key),
    };
  };

  it('сохраняется и переживает испорченную запись', () => {
    const store = memory() as unknown as Parameters<typeof loadDevice>[0];
    saveDevice(store, { start: '1.1', topics: {}, placed: {}, steps: { '1.1': 3 }, notes: { goal: 'Подушка' } });
    expect(loadDevice(store)).toMatchObject({ start: '1.1', steps: { '1.1': 3 }, notes: { goal: 'Подушка' } });
    store.write('course', { start: '9.9', steps: { '1.1': 'x' }, topics: 5 });
    expect(loadDevice(store)).toEqual({ start: null, topics: {}, placed: {}, steps: {}, notes: {} });
  });
});

it('суммы не рвутся на границе строки', () => {
  expect(keepNumbers('обед, 2 500 и 38 000 ₸')).toBe('обед, 2\u00a0500 и 38\u00a0000\u00a0₸');
});
