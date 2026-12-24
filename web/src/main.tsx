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

const root = document.getElementById('root');
if (!root) throw new Error('В index.html нет элемента #root');
createRoot(root).render(<StrictMode><App /></StrictMode>);
