import { useState } from 'react';
import { api, type ProviderId } from '../account/api';

export const PROVIDER_NAMES: Record<ProviderId, string> = { google: 'Google', telegram: 'Telegram' };

interface ProviderButtonsProps {
  providers: ProviderId[];
  returnTo: string;
  /** true: привязать к текущей учётной записи, а не войти. */
  link?: boolean;
}

export function ProviderButtons({ providers, returnTo, link = false }: ProviderButtonsProps) {
  const [state, setState] = useState<'idle' | 'leaving' | 'failed'>('idle');

  const start = async (provider: ProviderId): Promise<void> => {
    setState('leaving');
    try {
      const { url } = await api.startLogin(provider, returnTo, link);
      window.location.assign(url);
    } catch (error) {
      console.error('Вход не начался', error);
      setState('failed');
    }
  };

  return (
    <div className="provider-buttons">
      {providers.map((provider) => (
        <button key={provider} type="button" className={link ? 'button' : 'button primary'} disabled={state === 'leaving'}
          onClick={() => void start(provider)}>
          {link ? `Привязать ${PROVIDER_NAMES[provider]}` : `Войти через ${PROVIDER_NAMES[provider]}`}
        </button>
      ))}
      {state === 'failed' && <p className="notice" role="alert">Сервер не ответил. Попробуй ещё раз.</p>}
    </div>
  );
}
