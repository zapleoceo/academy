import { useState } from 'react';
import { api, type Identity, type User } from '../account/api';
import { useAccount } from '../account/useAccount';
import { href } from '../lib/route';
import { PROVIDER_NAMES, ProviderButtons } from '../ui/ProviderButtons';
import { LoginButton, Unavailable } from '../ui/Unavailable';

const NOTICES: Record<string, string> = {
  linked: 'Готово: теперь можно входить и этим способом.',
  cancelled: 'Привязка отменена.',
  failed: 'Не получилось подтвердить вход. Попробуй ещё раз.',
};

const describe = ({ provider, label }: Identity): string =>
  label ? `${PROVIDER_NAMES[provider]}: ${label}` : PROVIDER_NAMES[provider];

type Run = (action: () => Promise<unknown>) => void;

function MergeOffer({ offer, run }: { offer: Identity; run: Run }) {
  return (
    <section className="task" role="alert">
      <h2>У тебя две учётные записи</h2>
      <p>
        {describe(offer)} уже ведёт в другую учётную запись. Можно объединить их: лучшие результаты уроков сложатся,
        открытые уроки останутся открытыми, а демосчёт останется тот, где больше сделок. Разъединить потом нельзя.
      </p>
      <div className="actions">
        <button type="button" className="button primary" onClick={() => run(api.merge)}>Объединить</button>
        <button type="button" className="button" onClick={() => run(api.cancelMerge)}>Не объединять</button>
      </div>
    </section>
  );
}

function DeleteAccount({ onDelete }: { onDelete: () => void }) {
  const [isAsking, setAsking] = useState(false);
  if (!isAsking) return <button type="button" className="link-button" onClick={() => setAsking(true)}>Удалить учётную запись</button>;
  return (
    <div className="task">
      <p>Прогресс, демосчёт и способы входа удалятся сразу, твои записи в этом браузере тоже. Вернуть их не получится.</p>
      <div className="actions">
        <button type="button" className="button" autoFocus onClick={() => onDelete()}>Удалить навсегда</button>
        <button type="button" className="button" onClick={() => setAsking(false)}>Отмена</button>
      </div>
    </div>
  );
}

interface AccountPageProps {
  notice: string | null;
  onChange: () => Promise<void>;
  onLeave: (action: () => Promise<unknown>) => void;
  onDelete: () => void;
}

function SignedIn({ user, notice, onChange, onLeave, onDelete }: AccountPageProps & { user: User }) {
  const account = useAccount();
  const [hasFailed, setFailed] = useState(false);
  const run: Run = (action) => {
    setFailed(false);
    action().then(onChange, (error: unknown) => {
      console.error('Действие с учётной записью не выполнено', error);
      setFailed(true);
    });
  };
  const linked = new Set(user.identities.map(({ provider }) => provider));
  const others = account.status === 'member' ? account.providers.filter((provider) => !linked.has(provider)) : [];
  const message = notice && NOTICES[notice];
  return (
    <div className="page narrow">
      <h1>Учётная запись</h1>
      <p className="lead">{user.name}</p>
      {message && <p className="notice login-notice" role="status">{message}</p>}
      {hasFailed && <p className="notice login-notice" role="alert">Не получилось. Проверь соединение и попробуй ещё раз.</p>}
      {user.mergeOffer && <MergeOffer offer={user.mergeOffer} run={run} />}
      <section className="account-section">
        <h2>Способы входа</h2>
        <ul>{user.identities.map((identity, index) => <li key={index}>{describe(identity)}</li>)}</ul>
        {others.length > 0 && !user.mergeOffer && <ProviderButtons providers={others} returnTo={href.account} link />}
      </section>
      <section className="account-section">
        <h2>Выход</h2>
        <p>Твои записи с этого устройства сотрутся. Если чего-то нет на сервере, сначала предупредим.</p>
        <div className="actions">
          <button type="button" className="button" onClick={() => onLeave(api.logout)}>Выйти</button>
          <button type="button" className="button" onClick={() => onLeave(api.logoutEverywhere)}>Выйти на всех устройствах</button>
        </div>
      </section>
      <section className="account-section">
        <h2>Данные</h2>
        <p><a href="./privacy.html">Какие данные хранятся</a></p>
        <DeleteAccount onDelete={onDelete} />
      </section>
    </div>
  );
}

export function AccountPage(props: AccountPageProps) {
  const account = useAccount();
  if (account.status === 'member') return <SignedIn user={account.user} {...props} />;
  return (
    <Unavailable overline="Учётная запись" title="Ты не в учётной записи" reason="Готовые уроки открыты без входа." details=""
      action={account.status === 'guest' && <LoginButton />} />
  );
}
