import type { CSSProperties, ReactNode } from 'react';
import { pictureOf, storefrontOf, type Roof } from './storefronts';

const ROOFS: Record<Roof, string> = {
  gable: 'M0 100 50 6 100 100Z',
  flat: 'M0 100V62H100V100Z',
  dome: 'M6 100C6 30 30 8 50 8S94 30 94 100Z',
  step: 'M0 100V70H18V42H36V14H64V42H82V70H100V100Z',
  columns: 'M0 100V74L50 20 100 74V100ZM0 78H100',
  slope: 'M0 100V20L100 66V100Z',
};
const SCALLOPS = [0, 1, 2, 3, 4, 5, 6, 7];

export function Awning({ count = SCALLOPS.length, colors }: { count?: number; colors: (index: number) => string }) {
  return (
    <svg className="awning" viewBox={`0 0 ${count * 20} 40`} preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <path key={index} d={`M${index * 20} 0h20v25a10 13 0 0 1-20 0z`} fill={colors(index)} />
      ))}
    </svg>
  );
}

interface ShopProps {
  id: string;
  /** Насколько опущена ставня: 0 открыта, 1 закрыта. */
  shutter: number;
  /** Поднять ставню на глазах у ученика. */
  isOpening?: boolean;
  sign?: string;
  /** Пустая строка: ставня без надписи. */
  teaser?: string;
  children?: ReactNode;
  className?: string;
}

/** Лавка одного урока: крыша, этажи, вывеска, козырёк и витрина с картинкой за ставней. */
export function Shop({ id, shutter, isOpening = false, sign, teaser, children, className }: ShopProps) {
  const front = storefrontOf(id);
  const picture = pictureOf(id);
  const style = { '--wall': front.wall, '--awn': front.awning, '--shut': shutter, '--focus': `${front.focus ?? 50}%` } as CSSProperties;
  return (
    <span className={`shop ${className ?? ''}`} style={style} data-opening={isOpening}>
      <svg className="shop-roof" data-roof={front.roof} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={ROOFS[front.roof]} /></svg>
      {front.floors > 0 && <span className="shop-floors" style={{ '--floors': front.floors } as CSSProperties} />}
      <span className="shop-sign">{sign ?? front.sign}</span>
      <Awning colors={(index) => (index % 2 ? '#fffdf6' : front.awning === '#fffdf6' ? '#1d2440' : front.awning)} />
      <span className="shop-window">
        {children ?? (picture && <img src={picture} alt="" loading="lazy" width="480" height="420" />)}
        <span className="shop-shutter">{teaser !== '' && <span>{teaser ?? front.teaser}</span>}</span>
      </span>
    </span>
  );
}
