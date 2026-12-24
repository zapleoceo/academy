// Общие части образца, разговор, запасной путь и карта. Экран выбирается по адресу после #.
const app = document.querySelector('#app');

/** Прогресс образца. Живёт до закрытия вкладки: настоящий портал хранит его в учётной записи. */
const progress = (() => {
  const KEY = 'portal-sample';
  const empty = () => ({ results: {}, start: null, done: [] });
  let state = empty();
  try { state = JSON.parse(sessionStorage.getItem(KEY)) ?? state; } catch { /* хранилище закрыто: работаем из памяти */ }
  const save = (next) => {
    state = next;
    try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch { /* то же */ }
  };
  return { get: () => state, update: (part) => save({ ...state, ...part }), reset: () => save(empty()) };
})();

/** Число не должно рваться на границе строки: «38 000 ₸» держим вместе. */
const glue = (text) => String(text).replace(/(\d) (?=\d{3}|₸)/g, '$1\u00a0');

/** Создаёт элемент. Текст попадает только через textContent, поэтому ввод ученика не станет разметкой. */
function h(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (value === true) node.setAttribute(name, '');
    else if (value !== false && value != null) node.setAttribute(name, value);
  }
  node.append(...children.flat().filter((child) => child != null && child !== false).map((child) => (child instanceof Node ? child : glue(child))));
  return node;
}

const money = (value) => `${Math.round(value).toLocaleString('ru-RU')} ₸`;
const picture = (id) => `../../content/images/${id}.svg`;
const lessonTitle = (id) => Qualification.MODULES.flatMap((module) => module.lessons).find(([lesson]) => lesson === id)[1];
/** Около 2,2 слова в секунду: спокойная русская речь. */
const seconds = (text) => Math.round(text.split(/\s+/).length / 2.2);

const HOST = `<svg viewBox="0 0 320 250" aria-hidden="true"><g stroke="#1d2440" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
<path d="M160 190v34M104 247c0-16 25-23 56-23s56 7 56 23z" fill="#8f9ac0"/><rect x="42" y="22" width="236" height="172" rx="26" fill="#2e46e6"/>
<rect x="62" y="42" width="196" height="132" rx="14" fill="#f4f6ff"/><path d="M122 88v14M198 88v14" stroke-width="12"/><path d="M126 130c18 18 50 18 68 0" fill="none" stroke-width="6"/></g></svg>`;

function host(text, extra) {
  const frame = h('div', { class: 'frame', role: 'img', 'aria-label': 'Место для видео с ИИ-ведущим' });
  frame.innerHTML = HOST;
  frame.append(h('span', { class: 'tag who' }, 'ИИ'), h('span', { class: 'tag time' }, `видео, ${seconds(text)} с`));
  return h('aside', { class: 'host', 'aria-label': 'ИИ-ведущий' }, frame, h('p', { class: 'speech' }, text), extra);
}

const bar = (count, filled) => h('div', { class: 'bar', 'aria-hidden': 'true' }, Array.from({ length: count }, (_, index) => h('i', { class: index < filled ? 'on' : '' })));

/** Порядок вариантов постоянный, но верный не всегда первый. */
const rotate = (list, by) => list.map((_, index) => list[(index + by) % list.length]);

function finishQualification(results) {
  progress.update({ results, start: Qualification.startLesson(results) });
}

function verdictList(results) {
  return h('ul', { class: 'verdicts' }, Qualification.TOPICS.map(({ id, title }) => {
    const result = results[id];
    const label = result ? { yes: 'знает', no: 'разберём' }[result.verdict] : 'не дошли';
    return h('li', {}, h('b', {}, title, h('span', { class: result?.verdict ?? 'muted' }, label)), result && h('span', { class: 'muted' }, `Ответ: «${result.by}»`));
  }));
}

function resultBlock(results) {
  const start = Qualification.startLesson(results);
  const gap = Qualification.TOPICS.find(({ id }) => results[id]?.verdict !== 'yes');
  return h('section', { class: 'stack' },
    h('h2', {}, `Открываю урок ${start}: ${lessonTitle(start)}`),
    h('p', {}, gap ? `Первая тема, где нужна помощь: «${gap.title}». Уроки до ${start} открыты для повторения, следующие откроются по очереди.` : 'Все проверенные темы тебе знакомы. Прошлые уроки открыты для повторения.'),
    verdictList(results),
    h('div', {}, h('a', { class: 'button primary', href: '#map' }, 'Посмотреть карту уроков')));
}

