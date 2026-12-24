import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { lessonIdFromName, parseLesson, parseQuiz } from '../content-plugin/parse';
import { parseImage } from '../content-plugin/image';
import { academyContent, readLessons, readQuiz } from '../content-plugin/plugin';
import { buildCatalog, findLesson } from '../src/content/catalog';
import { withResult } from '../src/content/progress';
import { parseRoute } from '../src/lib/route';
import { Markdown } from '../src/ui/Markdown';

const LESSON = `---
id: 0.1
module: 0
title: "Первый урок"
goal: Понять
minutes: 7
open: true
image_brief: не показывать
task: Сделать
sources:
  - title: Банк
    url: https://example.org/a
  - Справка — https://example.org/b
  - Просто книга
checks: []
---
# Первый урок

Текст.`;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 420"><title>Карта</title></svg>';
const question = { question: 'В?', options: ['а', 'б'], correct: 1, explain_correct: 'да', explain_wrong: 'нет' };
const html = (source: string): string => renderToStaticMarkup(<Markdown source={source} />);

describe('чтение урока', () => {
  it('разбирает шапку, источники и убирает повтор заголовка', () => {
    const { meta, body } = parseLesson(LESSON, '0.1.md');
    expect(meta).toEqual({
      id: '0.1', module: '0', title: 'Первый урок', goal: 'Понять', minutes: 7, open: true, task: 'Сделать',
      sources: [
        { title: 'Банк', url: 'https://example.org/a' },
        { title: 'Справка', url: 'https://example.org/b' },
        { title: 'Просто книга', url: null },
      ],
    });
    expect(body).toBe('Текст.');
  });

  it('сообщает, в каком файле ошибка', () => {
    expect(() => parseLesson('без шапки', '0.2.md')).toThrow('0.2.md');
    expect(() => parseLesson('---\nid: 0.2\n---\n', '0.2.md')).toThrow('title');
  });

  it.each([['0.1.md', '0.1'], ['0-1-start.md', '0.1'], ['1.10.json', '1.10'], ['readme.md', null]])('id из имени %s', (name, id) => {
    expect(lessonIdFromName(name)).toBe(id);
  });
});

describe('чтение теста', () => {
  it('принимает массив и объект с полем questions', () => {
    expect(parseQuiz(JSON.stringify([question]), 'a')).toEqual(parseQuiz(JSON.stringify({ questions: [question] }), 'a'));
  });

  it('отклоняет номер ответа вне списка', () => {
    expect(() => parseQuiz(JSON.stringify([{ ...question, correct: 2 }]), '0.1.json')).toThrow('0.1.json, вопрос 1');
  });
});

describe('каталог content/', () => {
  let dir = '';
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('читает файлы, а закрытый урок отдаёт без текста', () => {
    dir = mkdtempSync(join(tmpdir(), 'academy-'));
    mkdirSync(join(dir, 'lessons'));
    mkdirSync(join(dir, 'quiz'));
    writeFileSync(join(dir, 'lessons/0.1.md'), LESSON);
    writeFileSync(join(dir, 'lessons/0.2.md'), LESSON.replace('open: true', 'open: false'));
    writeFileSync(join(dir, 'quiz/0.1.json'), JSON.stringify([question]));
    expect(readLessons(dir).map((lesson) => lesson.meta.id)).toEqual(['0.1', '0.2']);
    expect(readQuiz(dir, '0.1')).toHaveLength(1);
    expect(readQuiz(dir, '0.2')).toEqual([]);

    const load = academyContent(dir).load as (id: string) => string;
    const index = load('\0virtual:academy-content');
    expect(index).toContain('import("virtual:academy-lesson/0.1")');
    expect(index).not.toContain('academy-lesson/0.2');
  });

  it('картинку получает только свой урок, картинка закрытого в сборку не попадает', () => {
    dir = mkdtempSync(join(tmpdir(), 'academy-'));
    mkdirSync(join(dir, 'lessons'));
    mkdirSync(join(dir, 'images'));
    writeFileSync(join(dir, 'lessons/0.1.md'), LESSON);
    writeFileSync(join(dir, 'lessons/0.2.md'), LESSON);
    writeFileSync(join(dir, 'lessons/1.1.md'), LESSON.replace('open: true', 'open: false'));
    writeFileSync(join(dir, 'images/0.1.svg'), SVG);
    writeFileSync(join(dir, 'images/1.1.svg'), SVG.replace('Карта', 'Секрет'));

    const load = academyContent(dir).load as (id: string) => string;
    expect(load('\0virtual:academy-lesson/0.1')).toContain('"alt":"Карта"');
    expect(load('\0virtual:academy-lesson/0.2')).toContain('image = null');
    expect(load('\0virtual:academy-content')).not.toMatch(/Секрет|academy-lesson\/1\.1/);
    expect(() => load('\0virtual:academy-lesson/1.1')).toThrow('закрыт');
  });

  it('берёт из SVG описание и размеры, без них останавливает сборку', () => {
    expect(parseImage(SVG, '0.1.svg')).toEqual({
      src: `data:image/svg+xml,${encodeURIComponent(SVG)}`, alt: 'Карта', width: 480, height: 420,
    });
    expect(() => parseImage(SVG.replace('Карта', ''), '0.1.svg')).toThrow('0.1.svg');
    expect(() => parseImage(SVG.replace('viewBox', 'box'), '0.1.svg')).toThrow('viewBox');
  });

  it('пустой каталог означает «Урок готовится»', () => {
    dir = mkdtempSync(join(tmpdir(), 'academy-'));
    expect(readLessons(dir)).toEqual([]);
    expect(findLesson(buildCatalog([]), '0.1')?.status).toBe('preparing');
    expect(findLesson(buildCatalog([]), '99.9')).toBeNull();
  });
});

describe('markdown', () => {
  it('не вставляет сырой HTML и опасные ссылки', () => {
    const output = html('<script>alert(1)</script>\n\nТекст <img src=x onerror=alert(1)> [жми](javascript:alert(1)) <!-- скрыто -->');
    expect(output).not.toMatch(/<script|<img|href="javascript|скрыто/);
    expect(output).toContain('&lt;script&gt;');
  });

  it('рендерит разметку урока', () => {
    const output = html('## Раздел\n\n**Важно** и *курсив*.\n\n- раз\n- два\n\n| а | б |\n|---|---|\n| 1 | 2 |\n\n> Реплика.\n\n## Типичная ошибка\n\nСпешить.\n\n## Вывод');
    for (const part of ['<h2>Раздел</h2>', '<strong>Важно</strong>', '<li>раз</li>', '<th scope="col">а</th>', '<blockquote><p>Реплика.</p></blockquote>', '<section class="warning"><h2>Типичная ошибка</h2><p>Спешить.</p></section>']) {
      expect(output).toContain(part);
    }
  });
});

describe('прогресс и адреса', () => {
  it('повтор не ухудшает результат', () => {
    const progress = withResult({}, '0.1', { correct: 3, total: 3 });
    expect(withResult(progress, '0.1', { correct: 1, total: 3 })).toBe(progress);
  });

  it('разбирает адреса', () => {
    expect(parseRoute('')).toEqual({ page: 'home' });
    expect(parseRoute('#/lessons/0.1')).toEqual({ page: 'lesson', id: '0.1' });
    expect(parseRoute('#/demo/42')).toEqual({ page: 'demo', seed: '42' });
    expect(parseRoute('#/pay')).toEqual({ page: 'missing' });
  });
});
