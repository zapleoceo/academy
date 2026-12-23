import { useEffect, useState } from 'react';
import { formatMoney, plural } from '../lib/number';
import { href } from '../lib/route';
import { browserStore } from '../lib/storage';
import { loadAccount, newAccount, saveAccount, type Account } from '../sim/account';
import { parseSeed, randomSeed } from '../sim/scenario';
import { ScenarioPlayer } from '../ui/ScenarioPlayer';
import { SeedForm } from '../ui/SeedForm';

const openScenario = (seed: number): void => {
  window.location.hash = href.scenario(seed);
};

function AccountHistory({ account, onReset }: { account: Account; onReset: () => void }) {
  const [isAsking, setAsking] = useState(false);
  const { deals, profitable } = account;
  return (
    <section className="account-history">
      <h2>История счёта</h2>
      <p>{deals} {plural(deals, 'сделка', 'сделки', 'сделок')}, в плюсе {profitable}</p>
      {isAsking ? (
        <div className="reset-confirm">
          <button type="button" className="button small" autoFocus onClick={() => { onReset(); setAsking(false); }}>Обнулить историю</button>
          <button type="button" className="link-button" onClick={() => setAsking(false)}>Отмена</button>
        </div>
      ) : <button type="button" className="link-button" onClick={() => setAsking(true)}>Сбросить счёт</button>}
    </section>
  );
}

export function DemoPage({ rawSeed }: { rawSeed: string | null }) {
  const seed = rawSeed === null ? null : parseSeed(rawSeed);
  const [account, setAccount] = useState(() => loadAccount(browserStore));
  const [resetCount, setResetCount] = useState(0);

  useEffect(() => {
    // Номер сразу попадает в адрес: обновление страницы вернёт тот же сценарий.
    if (seed === null) window.location.replace(href.scenario(randomSeed()));
  }, [seed]);

  const resetAccount = (): void => {
    const fresh = newAccount();
    saveAccount(browserStore, fresh);
    setAccount(fresh);
    setResetCount((count) => count + 1);
  };

  return (
    <div className="page">
      <div className="demo-head">
        <h1>Демо</h1>
        <p><span className="muted">Счёт</span> <strong data-testid="balance">{formatMoney(account.balance)}</strong></p>
        <p className="demo-label">Учебный случайный сценарий · виртуальные деньги</p>
      </div>
      {seed !== null && (
        <>
          <ScenarioPlayer key={`${seed}-${resetCount}`} seed={seed} account={account} onAccountChange={setAccount}
            onNewScenario={() => openScenario(randomSeed())} />
          <div className="demo-foot">
            <SeedForm key={`form-${seed}`} seed={seed} onOpen={openScenario} />
            <AccountHistory account={account} onReset={resetAccount} />
          </div>
        </>
      )}
    </div>
  );
}
