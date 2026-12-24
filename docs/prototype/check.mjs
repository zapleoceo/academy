// Проверка образца: node docs/prototype/check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './qualification.js';
import './lesson-1.1.js';
import './talk.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { LESSONS, TOPICS, startLesson, nextTopic, frontier, lessonState } = globalThis.Qualification;
const VERDICT = { да: 'yes', нет: 'no' };

// Шесть разговоров из ТЗ приводят к обещанным урокам.
const outcomes = [...read('../qualification.md').matchAll(/^\*\*Итог:\*\* (.+) → (\d\.\d)$/gm)];
assert.equal(outcomes.length, 6);
for (const [, list, expected] of outcomes) {
  const results = Object.fromEntries(list.split(', ').map((item) => item.split(' ')).map(([id, word]) => [id, { verdict: VERDICT[word] }]));
  assert.ok(Object.values(results).every(({ verdict }) => verdict));
  assert.equal(startLesson(results), expected, list);
}

// Две незнакомые темы подряд заканчивают разговор, одна нет.
assert.equal(nextTopic({ '0.2': { verdict: 'no' }, '0.3': { verdict: 'no' } }), null);
assert.equal(nextTopic({ '0.2': { verdict: 'no' } }).id, '0.3');
assert.equal(startLesson({}), '0.2');

// Все темы и открываемые уроки есть в программе, порядок возрастает.
const order = TOPICS.map(({ opens }) => LESSONS.indexOf(opens));
assert.ok(order.every((place, index) => place > (order[index - 1] ?? -1)));
assert.equal(LESSONS.length, 26);
assert.ok(TOPICS.every(({ id }) => LESSONS.includes(id) && TALK.answers[id]));

// Уроки открываются по одному; пройденный раньше времени урок не перепрыгивает закрытый.
assert.equal(lessonState('0.3', '1.1', []), 'review');
assert.equal(lessonState('1.1', '1.1', []), 'current');
assert.equal(lessonState('1.2', '1.1', []), 'locked');
assert.equal(lessonState('1.2', '1.1', ['1.1']), 'current');
assert.equal(frontier('1.1', ['1.2']), '1.1');
assert.equal(lessonState('0.1', null, []), 'current');
assert.equal(lessonState('0.2', null, []), 'locked');

// Реплики образца и сценария совпадают, вопросы взяты из теста урока.
const spoken = [...read('../lesson-script.md').matchAll(/^\*\*Ведущий:\*\* (.+)$/gm)].map(([, text]) => text);
assert.deepEqual(LESSON.steps.map(({ say }) => say), spoken);
const quiz = JSON.parse(read('../../content/quiz/1.1.json')).questions;
const check = LESSON.steps.find(({ kind }) => kind === 'check').questions;
assert.deepEqual(check, quiz.map((item) => [item.question, item.options, item.correct, item.explain_correct, item.explain_wrong]));

console.log('Образец в порядке');
