// Урок по шагам. Каждый вид шага: функция (шаг, { work, ready, state }) → рисует задание и зовёт ready(), когда можно дальше.
const feedback = (isRight, ...texts) => h('div', { class: isRight ? 'feedback' : 'feedback miss', role: 'status' }, texts.filter(Boolean).map((text) => h('p', {}, text)));

const STEP = {
  guess(step, { work, ready }) {
    const value = h('output', { class: 'big', for: 'guess' }, money(step.initial));
    const input = h('input', { type: 'range', id: 'guess', min: 0, max: step.max, step: step.step, value: step.initial, 'aria-label': 'Твоя догадка, тенге в месяц', oninput: () => { value.textContent = money(input.value); } });
    const button = h('button', { class: 'button primary', type: 'button', onclick: () => {
      const guess = Number(input.value);
      const isNear = Math.abs(guess - step.answer) <= step.near;
      box.replaceChildren(h('div', { class: 'reveal' },
        h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'На самом деле'), h('p', { class: 'big' }, money(step.answer)), h('p', {}, `Твоя догадка: ${money(guess)}`), feedback(true, isNear ? step.close : guess < step.answer ? step.less : step.more)),
        h('img', { src: picture('1.1'), alt: 'Артём удивлённо держит длинный чек. Кофе и доставка выделены маркером, итог за месяц 38 000 ₸.' })));
      ready();
    } }, 'Проверить догадку');
    const box = h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Кофе и доставка Артёма за месяц'), value, input, h('div', {}, button));
    work.append(box);
  },

  mark(step, { work, ready }) {
    const rows = step.items.map(([name, note]) => {
      const row = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => {
        if (row.getAttribute('aria-disabled')) return;
        row.setAttribute('aria-pressed', String(row.getAttribute('aria-pressed') !== 'true'));
        check.disabled = !rows.some((item) => item.getAttribute('aria-pressed') === 'true');
      } }, name, h('small', {}, note));
      return row;
    });
    const check = h('button', { class: 'button primary', type: 'button', disabled: true, onclick: () => {
      let misses = 0;
      rows.forEach((row, index) => {
        const isLeak = step.items[index][2];
        const isRight = (row.getAttribute('aria-pressed') === 'true') === isLeak;
        misses += isRight ? 0 : 1;
        row.classList.add(isRight ? 'ok' : 'no');
        row.setAttribute('aria-disabled', 'true');
        row.append(h('em', {}, isRight ? (isLeak ? 'Верно, утечка' : 'Верно, это не утечка') : isLeak ? 'Это тоже утечка: незаметная, но регулярная' : 'Это заметный платёж раз в месяц, его и так помнишь'));
      });
      check.replaceWith(feedback(misses === 0, misses ? `Не совпало строк: ${misses}. Пояснения в чеке.` : 'Все утечки найдены.', step.after));
      ready();
    } }, 'Проверить');
    work.append(h('div', { class: 'receipt' }, rows), h('div', {}, check));
  },

  sort(step, { work, ready }) {
    let index = 0;
    const purchase = h('p', { class: 'purchase' });
    const hint = h('div', { 'aria-live': 'polite' });
    const show = () => { purchase.textContent = step.items[index][0]; };
    const bins = step.bins.map((name, bin) => {
      const button = h('button', { type: 'button', onclick: () => {
        if (index >= step.items.length) return;
        const [item, right] = step.items[index];
        if (bin !== right) return hint.replaceChildren(feedback(false, `«${item}» сюда не подходит. Попробуй другую категорию.`));
        button.append(h('span', {}, `✓ ${item}`));
        index += 1;
        if (index < step.items.length) { hint.replaceChildren(h('p', { class: 'muted' }, `Верно. Осталось: ${step.items.length - index}`)); return show(); }
        purchase.remove();
        hint.replaceChildren(feedback(true, 'Всё разложено.', step.after));
        ready();
      } }, name);
      return button;
    });
    show();
    work.append(purchase, h('div', { class: 'bins' }, bins), hint);
  },

  simulate(step, { work, ready }) {
    const spent = h('p', { class: 'big' });
    const freed = h('p', { class: 'big' });
    const freedMonth = h('p', {});
    const share = h('output', { for: 'keep' });
    const fill = h('i');
    const mark = h('u');
    const legend = h('p', { class: 'muted' });
    const note = h('div', { 'aria-live': 'polite' });
    const keep = h('input', { type: 'range', id: 'keep', min: 0, max: 100, step: 5, value: 100, oninput: () => { draw(); done(); } });
    const own = h('input', { id: 'own', inputmode: 'numeric', value: step.monthly, oninput: () => draw() });
    const draw = () => {
      const monthly = Number(own.value.replace(/\D/g, '')) || 0;
      const part = Number(keep.value) / 100;
      const year = monthly * 12;
      share.textContent = `Оставить ${keep.value}%`;
      spent.textContent = money(year * part);
      freed.textContent = money(year * (1 - part));
      freedMonth.textContent = `${money(monthly * (1 - part))} в месяц`;
      fill.style.width = `${part * 100}%`;
      const isArtem = monthly === step.monthly;
      mark.hidden = !isArtem;
      mark.style.left = `${(step.salary / year) * 100}%`;
      legend.textContent = isArtem ? glue('Вся полоса: расходы за год. Чёрная черта: месячная зарплата Артёма, 450 000 ₸.') : 'Вся полоса: твои расходы за год. Считай в любой валюте.';
    };
    const done = () => { if (!note.firstChild) { note.append(feedback(true, step.after)); ready(); } };
    draw();
    work.append(
      h('div', { class: 'sim' }, h('div', {}, h('p', {}, 'Уйдёт за год'), spent), h('div', {}, h('p', {}, 'Освободится за год'), freed, freedMonth)),
      h('div', { class: 'stack' }, h('div', { class: 'scale' }, fill, mark), legend),
      h('div', {}, h('label', { for: 'keep' }, share), keep),
      h('div', { class: 'stack' }, h('div', {}, h('button', { class: 'button', type: 'button', onclick: () => { own.value = step.monthly; keep.value = 50; draw(); done(); } }, 'Как решил Артём')),
        h('label', { class: 'field' }, 'Свои мелкие траты за месяц', own)),
      note);
  },

  choice(step, { work, ready }) {
    const result = h('div', { 'aria-live': 'polite' });
    const buttons = step.options.map(([text, isRight, why], index) => h('button', { class: 'option', type: 'button', onclick: () => {
      if (buttons[index].getAttribute('aria-disabled')) return;
      buttons[index].classList.add(isRight ? 'right' : 'wrong');
      buttons[index].setAttribute('aria-disabled', 'true');
      result.replaceChildren(feedback(isRight, why, isRight ? step.after : 'Попробуй другой вариант.'));
      if (!isRight) return;
      buttons.forEach((button) => button.setAttribute('aria-disabled', 'true'));
      ready();
    } }, text));
    work.append(h('div', { class: 'stack' }, buttons), result);
  },

  journal(step, { work, ready, state }) {
    const list = h('ul', { class: 'entries' });
    const total = h('p', { 'aria-live': 'polite' });
    const what = h('input', { id: 'what', autocomplete: 'off', placeholder: 'обед' });
    const sum = h('input', { id: 'sum', inputmode: 'numeric', autocomplete: 'off', placeholder: '2 500' });
    const add = (event) => {
      event.preventDefault();
      const value = Number(sum.value.replace(/\D/g, ''));
      if (!value || !what.value.trim()) { total.textContent = 'Нужны сумма и одно слово.'; return; }
      state.entries.push([what.value.trim(), value]);
      list.append(h('li', {}, what.value.trim(), h('b', { class: 'num' }, money(value))));
      total.textContent = `Сегодня: ${money(state.entries.reduce((all, [, item]) => all + item, 0))}`;
      event.target.reset();
      what.focus();
    };
    const methods = step.methods.map(([name, note]) => {
      const button = h('button', { class: 'option', type: 'button', 'aria-pressed': 'false', onclick: () => {
        methods.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
        state.method = name;
        ready();
      } }, h('strong', {}, name), h('span', { class: 'muted' }, note));
      return button;
    });
    work.append(h('div', { class: 'methods' }, methods),
      h('form', { class: 'entry', onsubmit: add }, h('label', { class: 'field' }, 'На что', what), h('label', { class: 'field' }, 'Сумма, ₸', sum), h('button', { class: 'button' }, 'Записать')),
      list, total, h('p', { class: 'muted' }, 'Траты можно записать позже. Чтобы пойти дальше, выбери способ.'));
  },

  check(step, { work, ready }) {
    const queue = step.questions.map((_, index) => index);
    const next = () => {
      const [text, options, right, praise, why] = step.questions[queue[0]];
      const result = h('div', { class: 'stack', 'aria-live': 'polite' });
      const buttons = options.map((option, index) => h('button', { class: 'option', type: 'button', onclick: () => {
        if (buttons[0].getAttribute('aria-disabled')) return;
        const isRight = index === right;
        buttons.forEach((button) => button.setAttribute('aria-disabled', 'true'));
        buttons[right].classList.add('right');
        if (!isRight) buttons[index].classList.add('wrong');
        const current = queue.shift();
        if (!isRight) queue.push(current);
        result.append(feedback(isRight, isRight ? praise : why, isRight ? null : 'Этот вопрос вернётся в конце.'));
        if (queue.length) result.append(h('div', {}, h('button', { class: 'button', type: 'button', onclick: next }, 'Следующий вопрос')));
        else ready();
      } }, option));
      const title = h('h2', { tabindex: '-1' }, text);
      body.replaceChildren(h('p', { class: 'muted' }, `Осталось вопросов: ${queue.length}`), title, h('div', { class: 'stack' }, buttons), result);
      title.focus({ preventScroll: true });
    };
    const body = h('div', { class: 'stack' });
    work.append(body);
    next();
  },

  finish(step, { work, ready, state }) {
    progress.update({ done: [...new Set([...progress.get().done, LESSON.id])] });
    const reminder = () => {
      const day = new Date(Date.now() + 14 * 864e5);
      const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((part) => String(part).padStart(2, '0')).join('');
      const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//shag-k-rynku//sample//RU', 'BEGIN:VEVENT', `UID:${date}-lesson-1-1@sample`, `DTSTAMP:${date}T000000Z`, `DTSTART;VALUE=DATE:${date}`, 'SUMMARY:Подвести итог учёта расходов', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
      h('a', { href: url, download: 'itog-ucheta.ics' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    work.append(
      h('div', { class: 'stack' }, h('p', { class: 'big' }, '456 000 ₸'), h('p', { class: 'muted' }, 'Столько за год набегает из 38 000 ₸ в месяц. Теперь очередь твоих чисел.')),
      h('ul', { class: 'verdicts' },
        h('li', {}, h('b', {}, 'Твой способ учёта'), state.method ?? 'выберешь позже'),
        h('li', {}, h('b', {}, 'Записано сегодня'), state.entries.length ? money(state.entries.reduce((all, [, item]) => all + item, 0)) : 'пока ничего'),
        h('li', {}, h('b', {}, 'Открылся урок'), '1.2 Бюджет 50/30/20'),
        h('li', {}, h('b', {}, 'Повторим через 3 дня'), 'два коротких вопроса')),
      h('div', {}, h('button', { class: 'button', type: 'button', onclick: reminder }, 'Напомнить через 14 дней')));
    ready();
  },
};

function lessonScreen() {
  const state = { index: 0, method: null, entries: [] };
  const count = LESSON.steps.length;
  const draw = () => {
    const step = LESSON.steps[state.index];
    const isLast = state.index === count - 1;
    const work = h('section', { class: 'work' }, h('h1', { tabindex: '-1' }, step.title));
    const next = isLast
      ? h('a', { class: 'button primary', href: '#map' }, 'К карте уроков')
      : h('button', { class: 'button primary', type: 'button', disabled: true, onclick: () => { state.index += 1; draw(); app.querySelector('h1').focus({ preventScroll: true }); scrollTo(0, 0); } }, 'Дальше');
    app.replaceChildren(h('div', { class: 'wrap lesson' },
      h('div', { class: 'lesson-top' }, h('a', { class: 'link', href: '#map', style: 'display:inline-flex;align-items:center' }, 'Карта'), bar(count, state.index + 1), h('span', { class: 'num' }, `${state.index + 1} из ${count}`)),
      h('div', { class: 'stage' }, host(step.say), work),
      h('div', { class: 'lesson-foot' }, next)));
    STEP[step.kind](step, { work, state, ready: () => { next.disabled = false; } });
  };
  draw();
}
