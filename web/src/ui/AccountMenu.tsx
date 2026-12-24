import type { AccountState } from '../account/useAccount';
import { href } from '../lib/route';

export function AccountMenu({ account, onLogout }: { account: AccountState; onLogout: () => void }) {
  if (account.status === 'guest') return <a className="account-link" href={href.login}>Войти</a>;
  if (account.status !== 'member') return null;
  return (
    <details className="account-menu">
      <summary><span>{account.user.name}</span></summary>
      <div className="account-menu-list">
        <a href={href.account}>Учётная запись</a>
        <button type="button" onClick={onLogout}>Выйти</button>
      </div>
    </details>
  );
}
