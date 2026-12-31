import '../styles/player.css';
import '../styles/scenes.css';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { useAccount } from '../account/useAccount';
import { isSignedOut } from '../account/api';
import type { CatalogLesson } from '../content/catalog';
import type { LessonResult } from '../content/progress';
import type { Step } from '../content/steps';
import type { SceneContent } from '../content/types';
import { lessonAfter } from '../course/access';
import type { Course } from '../course/useCourse';
import { href } from '../lib/route';
import { districtClass, moduleOf } from '../street/districts';
import { rememberOpened } from '../street/reward';
import { Awning } from '../street/Shop';
import { storefrontOf } from '../street/storefronts';
import { useLoaded } from '../ui/useLoaded';
import { Host } from './Host';
import { LessonHelp } from './LessonHelp';
import type { Reaction } from './scene';
import { CheckScene } from './scenes/CheckScene';
import { ChoiceScene } from './scenes/ChoiceScene';
import { FinishScene } from './scenes/FinishScene';
import { FormulaScene } from './scenes/FormulaScene';
import { GoalScene } from './scenes/GoalScene';
import { GuessScene } from './scenes/GuessScene';
import { JournalScene } from './scenes/JournalScene';
import { MarkScene } from './scenes/MarkScene';
import { OrderScene } from './scenes/OrderScene';
import { PieScene } from './scenes/PieScene';
import { ShareScene } from './scenes/ShareScene';
import { SimulateScene } from './scenes/SimulateScene';
import { SortScene } from './scenes/SortScene';
import { isSoundOn, play, setSound } from './sound';

interface PlayerProps {
  id: string;
  load: () => Promise<SceneContent>;
  course: Course;
  /** Следующий урок и есть ли в нём что проходить. */
  next: CatalogLesson | null;
  /** Модуль, итоговый тест которого открыл этот урок. */
  testModule: string | null;
  onStepShown?: (lessonId: string, position: number | null) => void;
}

export function LessonPlayer(props: PlayerProps) {
  const loading = useLoaded(props.load);
  if (loading.state === 'ready') return <Lesson {...props} content={loading.content} />;
  return (
    <div className={`play ${districtClass(moduleOf(props.id))}`}>
      <div className="play-wait">
        <h1>{storefrontOf(props.id).sign}</h1>
        {loading.state === 'loading'
          ? <p role="status">Открываем лавку…</p>
          : <p className="notice" role="alert">Урок не загрузился. Проверь соединение и обнови страницу. <a href={href.lessons}>К улице</a></p>}
      </div>
    </div>
  );
}

const VERDICTS: Record<Reaction['tone'], string> = { right: 'Верно. ', wrong: 'Не совсем. ', note: '' };

/** Многие объяснения сами начинаются с «Верно» или «Нет»: второй раз вердикт не пишем. */
const verdictOf = ({ tone, text }: Reaction): string => (/^(да|верно|точно|нет|неверно)[.,:! ]/i.test(text) ? '' : VERDICTS[tone]);

type Saving = 'idle' | 'saving' | 'saved' | 'failed' | 'signedOut';

