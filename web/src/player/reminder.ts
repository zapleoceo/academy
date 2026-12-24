import type { FinishStep } from '../content/steps';

const pad = (value: number): string => String(value).padStart(2, '0');
const dateOnly = (date: Date): string => `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
const escape = (text: string): string => text.replace(/[\\;,]/g, (char) => `\\${char}`);

/** Событие на весь день в формате, который понимает любой календарь. */
export function reminderFile({ days, title, text }: NonNullable<FinishStep['reminder']>, now: Date): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const stamp = `${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//shag-k-rynku//academy//RU', 'BEGIN:VEVENT',
    `UID:${now.getTime()}@academy`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${dateOnly(day)}`,
    `SUMMARY:${escape(title)}`, `DESCRIPTION:${escape(text)}`, 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadReminder(reminder: NonNullable<FinishStep['reminder']>): void {
  const url = URL.createObjectURL(new Blob([reminderFile(reminder, new Date())], { type: 'text/calendar' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'napominanie.ics';
  link.click();
  URL.revokeObjectURL(url);
}
