import type { ReactNode } from 'react';
import type { Mood } from './moods';

const INK = '#1d2440';
const pupils = (left: number, right: number, y: number) => (
  <g fill={INK} stroke="none"><circle cx={left} cy={y} r="2.4" /><circle cx={right} cy={y} r="2.4" /></g>
);

/** Лица повторяют Артёма с одобренных картинок уроков. */
const FACES: Record<Mood, ReactNode> = {
  calm: <><path d="M-13-8C-10-10-7-10-5-8M5-8C7-10 10-10 13-8M2 2C5 6 4 8 0 8M-6 17C-2 18.500 3 18.500 7 16" />{pupils(-7, 9, 1)}</>,
  happy: <><path d="M-14-8C-11-11-7-11-5-9M5-9C7-11 11-11 14-8M1 2C4 6 3 8-1 8M-13 1C-11-3-6-3-4 1M5 1C7-3 12-3 14 1" /><path d="M-10 14C-5 25 6 25 11 14Z" fill="#fffdf6" /></>,
  wow: <><path d="M-14-10C-11-13-7-13-5-11M5-11C7-13 11-13 14-10M0 3C3 6 2 8-2 8" /><g fill="#fff" strokeWidth="1.3"><circle cx="-9" cy="-2" r="4.600" /><circle cx="9" cy="-2" r="4.600" /></g>{pupils(-9, 9, -1)}<ellipse cx="0" cy="18.500" rx="4.200" ry="5" fill="#7a2f2a" /></>,
  sad: <><path d="M-14-6C-11-9-8-10-5-10M5-10C8-10 11-9 14-6M1 3C4 7 3 9-1 9M-7 20C-3 15.500 4 15.500 8 20" />{pupils(-8, 8, 2)}</>,
  think: <><path d="M-14-6C-11-8-8-7-6-5M4-9C6-13 10-13 13-10M-2 3C-5 7-4 9 0 9M-6 18C-2 16.500 2 16.500 7 18" />{pupils(-11.500, 5.500, 0)}</>,
};

interface ArtemProps {
  mood?: Mood;
  /** bust: по пояс, full: в полный рост. */
  crop?: 'bust' | 'full';
  isWalking?: boolean;
  className?: string;
}

export function Artem({ mood = 'calm', crop = 'bust', isWalking = false, className }: ArtemProps) {
  return (
    <svg className={`artem ${className ?? ''}`} data-walking={isWalking} viewBox={crop === 'bust' ? '-56 -46 112 156' : '-56 -46 112 262'} aria-hidden="true">
      <g stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {crop === 'full' && (
          <>
            <g className="artem-leg"><path d="M-30 122H-2V196H-28Z" fill="#2b3350" /><path d="M-29 194H-2V210H-42C-42 200-36 196-29 194Z" fill="#fffdf6" /></g>
            <g className="artem-leg second"><path d="M2 122H30L28 196H2Z" fill="#2b3350" /><path d="M2 194H29C36 196 42 200 42 210H2Z" fill="#fffdf6" /></g>
          </>
        )}
        <path d="M-11 24V48H12V24" fill="#d99c76" />
        <path d="M-14 40C-34 45-44 54-45 74L-44 128H46L44 72C42 54 34 45 14 40 9 51-9 51-14 40Z" fill="#2e46e6" />
        <path d="M-28 128 -29 82M30 128 29 82" fill="none" />
        <path d="M-14 40C-17 43-17 48-15 50-7 57 9 57 16 50 18 48 18 43 14 40 9 51-9 51-14 40Z" fill="#2336bd" />
        <path d="M-6 57-7 70M7 57 8 70" stroke="#fff" fill="none" />
        <g className="artem-head">
          <path d="M-21-2C-27-4-28 9-20 10M21-2C27-4 28 9 20 10M-21-12C-20-32 20-32 21-12L20 8C18 22 9 30 0 30-9 30-18 22-20 8Z" fill="#e8b591" />
          <path d="M-20 8C-18 22-9 30 0 30 9 30 18 22 20 8 15 13 10 10 0 10-10 10-15 13-20 8Z" fill="#d39f7e" stroke="none" />
          <path d="M-20 8C-18 22-9 30 0 30 9 30 18 22 20 8" fill="none" />
          <path d="M-22-2C-28-28-14-40 2-38 6-42 28-36 22-2 20-8 20-14 16-18 4-13-8-14-14-20-19-15-20-8-22-2Z" fill="#3a2a24" />
          <g fill="none">{FACES[mood]}</g>
        </g>
      </g>
    </svg>
  );
}
