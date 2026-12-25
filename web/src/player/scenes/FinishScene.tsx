import type { CSSProperties } from 'react';
import { Artem } from '../../art/Artem';
import type { FinishStep } from '../../content/steps';
import type { Notes } from '../../course/deviceState';
import { Shop } from '../../street/Shop';
import { storefrontOf } from '../../street/storefronts';
import { downloadReminder } from '../reminder';

const SHOWER = Array.from({ length: 22 }, (_, index) => index);

interface FinishSceneProps {
  step: FinishStep;
  lessonId: string;
  nextId: string | null;
  isNextReady: boolean;
  testModule: string | null;
  notes: Notes;
}

/** Награда: следующая ставня поднимается, и Артём идёт к ней. */
export function FinishScene({ step: { facts, reminder }, lessonId, nextId, isNextReady, testModule, notes }: FinishSceneProps) {
  return (
    <div className="finish">
      <span className="shower" aria-hidden="true">{SHOWER.map((coin) => <i key={coin} style={{ '--i': coin, '--x': (coin * 37) % 100 } as CSSProperties} />)}</span>
      <div className="finish-street">
        <Shop id={lessonId} shutter={0} className="finish-now" />
        <Artem crop="full" mood="happy" isWalking className="finish-artem" />
        {nextId && <Shop id={nextId} shutter={isNextReady ? 0 : 0.5} isOpening />}
      </div>
      <div className="finish-side">
        <ul className="facts">
          {facts.map(({ value, text }) => <li key={text}><strong>{value}</strong><span>{text}</span></li>)}
          {lessonId === '0.1' && notes.goal && <li><strong>Цель</strong><span>{notes.goal.toLowerCase()}{notes.reason && `: чтобы ${notes.reason}`}</span></li>}
        </ul>
        {testModule && <p className="finish-next"><strong>Открылся итоговый тест модуля {testModule}.</strong> Пять вопросов по всему кварталу.</p>}
        {nextId && (
          <p className="finish-next">
            <strong>{isNextReady ? 'Открылся' : 'Дальше по улице'} урок {nextId} «{storefrontOf(nextId).sign.replace(/[«»]/g, '')}».</strong>
            {!isNextReady && ' Его ещё собирают, пройти его пока нельзя.'}
          </p>
        )}
        {reminder && <button type="button" className="button" onClick={() => downloadReminder(reminder)}>Напомнить через {reminder.days} дней</button>}
      </div>
    </div>
  );
}
