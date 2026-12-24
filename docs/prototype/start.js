const SCREENS = { talk: talkScreen, quick: quickScreen, map: mapScreen, lesson: lessonScreen };

function open() {
  const name = location.hash.slice(1);
  const screen = SCREENS[name] ? name : 'talk';
  document.querySelectorAll('.sample a').forEach((link) => {
    if (link.hash === `#${screen}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  SCREENS[screen]();
  scrollTo(0, 0);
}

addEventListener('hashchange', open);
open();
