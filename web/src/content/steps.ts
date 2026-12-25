import type { Mood } from '../art/moods';
import type { ThingName } from '../art/Thing';

interface StepBase {
  title: string;
  /** Реплика ведущего, до 45 слов. Она же текст будущего видео. */
  say: string;
  /** Адрес ролика с ведущим. Пока его нет, ведущий нарисован. */
  video?: string;
}

export interface GuessStep extends StepBase {
  kind: 'guess';
  label: string;
  thing: ThingName;
  answer: number;
  /** Насколько можно ошибиться, чтобы услышать «почти точно». */
  near: number;
  max: number;
  step: number;
  initial: number;
  /** Сколько тенге в одной монете столбика. */
  coin: number;
  /** По умолчанию тенге; иначе что считаем, в родительном падеже: «компаний». */
  unit?: string;
  less: string;
  more: string;
  close: string;
}

export interface MarkStep extends StepBase {
  kind: 'mark';
  items: { text: string; note: string; thing: ThingName; isRight: boolean }[];
  /** Пометки в чеке после проверки. По умолчанию про утечки. */
  stamps?: { right: string; missed: string; extra: string };
  after: string;
}

export interface SortStep extends StepBase {
  kind: 'sort';
  bins: string[];
  /** amount: сумма, которая складывается в итог корзины. */
  items: { text: string; bin: number; thing: ThingName; amount?: number }[];
  after: string;
}

export interface Vessel {
  label: string;
  /** Уровень равен base + per × положение ползунка. */
  base: number;
  per: number;
  /** Рост в процентах за шаг, проценты на проценты: base × (1 + rate / 100) в степени положения. */
  rate?: number;
  color: 'coffee' | 'gold' | 'coral' | 'ink';
}

export interface SimulateStep extends StepBase {
  kind: 'simulate';
  control: { label: string; unit: string; max: number; step: number; initial: number };
  vessels: Vessel[];
  /** Сумма, при которой банка полна. */
  top: number;
  line?: { label: string; value: number };
  preset: { label: string; value: number };
  after: string;
}

/** Один и тот же доход, разделённый по-разному. */
export interface PieStep extends StepBase {
  kind: 'pie';
  /** Подпись под общей суммой в середине круга. */
  total: string;
  parts: string[];
  /** Суммы по частям; во всех вариантах в сумме выходит одно и то же. */
  variants: { label: string; values: number[]; reply: string }[];
  after: string;
}

export interface ChoiceOption {
  text: string;
  isRight: boolean;
  mood: Mood;
  /** Номера строк блокнота, которые останутся после этого решения. */
  keeps: number[];
  reply: string;
}

export interface ChoiceStep extends StepBase {
  kind: 'choice';
  board: { title: string; lines: string[] };
  options: ChoiceOption[];
  after: string;
}

export interface OrderStep extends StepBase {
  kind: 'order';
  /** Уже в верном порядке; на экране они перемешаны. module: цвет домика, номер квартала или «sky». */
  items: { text: string; note: string; module: string }[];
  wrong: string;
  after: string;
}

export interface JournalStep extends StepBase {
  kind: 'journal';
  methods: { text: string; note: string; thing: ThingName }[];
}

export interface GoalStep extends StepBase {
  kind: 'goal';
  start: string;
  goals: { text: string; note: string; thing: ThingName }[];
}

export interface FormulaStep extends StepBase {
  kind: 'formula';
  result: string;
  fields: { key: string; label: string; sign: 1 | -1 }[];
  /** На сколько умножить первое поле: например, число месяцев запаса. */
  factor?: { label: string; options: number[]; initial: number };
  /** На сколько разделить результат: например, на число месяцев до цели. */
  divisor?: { label: string; options: number[]; initial: number };
  /** По умолчанию тенге. */
  unit?: '%';
  presets: { label: string; values: number[] }[];
  /** Дальше только после всех готовых примеров. */
  isEveryPreset?: boolean;
  /** Отрицательный результат означает ноль. */
  isFloored: boolean;
  plus: string;
  zero: string;
  minus: string;
  /** Минус при нулевом первом поле, если обычный ответ там неверен. */
  minusAtZero?: string;
}

/** Общие расходы на двоих, пропорционально доходу. */
export interface ShareStep extends StepBase {
  kind: 'share';
  people: [string, string];
  /** Первый доход, второй доход, общие расходы. */
  fields: [string, string, string];
  presets: { label: string; values: number[] }[];
  after: string;
  /** Общие расходы больше двух доходов вместе. */
  tooMuch: string;
}

/** Вопросы берутся из content/quiz/N.json. */
export interface CheckStep extends StepBase {
  kind: 'check';
}

export interface FinishStep extends StepBase {
  kind: 'finish';
  facts: { value: string; text: string }[];
  reminder?: { days: number; title: string; text: string };
}

export type Step =
  | GuessStep | MarkStep | SortStep | SimulateStep | PieStep | ChoiceStep | OrderStep
  | JournalStep | GoalStep | FormulaStep | ShareStep | CheckStep | FinishStep;

export const STEP_KINDS: readonly Step['kind'][] = [
  'guess', 'mark', 'sort', 'simulate', 'pie', 'choice', 'order', 'journal', 'goal', 'formula', 'share', 'check', 'finish',
];
