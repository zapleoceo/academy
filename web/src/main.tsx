import '@fontsource-variable/onest/index.css';
import '@fontsource/dela-gothic-one/cyrillic.css';
import '@fontsource/dela-gothic-one/latin.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/characters.css';
import './styles/street.css';
import './styles/home.css';
import './styles/lesson.css';
import './styles/account.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { browserTeacherAdapter } from './teacher/live';

// Вкладку открыли до выкладки: прежних файлов страниц уже нет, поэтому берём новую версию сайта.
// Без связи не перезагружаем: иначе вместо сайта будет страница ошибки браузера.
const RELOADED = 'reloaded-at';
window.addEventListener('vite:preloadError', async () => {
  if (Date.now() - Number(sessionStorage.getItem(RELOADED)) < 10_000) return;
  const answer = await fetch(window.location.pathname, { cache: 'no-store' }).catch(() => null);
  if (!answer?.ok) return;
  sessionStorage.setItem(RELOADED, String(Date.now()));
  window.location.reload();
});

const root = document.getElementById('root');
if (!root) throw new Error('В index.html нет элемента #root');
createRoot(root).render(<StrictMode><App teacherAdapter={browserTeacherAdapter()} /></StrictMode>);
