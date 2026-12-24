import { useState } from 'react';

/** Перенос после входа сорвался: данные целы, ученик может повторить. */
export function TransferNotice({ onRetry }: { onRetry: () => Promise<void> }) {
  const [isBusy, setBusy] = useState(false);
  const retry = (): void => {
    setBusy(true);
    void onRetry().finally(() => setBusy(false));
  };
  return (
    <div className="notice site-notice transfer-notice" role="status">
      <p>Пройденное до входа пока не перенеслось в учётную запись. Оно цело, хранится в этом браузере и достанется только тебе.</p>
      <button type="button" className="button" disabled={isBusy} onClick={retry}>{isBusy ? 'Переносим…' : 'Повторить перенос'}</button>
    </div>
  );
}
