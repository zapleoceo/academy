import { useAccount } from '../account/useAccount';
import { Artem } from '../art/Artem';
import type { CatalogLesson } from '../content/catalog';
import { lessonBefore } from '../course/access';
import type { Course } from '../course/useCourse';
import { href } from '../lib/route';
import { districtClass, moduleOf } from '../street/districts';
import { Shop } from '../street/Shop';
import { storefrontOf } from '../street/storefronts';

/** Лавка ещё закрыта: по прямой ссылке объясняем почему и куда идти. */
export function LockedLesson({ lesson: { id, status, title }, course }: { lesson: CatalogLesson; course: Course }) {
  const isLocked = course.access(id) === 'locked';
  const current = course.current;
  /** Текст этого урока уже есть на сервере, но открывается он только в учётной записи. */
  const account = useAccount();
  const hasTextAfterLogin = account.status === 'guest' && isLocked;
  const hasSavedAnswers = isLocked && account.status === 'guest' && account.hasSavedAnswers === true;
  return (
    <div className={`locked-page ${districtClass(moduleOf(id))}`}>
      <Shop id={id} shutter={isLocked ? 0.72 : 0.5} />
      <Artem crop="full" mood="think" />
      <div>
        <p className="overline">Урок {id}</p>
        <h1>{title}</h1>
        <p className="lead">
          {isLocked
            ? <><strong>Ставня пока опущена.</strong>{!hasSavedAnswers && (hasTextAfterLogin ? ' Войди, чтобы продолжить обучение.' : ` Урок откроется после урока ${lessonBefore(id)}.`)}</>
            : <><strong>Ты дошёл сюда, но урок ещё собирают.</strong> Пройти его пока нельзя, и следующий он тоже не откроет.</>}
          {hasSavedAnswers && ' Твои ответы сохранены в этом браузере и засчитаются после входа.'}
          {isLocked && status === 'preparing' && ' Сам урок ещё готовится.'}
          {hasTextAfterLogin && ' В учётной записи уроки открываются по порядку.'}
        </p>
        <div className="actions">
          {hasSavedAnswers
            ? <a className="button primary" href={href.login}>Войти</a>
            : isLocked && current !== id
              ? <a className="button primary" href={href.lesson(current)}>Твой урок: {storefrontOf(current).sign}</a>
              : <a className="button primary" href={href.demo}>Потренироваться в демо</a>}
          <a className="button" href={href.lessons}>На улицу</a>
          {hasTextAfterLogin && !hasSavedAnswers && <a className="button" href={href.login}>Войти</a>}
        </div>
      </div>
    </div>
  );
}
