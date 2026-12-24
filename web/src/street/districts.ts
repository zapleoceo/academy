/** Цвета кварталов. Тем же цветом залиты уроки квартала. */
export const districtClass = (moduleId: string): string => `district-${moduleId}`;

/** Одна строка о квартале, из урока 0.1. */
export const DISTRICT_LINES: Record<string, string> = {
  '0': 'Как всё устроено, твой финансовый профиль и сумма, которой можно рисковать.',
  '1': 'Учёт, подушка, цели, инфляция.',
  '2': 'Пирамиды, лжеброкеры, звонки мошенников.',
  '6': 'Кто есть кто и за что берут комиссию.',
  '7': 'Как не потерять всё на одной ошибке.',
};

export const moduleOf = (lessonId: string): string => lessonId.split('.')[0] ?? '0';
