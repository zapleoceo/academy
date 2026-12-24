import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { parseModuleQuiz } from '../content-plugin/parse';
import { academyContent, readModuleTests, readQuiz } from '../content-plugin/plugin';
import { buildCatalog } from '../src/content/catalog';
import { isPassed, loadProgress, moduleTestKey, saveProgress, withResult } from '../src/content/progress';
import type { ModuleTestEntry } from '../src/content/types';
import { parseRoute } from '../src/lib/route';
import { createStore } from '../src/lib/storage';
import { LessonPage } from '../src/pages/LessonPage';
import { LessonsPage } from '../src/pages/LessonsPage';
import { ModuleTestPage } from '../src/pages/ModuleTestPage';

const question = { question: 'В?', options: ['а', 'б'], correct: 1, explain_correct: 'да', explain_wrong: 'нет' };
const quizFile = (extra: object = { pass_score: 2 }): string =>
  JSON.stringify({ questions: [question, question], ...extra });
const entry = (module: string, passScore = 4): ModuleTestEntry =>
  ({ module, count: 5, passScore, load: () => Promise.resolve({ quiz: [] }) });
const catalog = buildCatalog([], [entry('0'), entry('2')]);
const closed = buildCatalog([], [{ ...entry('0'), load: null }]);
const noop = (): Promise<void> => Promise.resolve();

describe('чтение итоговых тестов', () => {
  let dir = '';
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  const content = (open: string[]): ((id: string) => string) => {
    dir = mkdtempSync(join(tmpdir(), 'academy-'));
    mkdirSync(join(dir, 'lessons'));
    mkdirSync(join(dir, 'quiz'));
    for (const id of ['0.1', '0.2', '0.3']) {
      const header = `---\nmodule: 0\ntitle: Урок\n${open.includes(id) ? 'open: true\n' : ''}---\nТекст.`;
      writeFileSync(join(dir, `lessons/${id}.md`), header);
    }
    writeFileSync(join(dir, 'quiz/module-0.json'), quizFile());
    return academyContent(dir).load as (id: string) => string;
  };

  it.each([['закрытый', []], ['открытый частично', ['0.1', '0.2']]])('%s модуль: вопросы в сборку не попадают', (_name, open) => {
    const load = content(open);
    const index = load('\0virtual:academy-content');
    expect(index).toContain('"module":"0","count":2,"passScore":2}, load: null }');
    expect(index).not.toContain('academy-module-test/');
    expect(index).not.toContain('explain');
    expect(() => load('\0virtual:academy-module-test/0')).toThrow('закрыт');
  });

  it('модуль со всеми открытыми уроками отдаёт вопросы отдельным куском', () => {
    const load = content(['0.1', '0.2', '0.3']);
    expect(load('\0virtual:academy-content')).toContain('import("virtual:academy-module-test/0")');
    expect(load('\0virtual:academy-module-test/0')).toContain('"explainWrong":"нет"');
  });

  it('берёт только module-N.json и проверяет порог зачёта', () => {
    dir = mkdtempSync(join(tmpdir(), 'academy-'));
    mkdirSync(join(dir, 'quiz'));
    writeFileSync(join(dir, 'quiz/0.1.json'), quizFile());
    writeFileSync(join(dir, 'quiz/module-2.json'), quizFile({ pass_score: 2 }));
    expect(readModuleTests(dir)).toMatchObject([{ module: '2', passScore: 2 }]);
    expect(readQuiz(dir, '0.1')).toHaveLength(2);
  });

  it.each([['без порога', {}], ['с порогом больше числа вопросов', { pass_score: 3 }], ['с порогом 0', { pass_score: 0 }]])(
    'тест %s останавливает сборку', (_name, extra) => {
      expect(() => parseModuleQuiz(quizFile(extra), 'module-1.json')).toThrow('module-1.json: в итоговом тесте нужен pass_score');
    },
  );

  it('в content/ есть тесты модулей 0, 1, 2, 6, 7 по пять вопросов', () => {
    const tests = readModuleTests(fileURLToPath(new URL('../../content', import.meta.url)));
    expect(tests.map((test) => [test.module, test.questions.length, test.passScore])).toEqual(
      [['0', 5, 4], ['1', 5, 4], ['2', 5, 4], ['6', 5, 4], ['7', 5, 4]],
    );
  });
});

