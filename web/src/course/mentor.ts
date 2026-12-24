import type { Topic } from './qualification';

/** Ответ модели по схеме из docs/qualification.md. */
export interface MentorReply {
  reply: string;
  verdict: 'yes' | 'no' | 'unclear' | 'off_topic' | 'skip' | 'urgent';
  quote: string;
}

/** Разговор с моделью через сервер портала. Урок по итогам всё равно выбирает код в qualification.ts. */
export interface Mentor {
  ask(topic: Topic, answer: string): Promise<MentorReply>;
}
