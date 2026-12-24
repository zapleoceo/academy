import { browserStore } from '../lib/storage';

const KEY = 'sound';
let context: AudioContext | null = null;

/** Звук выключен, пока ученик сам его не включит. */
export const isSoundOn = (): boolean => browserStore.read(KEY) === true;
export const setSound = (isOn: boolean): void => browserStore.write(KEY, isOn);

const TUNES = {
  right: [[523, 0], [784, 0.09]],
  wrong: [[220, 0], [185, 0.1]],
  open: [[392, 0], [523, 0.1], [659, 0.2], [784, 0.3]],
} satisfies Record<string, [frequency: number, delay: number][]>;

export function play(name: keyof typeof TUNES): void {
  if (!isSoundOn()) return;
  context ??= new AudioContext();
  for (const [frequency, delay] of TUNES[name]) {
    const start = context.currentTime + (delay ?? 0);
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = 'triangle';
    tone.frequency.value = frequency ?? 440;
    volume.gain.setValueAtTime(0.16, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
    tone.connect(volume).connect(context.destination);
    tone.start(start);
    tone.stop(start + 0.26);
  }
}
