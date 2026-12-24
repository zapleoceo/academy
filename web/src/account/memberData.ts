import { loadProgress, PROGRESS_KEY, saveProgress, withResult } from '../content/progress';
import { DEVICE_KEY, loadDevice, saveDevice } from '../course/deviceState';
import { laterLesson } from '../course/qualification';
import { shelf, type Store } from '../lib/storage';
import { DEMO_KEY, loadAccount, saveAccount } from '../sim/account';

const PERSONAL_KEYS = [PROGRESS_KEY, DEVICE_KEY, DEMO_KEY];

/** Личные данные вошедшего ученика в этом браузере. Ни гость, ни другой ученик их не видят. */
export const memberStore = (store: Store, userId: string): Store => shelf(store, `user:${userId}`);

export const forgetPersonalData = (store: Store): void => PERSONAL_KEYS.forEach((key) => store.remove(key));

/**
 * Гость вошёл: его данные сразу становятся данными этого ученика, ещё до отправки на сервер.
 * Если отправка сорвётся, следующий вошедший их не получит.
 */
export function claimGuestData(guest: Store, own: Store): void {
  if (PERSONAL_KEYS.every((key) => guest.read(key) === null)) return;

  const progress = Object.entries(loadProgress(guest)).reduce((all, [id, result]) => withResult(all, id, result), loadProgress(own));
  saveProgress(own, progress);

  const [before, now] = [loadDevice(own), loadDevice(guest)];
  const isGuestFurther = now.start !== null && laterLesson(before.start, now.start) === now.start;
  const { start, topics, placed } = isGuestFurther ? now : before;
  saveDevice(own, { start, topics, placed, steps: { ...before.steps, ...now.steps }, notes: { ...before.notes, ...now.notes } });

  const demo = loadAccount(guest);
  if (demo.playedSeeds.length > loadAccount(own).playedSeeds.length) saveAccount(own, demo);

  forgetPersonalData(guest);
}

/** Чего нет на сервере: после выхода это не вернуть. */
export function unsavedData(own: Store): string[] {
  const { start, notes, steps } = loadDevice(own);
  const losses: [boolean, string][] = [
    [Object.keys(loadProgress(own)).length > 0 || start !== null, 'уроки и уровень, которые ещё не перенеслись в учётную запись'],
    [loadAccount(own).playedSeeds.length > 0, 'демосчёт, который ты вёл до входа'],
    [Object.values(notes).some((note) => note.length > 0), 'твоя цель и записи о тратах'],
    [Object.values(steps).some((step) => step > 0), 'место, на котором ты остановился в уроке'],
  ];
  return losses.filter(([isLost]) => isLost).map(([, name]) => name);
}