function Lesson({ id, course, next, testModule, onStepShown, content: { steps, quiz } }: PlayerProps & { content: SceneContent }) {
  const isGuest = useAccount().status !== 'member';
  const last = steps.length - 1;
  const isRepeat = course.done.includes(id);
  /** Самый дальний шаг, до которого ученик уже дошёл. На финиш попадают только через проверку. */
  const [reached, setReached] = useState(() => Math.min(course.steps[id] ?? 0, last - 1));
  const [position, setPosition] = useState(reached);
  const [reaction, setReaction] = useState<Reaction | null>(null);
  const [isDone, setDone] = useState(false);
  const [result, setResult] = useState<LessonResult | null>(null);
  const [saving, setSaving] = useState<Saving>('idle');
  const [hasSound, setHasSound] = useState(isSoundOn);
  const heading = useRef<HTMLHeadingElement>(null);
  const till = useRef<HTMLElement>(null);
  const step = steps[position] as Step;
  const canGo = isDone || position < reached;

  useLayoutEffect(() => onStepShown?.(id, position), [id, position, onStepShown]);
  useLayoutEffect(() => () => onStepShown?.(id, null), [id, onStepShown]);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    document.title = `${step.title} · Урок ${id} · Шаг к рынку`;
  }, [position, step.title, id]);

  // Нижняя панель растёт вместе с ответом: кнопка, на которой стоит ученик, не должна уйти под неё.
  useEffect(() => {
    const panel = till.current;
    if (!panel) return;
    const page = document.documentElement;
    const watcher = new ResizeObserver(() => {
      page.style.scrollPaddingBottom = `${panel.offsetHeight + 16}px`;
      // После проверки ползунок исчезает, а пояснение может перекрыть обе суммы.
      const piles = panel.parentElement?.querySelector('.guess[data-checked="true"] .guess-piles');
      if (piles && piles.getBoundingClientRect().bottom > panel.getBoundingClientRect().top) {
        piles.scrollIntoView({ block: 'end' });
      }
      const focused = document.activeElement;
      if (focused?.matches('.scene :is(button, input)')) focused.scrollIntoView({ block: 'nearest' });
    });
    watcher.observe(panel);
    return () => {
      watcher.disconnect();
      page.style.scrollPaddingBottom = '';
    };
  }, []);

  const react = useCallback((next: Reaction | null): void => {
    setReaction(next);
    if (next?.isDone) setDone(true);
    if (next && next.tone !== 'note') play(next.tone);
  }, []);

  const goTo = (target: number): void => {
    setReaction(null);
    setDone(false);
    setPosition(target);
    if (target > reached) setReached(target);
    if (target < last && target >= reached) course.saveStep(id, target);
  };

  const save = async (passed: LessonResult): Promise<void> => {
    setSaving('saving');
    try {
      await course.saveResult(id, passed);
      course.saveStep(id, 0);
      if (!isGuest && !isRepeat && next) rememberOpened(next.id);
      setSaving('saved');
      play('open');
    } catch (error) {
      console.error('Результат урока не сохранён', error);
      setSaving(isSignedOut(error) ? 'signedOut' : 'failed');
    }
  };

  const goNext = (): void => {
    goTo(position + 1);
    if (steps[position + 1]?.kind === 'finish' && result) void save(result);
  };

  const scene = (): ReactElement => {
    const common = { onReact: react };
    const notes = { notes: course.notes, onNotes: course.saveNotes };
    switch (step.kind) {
      case 'guess': return <GuessScene step={step} {...common} />;
      case 'mark': return <MarkScene step={step} {...common} />;
      case 'sort': return <SortScene step={step} {...common} />;
      case 'simulate': return <SimulateScene step={step} {...common} />;
      case 'pie': return <PieScene step={step} {...common} />;
      case 'choice': return <ChoiceScene step={step} {...common} />;
      case 'order': return <OrderScene step={step} {...common} />;
      case 'formula': return <FormulaScene step={step} {...common} />;
      case 'share': return <ShareScene step={step} {...common} />;
      case 'journal': return <JournalScene step={step} {...common} {...notes} />;
      case 'goal': return <GoalScene step={step} {...common} {...notes} />;
      case 'check': return <CheckScene item={id} step={step} {...common} questions={quiz} onResult={setResult} />;
      case 'finish': return <FinishScene step={step} lessonId={id} nextId={isGuest ? null : lessonAfter(id)} isNextReady={next?.status === 'ready'} testModule={testModule} notes={course.notes} />;
    }
  };

  const isFinish = step.kind === 'finish';
  const showDemo = isFinish && id === '0.1' && saving === 'saved';
  const score = step.kind === 'check' && isDone ? result : null;
  const nextId = next?.status === 'ready' ? next.id : null;
  return (
    <div className={`play ${districtClass(moduleOf(id))}`} data-kind={step.kind}>
      <header className="play-top">
        <div className="play-bar">
          <a className="play-exit" href={href.lessons}><span aria-hidden="true">✕</span> К улице</a>
          <p>{storefrontOf(id).sign}</p>
          <button type="button" className="play-sound" aria-pressed={hasSound} onClick={() => { setSound(!hasSound); setHasSound(!hasSound); if (!hasSound) play('right'); }}>
            Звук {hasSound ? 'включён' : 'выключен'}
          </button>
        </div>
        <Awning count={steps.length} colors={(index) => (index <= position ? '#ffdf57' : index % 2 ? '#fffdf6' : '#c9d3f5')} />
        <div className="step-tools">
          <LessonHelp key={position} lessonId={id} step={step} reaction={reaction}
            mentorStep={course.hasMentor ? position : undefined} />
          <p className="play-count" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={position + 1}
            aria-label="Шаг урока">{position + 1} из {steps.length}</p>
        </div>
      </header>
      <div className="play-stage" key={position}>
        <Host say={step.say} mood={reaction?.mood ?? (isFinish ? 'happy' : 'calm')} video={step.video} />
        <section className="scene" aria-labelledby="step-title">
          <h1 id="step-title" ref={heading} tabIndex={-1}>{step.title}</h1>
          {scene()}
        </section>
      </div>
      <footer className="till" ref={till}>
        <div className="till-inner" data-demo={showDemo}>
          {position > 0 && !isFinish
            ? <button type="button" className="button till-back" onClick={() => goTo(position - 1)}>Назад</button>
            : <a className="till-text" href={href.lessonText(id)}>Полный текст урока</a>}
          <div className="till-note" role="status" data-tone={reaction?.tone}>
            {reaction?.text && <p key={reaction.text}>{score && <strong>Зачёт · {score.correct} из {score.total}. </strong>}<strong>{verdictOf(reaction)}</strong>{reaction.text}</p>}
            {isFinish && saving === 'saving' && <p>Сохраняем…</p>}
            {isFinish && saving === 'saved' && <p><strong>Урок засчитан.</strong> {showDemo ? 'В демо можно увидеть, как комиссия меняет результат. Деньги виртуальные, возможен убыток.' : course.canQualify && 'Прогресс хранится в этом браузере.'}</p>}
            {isFinish && saving === 'signedOut' && <p><strong>Ты больше не в учётной записи.</strong> Войди ещё раз: ответы сохранены в этом браузере и перейдут в неё.</p>}
            {isFinish && saving === 'failed' && <p><strong>Результат не сохранён.</strong> Проверь соединение.</p>}
          </div>
          {score && reaction?.action && (
            <button type="button" className="button till-fix" onClick={reaction.action.run}>{reaction.action.label}</button>
          )}
          {!isFinish && (reaction?.action && !isDone
            ? <button type="button" className="button primary till-next" onClick={reaction.action.run}>{reaction.action.label}</button>
            : <button type="button" className="button primary till-next" disabled={!canGo} onClick={goNext}>{score ? 'Завершить урок' : 'Дальше'}</button>)}
          {isFinish && saving === 'signedOut' && <a className="button primary till-next" href={href.login}>Войти</a>}
          {isFinish && saving === 'failed' && result && <button type="button" className="button primary till-next" onClick={() => void save(result)}>Сохранить ещё раз</button>}
          {isFinish && saving === 'saved' && (
            <>
              {isGuest && <a className="button" href={href.login}>Войти и продолжить</a>}
              {!isGuest && (testModule
                ? <a className="button" href={href.lessons}>На улицу</a>
                : nextId && <a className="button" href={href.lesson(nextId)}>Сразу к уроку {nextId}</a>)}
              {showDemo && <a className="button till-demo" href={href.demo}>Попробовать демо</a>}
              {testModule
                ? <a className="button primary till-next" href={href.moduleTest(testModule)}>К итоговому тесту</a>
                : <a className="button primary till-next" href={href.lessons}>Выйти на улицу</a>}
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
