/** Сумма не рвётся на границе строки: пробел внутри числа и перед тенге становится неразрывным. */
export const keepNumbers = (text: string): string => text.replace(/(\d) (?=\d{3}(?!\d)|₸|тенге)/g, '$1\u00a0');

/** То же для всех строк внутри данных. */
export const keepNumbersIn = <T>(value: T): T => JSON.parse(keepNumbers(JSON.stringify(value))) as T;
