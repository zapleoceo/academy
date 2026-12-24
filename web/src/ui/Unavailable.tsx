import type { ReactNode } from 'react';
import { useAccount } from '../account/useAccount';
import { href } from '../lib/route';

interface UnavailableProps {
  overline: string;
  title: string;
  /** Что именно недоступно и почему. */
  reason: string;
  details: string;
  /** Главная кнопка вместо демо. */
  action?: ReactNode;
  children?: ReactNode;
}

export function Unavailable({ overline, title, reason, details, action, children }: UnavailableProps) {
  return (
    <div className="page narrow">
      <p className="overline">{overline}</p>
      <h1>{title}</h1>
      <p className="lead"><strong>{reason}</strong>{' '}{details}{' '}Демо и калькуляторы уже работают.</p>
      <div className="actions">
        {action || <a className="button primary" href={href.demo}>Открыть демо</a>}
        <a className="button" href={href.calculators}>К калькуляторам</a>
      </div>
      {children}
    </div>
  );
}

/** Почему урок или тест закрыт: короткая строка для списка. */
export function useLockedNote(): string {
  const { status } = useAccount();
  if (status === 'member') return 'Откроется после предыдущего урока';
  return status === 'guest' ? 'Откроется после входа' : 'Откроется, когда появится вход';
}

export const LoginButton = () => <a className="button primary" href={href.login}>Войти</a>;
