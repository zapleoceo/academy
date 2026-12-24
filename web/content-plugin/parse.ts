import { keepNumbersIn } from '../src/content/numbers.ts';
import { parse as parseYaml } from 'yaml';
import type { LessonMeta, LessonSource, QuizQuestion } from '../src/content/types';

type Dict = Record<string, unknown>;

const isDict = (value: unknown): value is Dict =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

function requiredText(source: Dict, key: string, file: string): string {
  const value = text(source[key]);
  if (!value) throw new Error(`${file}: не заполнено поле «${key}»`);
  return value;
}

function parseSource(value: unknown): LessonSource | null {
  if (isDict(value)) {
    const url = text(value.url) || null;
    const title = text(value.title) || text(value.name) || url;
    return title ? { title, url } : null;
  }
  const line = text(value);
  if (!line) return null;
  const url = line.match(/https?:\/\/[^\s)>\]]+/)?.[0] ?? null;
  const title = url ? line.replace(url, '').replace(/[\s\-—–:()<>[\]]+$/, '').trim() : line;
  return { title: title || line, url };
}

/** Из «0.1», «0-1.json» и «0.1-kak-ustroena.md» получает «0.1». */
export function lessonIdFromName(name: string): string | null {
  const match = name.match(/^(\d+)[.\-_](\d+)(?!\d)/);
  return match ? `${match[1]}.${match[2]}` : null;
}

export function parseLesson(raw: string, file: string): { meta: LessonMeta; body: string } {
  const match = raw.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) throw new Error(`${file}: нет YAML-шапки между строками ---`);
  const header: unknown = parseYaml(match[1] ?? '');
  if (!isDict(header)) throw new Error(`${file}: YAML-шапка должна быть набором полей`);

  const minutes = Number(header.minutes);
  const sources = Array.isArray(header.sources) ? header.sources : [header.sources];
  return keepNumbersIn({
    meta: {
      // YAML читает id: 1.10 как число 1.1, поэтому имя файла надёжнее.
      id: lessonIdFromName(file) ?? requiredText(header, 'id', file),
      module: text(header.module),
      title: requiredText(header, 'title', file),
      goal: text(header.goal),
      minutes: Number.isFinite(minutes) && minutes > 0 ? minutes : null,
      open: header.open === true,
      task: text(header.task),
      sources: sources.map(parseSource).filter((item) => item !== null),
    },
    // Заголовок страницы берётся из шапки; повтор первой строкой не нужен.
    body: (match[2] ?? '').trimStart().replace(/^# .*(\r?\n)+/, '').trim(),
  });
}

function parseQuestion(value: unknown, where: string): QuizQuestion {
  if (!isDict(value)) throw new Error(`${where}: ожидался объект вопроса`);
  const options = Array.isArray(value.options) ? value.options.map(text) : [];
  if (options.length < 2 || options.some((option) => !option)) {
    throw new Error(`${where}: нужно не меньше двух непустых вариантов`);
  }
  const correct = value.correct;
  if (typeof correct !== 'number' || !Number.isInteger(correct) || !(correct in options)) {
    throw new Error(`${where}: correct должен быть номером варианта, считая с нуля`);
  }
  return {
    question: requiredText(value, 'question', where),
    options,
    correct,
    explainCorrect: requiredText(value, 'explain_correct', where),
    explainWrong: requiredText(value, 'explain_wrong', where),
  };
}

export function parseQuiz(raw: string, file: string): QuizQuestion[] {
  const data: unknown = JSON.parse(raw);
  const list = isDict(data) ? data.questions : data;
  if (!Array.isArray(list)) throw new Error(`${file}: ожидался массив вопросов или поле questions`);
  return keepNumbersIn(list.map((item, index) => parseQuestion(item, `${file}, вопрос ${index + 1}`)));
}

export function parseModuleQuiz(raw: string, file: string): { questions: QuizQuestion[]; passScore: number } {
  const questions = parseQuiz(raw, file);
  if (questions.length === 0) throw new Error(`${file}: в итоговом тесте нет вопросов`);
  const data: unknown = JSON.parse(raw);
  const passScore = isDict(data) ? data.pass_score : undefined;
  if (typeof passScore !== 'number' || !Number.isInteger(passScore) || passScore < 1 || passScore > questions.length) {
    throw new Error(`${file}: в итоговом тесте нужен pass_score — целое число от 1 до ${questions.length}`);
  }
  return { questions, passScore };
}