function talkScreen() {
  let results = {};
  const log = h('ol', { class: 'log', 'aria-live': 'polite' });
  const reply = h('div', { class: 'stack' });
  const counter = h('div', { class: 'topics' });
  const say = (text, mine = false) => log.append(h('li', { class: mine ? 'me' : '' }, h('span', {}, mine ? 'Ты' : 'ИИ-наставник'), text));

  const showCounter = () => {
    const count = Object.keys(results).length;
    counter.replaceChildren(`Темы: ${count} из ${Qualification.TOPICS.length}`, bar(Qualification.TOPICS.length, count));
  };
  const finish = () => {
    finishQualification(results);
    say('Спасибо, этого хватит. Вот что получилось.');
    reply.replaceChildren(resultBlock(results));
    reply.scrollIntoView({ block: 'nearest' });
  };
  const offer = (topic, answers) => {
    reply.replaceChildren(
      h('p', { class: 'muted' }, 'В образце выбери готовый ответ. В портале ученик пишет своими словами.'),
      ...answers.map(([text, verdict, reaction, more]) => h('button', { class: 'option', type: 'button', onclick: () => {
        say(text, true);
        say(reaction);
        if (verdict === 'unclear') return offer(topic, more);
        results = { ...results, [topic.id]: { verdict, by: text } };
        ask();
      } }, text)),
      h('button', { class: 'link', type: 'button', onclick: () => {
        say('Можно без вопросов?', true);
        say('Можно. Тогда начнём с самого начала. К разговору вернёшься, когда захочешь.');
        results = {};
        finish();
      } }, 'Можно без вопросов?'));
    reply.lastChild.scrollIntoView({ block: 'nearest' });
  };
  const ask = () => {
    showCounter();
    const topic = Qualification.nextTopic(results);
    if (!topic) return finish();
    say(topic.ask);
    offer(topic, TALK.answers[topic.id]);
  };

  app.replaceChildren(h('div', { class: 'wrap' }, h('h1', { tabindex: '-1' }, 'Познакомимся: с какого урока начать'),
    h('div', { class: 'talk' }, host(TALK.hello[0], counter), h('section', { class: 'chat', 'aria-label': 'Разговор' }, log, reply))));
  say(TALK.hello[1]);
  ask();
}

function quickScreen() {
  let results = {};
  const body = h('section', { class: 'work' });
  const ask = () => {
    const topic = Qualification.nextTopic(results);
    if (!topic) {
      finishQualification(results);
      return body.replaceChildren(resultBlock(results));
    }
    const index = Qualification.TOPICS.indexOf(topic);
    const choose = (text) => {
      results = { ...results, [topic.id]: { verdict: text === topic.options[0] ? 'yes' : 'no', by: text } };
      ask();
    };
    body.replaceChildren(h('p', { class: 'muted' }, `Вопрос ${index + 1}, всего до ${Qualification.TOPICS.length}`), h('h2', { tabindex: '-1' }, topic.ask),
      h('div', { class: 'stack' }, [...rotate(topic.options, index % 3), 'Не знаю'].map((text) => h('button', { class: 'option', type: 'button', onclick: () => choose(text) }, text))));
    if (index) body.querySelector('h2').focus();
  };
  app.replaceChildren(h('div', { class: 'wrap' }, h('h1', { tabindex: '-1' }, 'Наставник сейчас не отвечает'),
    h('p', { class: 'muted', style: 'margin-top:.5rem' }, 'Те же темы короткими вопросами. Правило, какой урок открыть, такое же.'), h('div', { style: 'margin-top:1.25rem' }, body)));
  ask();
}

function mapScreen() {
  const { start, done } = progress.get();
  const front = start ? Qualification.frontier(start, done) : null;
  const previous = (id) => Qualification.LESSONS[Qualification.LESSONS.indexOf(id) - 1];
  const NOTES = { done: () => 'Пройден', current: () => 'Твой урок сейчас', review: () => 'Открыт для повторения', locked: (id) => (start ? `Закрыт. Откроется после ${previous(id)}` : 'Закрыт. Сначала разговор') };
  const tile = ([id, title]) => {
    const state = Qualification.lessonState(id, start, done);
    const content = [h('img', { src: picture(id), alt: '', loading: 'lazy' }), h('div', {}, h('strong', {}, `${id} ${title}`), h('small', {}, NOTES[state](id)))];
    const isSample = id === LESSON.id && state !== 'locked';
    return h('li', {}, isSample ? h('a', { class: 'tile', href: '#lesson', 'data-state': state }, content) : h('div', { class: 'tile', 'data-state': state }, content));
  };
  const hero = front
    ? h('section', { class: 'now' }, h('div', {}, h('p', {}, 'Финансовая грамотность'), h('h1', { tabindex: '-1' }, `Твой урок: ${lessonTitle(front)}`),
      front === LESSON.id ? h('a', { class: 'button', href: '#lesson' }, `Начать урок ${front}`) : h('p', {}, `Урок ${front}. В образце собран только урок ${LESSON.id}.`)), h('img', { src: picture(front), alt: '' }))
    : h('section', { class: 'now' }, h('div', {}, h('p', {}, 'Финансовая грамотность'), h('h1', { tabindex: '-1' }, 'Сначала короткий разговор'), h('p', {}, 'ИИ-наставник поймёт, что ты уже знаешь, и откроет нужный урок.'), h('a', { class: 'button', href: '#talk' }, 'Начать разговор')), h('img', { src: picture('0.1'), alt: '' }));
  app.replaceChildren(h('div', { class: 'wrap' }, hero,
    Qualification.MODULES.map((module) => h('section', { class: 'module' }, h('h2', {}, module.title), h('ul', { class: 'tiles' }, module.lessons.map(tile)))),
    h('p', { style: 'margin-top:2rem' }, h('button', { class: 'link', type: 'button', onclick: () => { progress.reset(); mapScreen(); } }, 'Сбросить образец'))));
}
