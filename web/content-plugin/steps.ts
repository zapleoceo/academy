import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { keepNumbersIn } from '../src/content/numbers.ts';
import { STEP_KINDS, type Step } from '../src/content/steps.ts';

/** Шаги урока из content/steps/N.json. Ошибка останавливает сборку и называет файл. */
export function parseSteps(raw: string, file: string): Step[] {
  const data = JSON.parse(raw) as { steps?: Step[] };
  const steps = data.steps;
  if (!Array.isArray(steps) || steps.length === 0) throw new Error(`${file}: нужен непустой список steps`);
  steps.forEach((step, index) => {
    const where = `${file}, шаг ${index + 1}`;
    if (!STEP_KINDS.includes(step.kind)) throw new Error(`${where}: неизвестный вид «${step.kind}»`);
    if (!step.title || !step.say) throw new Error(`${where}: нужны title и say`);
    if (step.kind === 'choice' && !step.options.some((option) => option.isRight)) throw new Error(`${where}: нет верного решения`);
    if (step.kind === 'pie') {
      const sums = step.variants.map(({ values }) => values.reduce((sum, value) => sum + value, 0));
      if (step.variants.some(({ values }) => values.length !== step.parts.length)) throw new Error(`${where}: в каждом варианте нужна сумма для каждой части`);
      if (new Set(sums).size !== 1) throw new Error(`${where}: варианты делят разный доход: ${sums.join(', ')}`);
    }
    if (step.kind === 'sort' && step.items.some((item) => !(item.bin in step.bins))) throw new Error(`${where}: bin вне списка`);
  });
  const kinds = steps.map((step) => step.kind);
  if (kinds.at(-1) !== 'finish' || kinds.at(-2) !== 'check') throw new Error(`${file}: последние два шага должны быть check и finish`);
  return keepNumbersIn(steps);
}

export function stepIds(contentDir: string): string[] {
  const dir = join(contentDir, 'steps');
  return existsSync(dir) ? readdirSync(dir).filter((name) => /^\d+\.\d+\.json$/.test(name)).map((name) => name.slice(0, -5)) : [];
}

export const readSteps = (contentDir: string, id: string): Step[] =>
  parseSteps(readFileSync(join(contentDir, 'steps', `${id}.json`), 'utf8'), `steps/${id}.json`);
