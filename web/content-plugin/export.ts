/** Готовит уроки для сервера: node content-plugin/export.ts <каталог content> <файл>. В публичную сборку файл не входит. */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lessonPassScore, PLAN } from '../src/content/plan.ts';
import { ALL_KNOWN_OPENS, CRITERIA_VERSION, MAX_CONTROLS, TOPICS } from '../src/content/topics.ts';
import { readSteps } from './steps.ts';
import { readImage } from './image.ts';
import { readLessons, readModuleTests, readQuiz } from './plugin.ts';

export function exportCourse(contentDir: string) {
  const byId = new Map(readLessons(contentDir).map((lesson) => [lesson.meta.id, lesson]));
  // Порядок программы и есть порядок прохождения.
  const lessons = PLAN.flatMap((module) => module.lessons).flatMap(([id]) => {
    const lesson = byId.get(id);
    if (!lesson) return [];
    const quiz = readQuiz(contentDir, id);
    if (quiz.length === 0) throw new Error(`Урок ${id}: без вопросов его нельзя пройти, и следующий не откроется`);
    const steps = readSteps(contentDir, id);
    const mentorSteps = steps.map(({ title, say }) => ({ title, say }));
    return [{ id, ...lesson, steps, mentorSteps, image: readImage(contentDir, id), quiz, passScore: lessonPassScore(quiz.length) }];
  });
  const tests = readModuleTests(contentDir).flatMap(({ module, questions, passScore }) => {
    const planned = PLAN.find((item) => item.id === module)?.lessons ?? [];
    const lastLesson = planned.at(-1)?.[0];
    const isComplete = lastLesson !== undefined && planned.every(([id]) => byId.has(id));
    return isComplete ? [{ id: `module-${module}`, lastLesson, quiz: questions, passScore }] : [];
  });
  const placement = {
    version: CRITERIA_VERSION, allKnownOpens: ALL_KNOWN_OPENS, maxControls: MAX_CONTROLS,
    // Верный вариант в topics.ts стоит первым.
    topics: TOPICS.map(({ id, opens, options, control }) => ({ id, opens, answer: options[0], control: control.options[0] })),
  };
  return { lessons, tests, placement };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [contentDir, target] = process.argv.slice(2);
  if (!contentDir || !target) throw new Error('Нужны два пути: каталог content и файл результата');
  writeFileSync(target, JSON.stringify({ finance: exportCourse(contentDir) }));
}
