import { useAccount } from '../account/useAccount';
import { href } from '../lib/route';
import { ProviderButtons } from '../ui/ProviderButtons';
import { Unavailable } from '../ui/Unavailable';

const NOTICES: Record<string, string> = {
  cancelled: 'Вход отменён. Можно попробовать ещё раз.',
  expired: 'Эта попытка входа устарела. Начни вход заново.',
  failed: 'Не получилось подтвердить вход. Попробуй ещё раз или выбери другой способ.',
};

export function LoginPage({ notice, returnTo }: { notice: string | null; returnTo: string }) {
  const account = useAccount();
  if (account.status === 'member') {
    return (
      <div className="page narrow">
        <h1>Вход выполнен</h1>
        <p className="lead">Прогресс сохраняется в твоей учётной записи.</p>
        <div className="actions"><a className="button primary" href={href.lessons}>К урокам</a></div>
      </div>
    );
  }
  if (account.status !== 'guest') {
    return <Unavailable overline="Вход" title="Вход пока не работает" reason="Первый урок открыт и так." details="" />;
  }
  const message = notice && NOTICES[notice];
  return (
    <div className="page narrow">
      <h1>Вход</h1>
      <p className="lead">Уроки открываются по порядку, прогресс сохраняется и доступен с любого устройства. Пароль не нужен.</p>
      {message && <p className="notice login-notice" role="alert">{message}</p>}
      <ProviderButtons providers={account.providers} returnTo={returnTo} />
      <p className="muted lesson-note">
        При первом входе учётная запись создаётся сама. То, что уже пройдено в этом браузере, перейдёт в неё.
        {' '}<a href="./privacy.html">Какие данные хранятся</a>
      </p>
    </div>
  );
}
