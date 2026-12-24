import { useEffect, useRef } from 'react';

interface LeaveDialogProps {
  /** Чего нет на сервере. Пусто: предупреждать не о чем, окно показывает только сбой. */
  losses: readonly string[];
  hasFailed: boolean;
  onLeave: () => void;
  onStay: () => void;
}

/** Последний вопрос перед выходом: личное с устройства сотрётся. */
export function LeaveDialog({ losses, hasFailed, onLeave, onStay }: LeaveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="leave" aria-labelledby="leave-title" onClose={onStay}>
      <h2 id="leave-title">{losses.length > 0 ? 'Это сотрётся при выходе' : 'Не получилось'}</h2>
      {losses.length > 0 && (
        <>
          <p>На сервере этого нет, только в этом браузере:</p>
          <ul>{losses.map((loss) => <li key={loss}>{loss}</li>)}</ul>
          <p>Остальное сохранено в твоей учётной записи.</p>
        </>
      )}
      {hasFailed && <p className="notice" role="alert">Сервер не ответил, ты всё ещё в учётной записи. Проверь соединение и попробуй ещё раз.</p>}
      <div className="actions">
        <button type="button" className="button primary" autoFocus onClick={() => dialog.current?.close()}>Остаться</button>
        <button type="button" className="button" onClick={onLeave}>{losses.length > 0 ? 'Выйти и стереть' : 'Повторить'}</button>
      </div>
    </dialog>
  );
}
