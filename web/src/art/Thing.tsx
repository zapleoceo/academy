import type { ReactNode } from 'react';

const PAPER = '#fffdf6';
const BLUE = '#2e46e6';
const YELLOW = '#ffdf57';
const CORAL = '#f2643d';
const GREEN = '#1f9468';
const SKY = '#c9d3f5';
const WOOD = '#f0c9a0';

/** Предметы для заданий, в одном стиле с картинками уроков. Поле 64×64. */
const THINGS = {
  coffee: <><path d="M16 20H48L44 58H20Z" fill={PAPER} /><path d="M18 32H46L44.500 46H19.500Z" fill="#a9683c" /><path d="M13 13H51V21H13Z" fill={BLUE} /><path d="M20 6H44V13H20Z" fill={BLUE} /></>,
  bag: <><path d="M12 22H52L55 58H9Z" fill={YELLOW} /><path d="M12 22H52L53 34H11Z" fill="#f4b93a" /><path d="M22 28V18C22 5 42 5 42 18V28" fill="none" /></>,
  house: <><path d="M12 28V57H52V28" fill={PAPER} /><path d="M6 31 32 8 58 31Z" fill={CORAL} /><path d="M27 57V41H38V57" fill={BLUE} /><path d="M17 36H22V42H17ZM43 36H48V42H43Z" fill={YELLOW} /></>,
  bulb: <><path d="M32 6C18 6 12 17 15 27 17 34 23 37 23 45H41C41 37 47 34 49 27 52 17 46 6 32 6Z" fill={YELLOW} /><path d="M24 45H40V56H24Z" fill={SKY} /><path d="M24 50H40M27 28 32 33 37 28M32 33V45" fill="none" /></>,
  music: <><path d="M14 8H50V56H14Z" fill={BLUE} /><path d="M27 42V20L43 17V38" fill="none" stroke={PAPER} strokeWidth="4" /><circle cx="23" cy="42" r="5" fill={PAPER} stroke="none" /><circle cx="39" cy="39" r="5" fill={PAPER} stroke="none" /></>,
  taxi: <><path d="M26 11H38V18H26Z" fill={PAPER} /><path d="M7 46V34L15 31 20 18H44L49 31 57 34V46Z" fill={YELLOW} /><path d="M20 31 24 22H40L44 31Z" fill={SKY} /><circle cx="18" cy="48" r="7" fill="#2b3350" /><circle cx="46" cy="48" r="7" fill="#2b3350" /></>,
  milk: <><path d="M10 24 18 10H34L42 24V57H10Z" fill={PAPER} /><path d="M10 32H42V45H10Z" fill={BLUE} /><path d="M18 10V5H34V10M10 24H42" fill="none" /><path d="M36 58C32 46 40 38 48 38S64 46 58 58Z" fill={WOOD} /></>,
  bus: <><path d="M10 12H54V50H10Z" fill={GREEN} /><path d="M15 18H30V32H15ZM34 18H49V32H34Z" fill={SKY} /><path d="M10 40H54" /><circle cx="20" cy="51" r="6" fill="#2b3350" /><circle cx="44" cy="51" r="6" fill="#2b3350" /></>,
  card: <><path d="M5 16H59V50H5Z" fill={CORAL} /><path d="M5 23H59V31H5Z" fill="#2b3350" /><path d="M11 41H26" stroke={PAPER} strokeWidth="4" /><path d="M43 38H53V45H43Z" fill={YELLOW} /></>,
  gift: <><path d="M10 28H54V57H10Z" fill={CORAL} /><path d="M6 19H58V29H6Z" fill={YELLOW} /><path d="M27 19H37V57H27Z" fill={BLUE} /><path d="M32 19C20 19 16 5 25 6 31 7 32 19 32 19S33 7 39 6C48 5 44 19 32 19Z" fill={PAPER} /></>,
  note: <><path d="M12 8H46L52 14V56H12Z" fill={PAPER} /><path d="M12 8H20V56H12Z" fill={YELLOW} /><path d="M26 22H45M26 32H45M26 42H38" fill="none" /></>,
  table: <><path d="M7 12H57V52H7Z" fill={PAPER} /><path d="M7 12H57V22H7Z" fill={GREEN} /><path d="M7 32H57M7 42H57M24 12V52M41 12V52" fill="none" /></>,
  phone: <><path d="M19 5H45Q48 5 48 8V56Q48 59 45 59H19Q16 59 16 56V8Q16 5 19 5Z" fill="#2b3350" /><path d="M20 12H44V50H20Z" fill={SKY} /><path d="M25 40V32M32 40V24M39 40V19" stroke={BLUE} strokeWidth="5" /></>,
  chat: <><path d="M6 10H46V38H22L12 48V38H6Z" fill={BLUE} /><path d="M24 26H58V50H52V58L43 50H24Z" fill={PAPER} /><path d="M31 38H33M40 38H42M49 38H51" strokeWidth="4" /></>,
  screen: <><path d="M5 10H59V47H5Z" fill="#2b3350" /><path d="M10 15H54V42H10Z" fill={PAPER} /><path d="M17 36V26M17 24V20M27 34V21M37 38V28M47 31V19" /><path d="M14 26H20V33H14ZM44 21H50V29H44Z" fill={GREEN} /><path d="M24 23H30V31H24ZM34 29H40V36H34Z" fill={CORAL} /><path d="M24 47H40L44 57H20Z" fill={SKY} /></>,
  star: <><path d="M9 6H55V58H9Z" fill={YELLOW} /><path d="M32 13 37 25 50 26 40 34 43 47 32 40 21 47 24 34 14 26 27 25Z" fill={CORAL} /><path d="M20 53H44" fill="none" /></>,
  pillow: <path d="M6 14C20 19 26 14 32 14S46 19 58 14C53 28 55 32 55 36S53 44 58 54C46 49 38 53 32 53S18 49 6 54C11 44 9 40 9 36S11 28 6 14Z" fill="#fbe3c0" />,
  plant: <><path d="M32 42C32 28 30 22 32 14" fill="none" /><path d="M32 28C18 30 10 22 10 12 24 10 32 16 32 28ZM32 22C32 10 42 4 54 6 55 18 46 24 32 22Z" fill={GREEN} /><path d="M16 40H48L44 59H20Z" fill={CORAL} /></>,
  shield: <><path d="M32 5 55 13C55 36 48 51 32 59 16 51 9 36 9 13Z" fill={BLUE} /><path d="M21 31 29 40 44 22" stroke={PAPER} strokeWidth="6" fill="none" /></>,
  laptop: <><path d="M12 12H52V44H12Z" fill="#2b3350" /><path d="M17 17H47V39H17Z" fill={SKY} /><path d="M4 46H60L56 54H8Z" fill={PAPER} /></>,
  book: <><path d="M32 16C24 9 14 8 6 11V52C14 49 24 50 32 57 40 50 50 49 58 52V11C50 8 40 9 32 16Z" fill={PAPER} /><path d="M32 16V57M13 21 25 24M13 30 25 33M39 24 51 21M39 33 51 30" fill="none" /></>,
  wallet: <><path d="M10 18 44 8V18" fill={GREEN} /><path d="M6 18H54V54H6Z" fill={BLUE} /><path d="M38 30H60V43H38Q34 43 34 36.500T38 30Z" fill={YELLOW} /><circle cx="43" cy="36.500" r="2" /></>,
  coin: <><circle cx="32" cy="32" r="26" fill="#f4b93a" /><circle cx="32" cy="32" r="19" fill={YELLOW} stroke="#c98a1b" /><path d="M23 23H41M23 30H41M32 30V44" fill="none" strokeWidth="4" /></>,
} satisfies Record<string, ReactNode>;

export type ThingName = keyof typeof THINGS;

export function Thing({ name, className }: { name: ThingName; className?: string }) {
  return (
    <svg className={`thing ${className ?? ''}`} viewBox="0 0 64 64" aria-hidden="true">
      <g stroke="#1d2440" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="#1d2440">{THINGS[name]}</g>
    </svg>
  );
}
