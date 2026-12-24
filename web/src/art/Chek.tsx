import type { ReactNode } from 'react';
import type { Mood } from './moods';

const INK = '#1d2440';
const PAPER = '#fffdf6';

const eyes = (rx: number, ry: number, r: number) => (
  <g className="chek-eyes">
    <g fill={PAPER} stroke="none"><ellipse cx="-42" cy="-60" rx={rx} ry={ry} /><ellipse cx="42" cy="-60" rx={rx} ry={ry} /></g>
    <g className="chek-pupils" fill={INK} stroke="none"><circle cx="-42" cy="-60" r={r} /><circle cx="42" cy="-60" r={r} /></g>
  </g>
);

const EYES: Record<Mood, ReactNode> = {
  calm: eyes(19, 25, 10),
  happy: <path d="M-62-54C-56-78-28-78-22-54M22-54C28-78 56-78 62-54" stroke={PAPER} strokeWidth="9" fill="none" />,
  wow: eyes(24, 29, 9),
  sad: eyes(17, 20, 10),
  think: eyes(18, 15, 9),
};

const BROWS: Record<Mood, string> = {
  calm: 'M-62-96C-52-103-36-103-26-97M26-97C36-103 52-103 62-96',
  happy: 'M-64-92C-52-104-34-104-24-96M24-96C34-104 52-104 64-92',
  wow: 'M-64-99C-52-106-34-106-22-99M22-99C34-106 52-106 64-99',
  sad: 'M-64-84C-54-92-38-99-26-98M26-98C38-99 54-92 64-84',
  think: 'M-64-86C-52-88-36-87-24-82M22-92C34-104 52-104 64-95',
};

const MOUTHS: Record<Mood, ReactNode> = {
  calm: <path d="M-18-24C-8-15 10-15 20-24" fill="none" />,
  happy: <path d="M-26-30C-18-6 18-6 26-30Z" fill="#f2643d" />,
  wow: <ellipse cx="0" cy="-20" rx="10" ry="12" fill="#f2643d" />,
  sad: <path d="M-18-14C-8-25 10-25 20-14" fill="none" />,
  think: <path d="M-14-19C-4-22 8-22 18-17" fill="none" />,
};

/** Ведущий: кассовый аппарат, который печатает свои реплики на ленте. */
export function Chek({ mood = 'calm', isTalking = false }: { mood?: Mood; isTalking?: boolean }) {
  return (
    <svg className="chek" data-mood={mood} data-talking={isTalking} viewBox="-190 -146 380 346" aria-hidden="true">
      <g stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <g className="chek-arm">
          <path d="M-120 72C-168 62-176 20-150-12" fill="none" strokeWidth="24" />
          <path d="M-120 72C-168 62-176 20-150-12" fill="none" className="chek-sleeve" strokeWidth="14" />
          <circle cx="-147" cy="-20" r="18" fill={PAPER} /><path d="M-150-37V-50M-138-34-132-46" strokeWidth="10" /><path d="M-150-37V-50M-138-34-132-46" strokeWidth="4" stroke={PAPER} />
        </g>
        <path d="M124 72C158 84 172 108 152 134" fill="none" strokeWidth="24" />
        <path d="M124 72C158 84 172 108 152 134" fill="none" className="chek-sleeve" strokeWidth="14" />
        <circle cx="148" cy="140" r="18" fill={PAPER} />
        <path d="M-112 20H112L138 150H-138Z" className="chek-body" />
        <path d="M-138 150H138V188Q138 196 130 196H-130Q-138 196-138 188Z" className="chek-drawer" />
        <path d="M-26 172H26" stroke="#ffdf57" strokeWidth="9" />
        <g strokeWidth="3.500">
          {[0, 1, 2].flatMap((row) => [0, 1, 2, 3, 4].map((column) => (
            <rect key={`${row}${column}`} x={-86 + column * 36 - row * 4 + column * row * 2} y={46 + row * 31} width="28" height="20" rx="7"
              fill={row === 0 && column === 0 ? '#ffdf57' : row === 2 && column === 4 ? '#f2643d' : PAPER} />
          )))}
        </g>
        <g className="chek-head">
          <rect x="-122" y="-132" width="244" height="156" rx="32" fill="#ffdf57" />
          <path d="M-119-2V-8M119-2C119 14 106 21 90 21H-90C-106 21-119 14-119-2" fill="#f4b93a" stroke="none" />
          <rect x="-122" y="-132" width="244" height="156" rx="32" fill="none" />
          <path d="M-66-132H66" strokeWidth="11" />
          <rect x="-101" y="-113" width="202" height="114" rx="19" fill={INK} />
          <path d="M-88-60C-88-90-80-100-58-101" stroke="#4a5480" fill="none" strokeWidth="4" />
          {EYES[mood]}
          <path d={BROWS[mood]} stroke="#ffdf57" fill="none" strokeWidth="6" />
          <g className="chek-mouth" stroke={PAPER} strokeWidth="5">{MOUTHS[mood]}</g>
        </g>
      </g>
    </svg>
  );
}
