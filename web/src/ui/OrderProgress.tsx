import { formatNumber } from '../lib/number';
import type { Order } from '../sim/order';

interface OrderProgressProps {
  order: Order;
  digits: number;
  isOpen: boolean;
  isStopped: boolean;
  onShowAll: () => void;
}

/** Что с заявкой прямо сейчас: только по уже открытым свечам, без подсказок о будущем. */
export function OrderProgress({ order, digits, isOpen, isStopped, onShowAll }: OrderProgressProps) {
  const done = order.side === 'buy' ? 'Куплено' : 'Продано';
  const status = isStopped ? 'Стоп сработал, сделка закрыта' : isOpen ? done : `Заявка ждёт цену ${formatNumber(order.limit ?? 0, digits, digits)}`;
  return (
    <section>
      <h2>{status}</h2>
      <p>Открываем следующие свечи…</p>
      <button type="button" className="button" onClick={onShowAll}>Показать сразу</button>
    </section>
  );
}
