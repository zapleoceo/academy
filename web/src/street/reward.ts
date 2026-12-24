/** Лавка, ставню которой нужно поднять при следующем показе карты. Живёт до обновления страницы. */
let opened: string | null = null;

export const rememberOpened = (lessonId: string | null): void => {
  opened = lessonId;
};

export const lastOpened = (): string | null => opened;
