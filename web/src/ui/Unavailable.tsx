import type { ReactNode } from 'react';
import { href } from '../lib/route';

interface UnavailableProps {
  overline: string;
  title: string;
  /** Что именно недоступно и почему. */
  reason: string;
  details: string;
  children?: ReactNode;
}

export function Unavailable({ overline, title, reason, details, children }: UnavailableProps) {
  return (
    <div className="page narrow">
      <p className="overline">{overline}</p>
      <h1>{title}</h1>
      <p className="lead"><strong>{reason}</strong>{' '}{details}{' '}Демо и калькуляторы уже работают.</p>
      <div className="actions">
        <a className="button primary" href={href.demo}>Открыть демо</a>
        <a className="button" href={href.calculators}>К калькуляторам</a>
      </div>
      {children}
    </div>
  );
}

export const LOCKED_NOTE = 'Откроется, когда появится вход';