describe('прогресс итогового теста', () => {
  it('не задевает сохранённые результаты уроков', () => {
    const saved = new Map([['shag-k-rynku:v1:progress', '{"0.1":{"correct":2,"total":3}}']]);
    const store = createStore(() => ({
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => void saved.set(key, value),
      removeItem: (key) => void saved.delete(key),
    }));
    saveProgress(store, withResult(loadProgress(store), moduleTestKey('0'), { correct: 4, total: 5 }));
    expect(loadProgress(store)).toEqual({ '0.1': { correct: 2, total: 3 }, 'module-0': { correct: 4, total: 5 } });
  });

  it('учитывает порог зачёта', () => {
    expect(isPassed({ correct: 3, total: 5 }, 4)).toBe(false);
    expect(isPassed({ correct: 4, total: 5 }, 4)).toBe(true);
    expect(isPassed({ correct: 0, total: 5 }, 4)).toBe(false);
  });
});

describe('переходы к итоговому тесту', () => {
  const list = (progress = {}): string => renderToStaticMarkup(<LessonsPage catalog={catalog} progress={progress} />);
  const lesson = (id: string): string =>
    renderToStaticMarkup(<LessonPage id={id} catalog={catalog} result={null} onComplete={noop} />);
  const page = (moduleId: string): string =>
    renderToStaticMarkup(<ModuleTestPage moduleId={moduleId} catalog={catalog} result={null} onComplete={noop} />);

  it('адрес', () => {
    expect(parseRoute('#/tests/6')).toEqual({ page: 'moduleTest', module: '6' });
    expect(parseRoute('#/tests')).toEqual({ page: 'missing' });
  });

  it('список уроков показывает тесты только там, где они есть', () => {
    expect(list().match(/href="#\/tests\/\d"/g)).toEqual(['href="#/tests/0"', 'href="#/tests/2"']);
    const done = list({ 'module-0': { correct: 3, total: 5 }, 'module-2': { correct: 3, total: 5 } });
    expect(done).toContain('Верно 3 из 5, нужно 4');
    expect(done).not.toContain('Пройден');
    expect(list({ 'module-0': { correct: 4, total: 5 } })).toContain('Пройден, верно 4 из 5');
  });

  it('после последнего урока модуля есть ссылка, после остальных нет', () => {
    expect(lesson('0.3')).toContain('href="#/tests/0"');
    expect(lesson('0.2')).not.toContain('#/tests/');
    expect(lesson('1.6')).not.toContain('#/tests/');
  });

  it('закрытый тест виден без ссылки, по адресу закрыт и после урока не предлагается', () => {
    const output = renderToStaticMarkup(<LessonsPage catalog={closed} progress={{ 'module-0': { correct: 5, total: 5 } }} />);
    expect(output).toContain('Итоговый тест модуля');
    expect(output).not.toContain('#/tests/');
    expect(output).not.toContain('Пройден');
    expect(renderToStaticMarkup(<ModuleTestPage moduleId="0" catalog={closed} result={null} onComplete={noop} />))
      .toContain('Тест пока закрыт.');
    expect(renderToStaticMarkup(<LessonPage id="0.3" catalog={closed} result={null} onComplete={noop} />))
      .not.toContain('#/tests/');
  });

  it('страница теста называет порог, а без файла теста отсутствует', () => {
    expect(page('2')).toContain('4 из 5');
    expect(page('3')).toContain('Такой страницы нет');
    expect(page('1')).toContain('Такой страницы нет');
  });
});
