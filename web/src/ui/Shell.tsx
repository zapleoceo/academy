import type { ReactNode, RefObject } from 'react';
import type { AccountState } from '../account/useAccount';
import { href, type Route } from '../lib/route';
import { StreetFoot } from '../street/StreetFoot';
import { AccountMenu } from './AccountMenu';
import { CalculatorIcon, DemoIcon, HomeIcon, LessonsIcon } from './icons';
import { TransferNotice } from './TransferNotice';

const SECTIONS: { title: string; to: string; Icon: () => ReactNode; pages: Route['page'][] }[] = [
  { title: 'Главная', to: href.home, Icon: HomeIcon, pages: ['home', 'start'] },
  { title: 'Уроки', to: href.lessons, Icon: LessonsIcon, pages: ['lessons', 'lesson', 'lessonText', 'moduleTest'] },
  { title: 'Демо', to: href.demo, Icon: DemoIcon, pages: ['demo'] },
  { title: 'Расчёты', to: href.calculators, Icon: CalculatorIcon, pages: ['calculators', 'calculator'] },
];

/** Страницы, залитые цветом от края до края. */
const WIDE_PAGES: Route['page'][] = ['home', 'lessons', 'start'];

interface ShellProps {
  page: Route['page'];
  mainRef: RefObject<HTMLElement | null>;
  persistent: boolean;
  account: AccountState;
  onLogout: () => void;
  onRetryTransfer: () => Promise<void>;
  /** Выходил, когда сеанс уже закончился: личное с устройства всё равно стёрто. */
  isErased?: boolean;
  /** Урок занимает весь экран: шапки и меню нет. */
  isImmersive?: boolean;
  teacher?: ReactNode;
  children: ReactNode;
}

export function Shell({ page, mainRef, persistent, account, onLogout, onRetryTransfer, isErased = false, isImmersive = false, teacher, children }: ShellProps) {
  const skipToMain = (): void => mainRef.current?.focus();
  return (
    <div className="shell" data-page={page} data-immersive={isImmersive}>
      <button type="button" className="skip-link" onClick={skipToMain}>К содержанию</button>
      {!isImmersive && (
        <header className="site-header">
          <a className="brand" href={href.home}>
            <img src="./icon.svg" alt="" width="32" height="32" />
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
          <AccountMenu account={account} onLogout={onLogout} />
        </header>
      )}
      <main ref={mainRef} tabIndex={-1} data-wide={isImmersive || WIDE_PAGES.includes(page)}>
        {account.status === 'failed' && (
          <p className="notice site-notice" role="status">
            Сервер академии не отвечает: вход и закрытые уроки временно недоступны. Сохранённый прогресс цел, обнови страницу позже.
          </p>
        )}
        {isErased && account.status !== 'member' && (
          <p className="notice site-notice" role="status">
            Ты уже вышел, на этом устройстве всё стёрто. Чтобы выйти и на остальных, войди и нажми «Выйти на всех устройствах» ещё раз.
          </p>
        )}
        {!isErased && account.status === 'guest' && account.isExpired && page !== 'login' && (
          <p className="notice site-notice" role="status">
            Ты больше не в учётной записи: сеанс закончился или выход был в другой вкладке. <a href={href.login}>Войди ещё раз</a>, чтобы продолжить.
          </p>
        )}
        {account.status === 'member' && account.isTransferPending && <TransferNotice onRetry={onRetryTransfer} />}
        {!persistent && account.status !== 'member' && (
          <p className="notice site-notice" role="status">
            Браузер не разрешает сохранять данные. Прогресс и демосчёт пропадут, когда закроешь вкладку.
          </p>
        )}
        {children}
      </main>
      {!isImmersive && !WIDE_PAGES.includes(page) && <StreetFoot />}
      {teacher}
    </div>
  );
}
