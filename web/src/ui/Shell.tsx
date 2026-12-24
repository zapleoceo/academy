import type { ReactNode, RefObject } from 'react';
import type { AccountState } from '../account/useAccount';
import { href, type Route } from '../lib/route';
import { AccountMenu } from './AccountMenu';
import { CalculatorIcon, DemoIcon, HomeIcon, LessonsIcon } from './icons';

const SECTIONS: { title: string; to: string; Icon: () => ReactNode; pages: Route['page'][] }[] = [
  { title: 'Главная', to: href.home, Icon: HomeIcon, pages: ['home'] },
  { title: 'Уроки', to: href.lessons, Icon: LessonsIcon, pages: ['lessons', 'lesson', 'moduleTest'] },
  { title: 'Демо', to: href.demo, Icon: DemoIcon, pages: ['demo'] },
  { title: 'Расчёты', to: href.calculators, Icon: CalculatorIcon, pages: ['calculators', 'calculator'] },
];

interface ShellProps {
  page: Route['page'];
  mainRef: RefObject<HTMLElement | null>;
  persistent: boolean;
  account: AccountState;
  onLogout: () => void;
  children: ReactNode;
}

export function Shell({ page, mainRef, persistent, account, onLogout, children }: ShellProps) {
  const skipToMain = (): void => mainRef.current?.focus();
  return (
    <>
      <button type="button" className="skip-link" onClick={skipToMain}>К содержанию</button>
      <header className="site-header">
        <a className="brand" href={href.home}>
          <img src="./icon.svg" alt="" width="28" height="28" />
          Шаг к рынку
        </a>
        <nav className="site-nav" aria-label="Разделы">
          {SECTIONS.map(({ title, to, Icon, pages }) => (
            <a key={to} href={to} aria-current={pages.includes(page) ? 'page' : undefined}>
              <Icon />
              <span>{title}</span>
            </a>
          ))}
        </nav>
        <AccountMenu key={page} account={account} onLogout={onLogout} />
      </header>
      <main ref={mainRef} tabIndex={-1}>
        {account.status === 'failed' && (
          <p className="notice" role="status">
            Сервер академии не отвечает: вход и закрытые уроки временно недоступны. Сохранённый прогресс цел, обнови страницу позже.
          </p>
        )}
        {!persistent && account.status !== 'member' && (
          <p className="notice" role="status">
            Браузер не разрешает сохранять данные. Прогресс и демосчёт пропадут, когда закроешь вкладку.
          </p>
        )}
        {children}
      </main>
    </>
  );
}
