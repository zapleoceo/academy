import { useEffect, useRef, useState } from 'react';
import { Chek } from '../art/Chek';
import { keepNumbers } from '../lib/number';
import type { Mood } from '../art/moods';

const WORDS_PER_SECOND = 2.2;
const MAX_TALK_MS = 4_000;

/** Глаза ведущего следят за указателем. Пишем прямо в стиль, чтобы не перерисовывать урок. */
function useGaze() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const look = (event: PointerEvent): void => {
      const box = host.current?.getBoundingClientRect();
      if (!box) return;
      const x = event.clientX - (box.left + box.width / 2);
      const y = event.clientY - (box.top + box.height * 0.3);
      const length = Math.hypot(x, y) || 1;
      const reach = Math.min(1, length / 200);
      host.current?.style.setProperty('--look-x', `${((x / length) * 7 * reach).toFixed(1)}px`);
      host.current?.style.setProperty('--look-y', `${((y / length) * 9 * reach).toFixed(1)}px`);
    };
    window.addEventListener('pointermove', look, { passive: true });
    return () => window.removeEventListener('pointermove', look);
  }, []);
  return host;
}

interface HostProps {
  say: string;
  mood: Mood;
  /** Ролик с этой же репликой. Появится: займёт место рисунка, текст останется. */
  video?: string | undefined;
}

/** Ведущий и его реплика: касса печатает текст на ленте. */
export function Host({ say, mood, video }: HostProps) {
  const gaze = useGaze();
  const [isTalking, setTalking] = useState(true);
  useEffect(() => {
    setTalking(true);
    const words = say.split(/\s+/).length;
    const timer = window.setTimeout(() => setTalking(false), Math.min(MAX_TALK_MS, (words / WORDS_PER_SECOND) * 1000));
    return () => window.clearTimeout(timer);
  }, [say]);
  return (
    <div className="host" ref={gaze}>
      <div className="host-tape" key={say}><p>{keepNumbers(say)}</p></div>
      {video
        ? <video className="host-video" src={video} controls playsInline preload="metadata" />
        : <Chek mood={mood} isTalking={isTalking} />}
    </div>
  );
}
