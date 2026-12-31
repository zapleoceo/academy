import { readImage } from './image.ts';
import { readSteps, stepIds } from './steps.ts';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { Plugin } from 'vite';
import { FIRST_LESSON_ID, isModuleOpen } from '../src/content/plan.ts';
import type { LessonMeta, QuizQuestion } from '../src/content/types';
import { lessonIdFromName, parseLesson, parseModuleQuiz, parseQuiz } from './parse.ts';

const INDEX = 'virtual:academy-content';
const LESSON = 'virtual:academy-lesson/';
const MODULE_TEST = 'virtual:academy-module-test/';
/** Интерактивный урок: шаги и вопросы. */
const SCENE = 'virtual:academy-scene/';
/** Полный текст урока, у которого есть интерактив. */
const TEXT = 'virtual:academy-text/';

interface LoadedLesson {
  meta: LessonMeta;
  body: string;
}

function filesIn(dir: string, extension: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name.endsWith(extension) && lessonIdFromName(name));
}

export function readLessons(contentDir: string): LoadedLesson[] {
  const dir = join(contentDir, 'lessons');
  const lessons = filesIn(dir, '.md').map((name) => parseLesson(readFileSync(join(dir, name), 'utf8'), name));
  const ids = lessons.map((lesson) => lesson.meta.id);
  const repeated = ids.find((id, index) => ids.indexOf(id) !== index);
  if (repeated) throw new Error(`content/lessons: урок ${repeated} описан в двух файлах`);
  return lessons.sort((a, b) => a.meta.id.localeCompare(b.meta.id, 'en', { numeric: true }));
}

export function readQuiz(contentDir: string, id: string): QuizQuestion[] {
  const dir = join(contentDir, 'quiz');
  const name = filesIn(dir, '.json').find((file) => lessonIdFromName(file) === id);
  return name ? parseQuiz(readFileSync(join(dir, name), 'utf8'), name) : [];
}

export function readModuleTests(contentDir: string) {
  const playable = stepIds(contentDir);
  const openLessons = new Set(readLessons(contentDir).filter(({ meta }) => meta.open || playable.includes(meta.id)).map(({ meta }) => meta.id));
  const dir = join(contentDir, 'quiz');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const module = name.match(/^module-(\d+)\.json$/)?.[1];
    if (!module) return [];
    const quiz = parseModuleQuiz(readFileSync(join(dir, name), 'utf8'), name);
    return [{ module, open: isModuleOpen(module, openLessons), ...quiz }];
  });
}

/** В публичную сборку от закрытого урока попадает только то, что видно в списке. */
const publicMeta = (meta: LessonMeta): LessonMeta => (meta.id === FIRST_LESSON_ID ? meta : { ...meta, goal: '', task: '', sources: [] });

function indexModule(contentDir: string): string {
  const entries = readLessons(contentDir).map(({ meta }) => {
    const load = meta.id === FIRST_LESSON_ID ? `() => import(${JSON.stringify(LESSON + meta.id)})` : 'null';
    return `{ meta: ${JSON.stringify(publicMeta(meta))}, load: ${load} }`;
  });
  const tests = readModuleTests(contentDir).map(({ module, questions, passScore }) => {
    const meta = JSON.stringify({ module, count: questions.length, passScore });
    const load = 'null';
    return `{ ...${meta}, load: ${load} }`;
  });
  const loaders = (prefix: string): string => stepIds(contentDir).map((id) => {
    const target = JSON.stringify(id);
    const load = id === FIRST_LESSON_ID
      ? `() => import(${JSON.stringify(prefix + id)})`
      : `() => import('/src/account/api').then(({ api }) => api.${prefix === SCENE ? 'scene' : 'material'}(${target}))`;
    return `${target}: ${load}`;
  }).join(',\n');
  return [
    `export const lessons = [${entries.join(',\n')}];`,
    `export const moduleTests = [${tests.join(',\n')}];`,
    `export const scenes = {${loaders(SCENE)}};`,
    `export const texts = {${loaders(TEXT)}};`,
  ].join('\n');
}

function sceneModule(contentDir: string, id: string): string {
  if (id !== FIRST_LESSON_ID) throw new Error(`Урок ${id} закрыт`);
  const quiz = readQuiz(contentDir, id);
  if (quiz.length === 0) throw new Error(`Урок ${id}: интерактиву нужны вопросы в content/quiz`);
  return `export const steps = ${JSON.stringify(readSteps(contentDir, id))};\nexport const quiz = ${JSON.stringify(quiz)};`;
}

function lessonModule(contentDir: string, id: string): string {
  const lesson = readLessons(contentDir).find((item) => item.meta.id === id);
  if (!lesson) throw new Error(`Урок ${id} не найден в content/lessons`);
  if (id !== FIRST_LESSON_ID) throw new Error(`Урок ${id} закрыт`);
  const quiz = readQuiz(contentDir, id);
  const image = `export const image = ${JSON.stringify(readImage(contentDir, id))};`;
  return `${image}\nexport const meta = ${JSON.stringify(lesson.meta)};\nexport const body = ${JSON.stringify(lesson.body)};\nexport const quiz = ${JSON.stringify(quiz)};`;
}

function moduleTestModule(_contentDir: string, module: string): string {
  throw new Error(`Итоговый тест модуля ${module} закрыт`);
}

/** Читает ../content при сборке: ошибка в уроке останавливает сборку, а не ломает страницу ученику. */
export function academyContent(contentDir: string): Plugin {
  return {
    name: 'academy-content',
    resolveId: (id) => ([INDEX, LESSON, MODULE_TEST, SCENE, TEXT].some((prefix) => id.startsWith(prefix)) ? `\0${id}` : null),
    load(id) {
      if (id === `\0${INDEX}`) return indexModule(contentDir);
      if (id.startsWith(`\0${LESSON}`)) return lessonModule(contentDir, id.slice(LESSON.length + 1));
      if (id.startsWith(`\0${TEXT}`)) return lessonModule(contentDir, id.slice(TEXT.length + 1));
      if (id.startsWith(`\0${SCENE}`)) return sceneModule(contentDir, id.slice(SCENE.length + 1));
      if (id.startsWith(`\0${MODULE_TEST}`)) return moduleTestModule(contentDir, id.slice(MODULE_TEST.length + 1));
      return null;
    },
    configureServer(server) {
      server.watcher.add(contentDir);
      server.watcher.on('all', (_event, path) => {
        if (!path.startsWith(contentDir + sep)) return;
        server.moduleGraph.invalidateAll();
        server.ws.send({ type: 'full-reload' });
      });
    },
  };
}
