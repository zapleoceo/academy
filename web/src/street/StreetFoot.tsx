import { Artem } from '../art/Artem';
import { Chek } from '../art/Chek';
import { Shop } from './Shop';

/** Улица внизу обычных страниц: портал остаётся одним местом. */
export function StreetFoot() {
  return (
    <div className="street-foot" aria-hidden="true">
      <div className="street-foot-row">
        <Shop id="6.3" shutter={0.7} />
        <Shop id="1.5" shutter={0.7} />
        <Artem crop="full" />
        <Shop id="7.2" shutter={0.7} />
        <Chek />
        <Shop id="2.3" shutter={0.7} />
        <Shop id="1.4" shutter={0.7} />
        <Shop id="2.2" shutter={0.7} />
      </div>
      <div className="road" />
    </div>
  );
}
