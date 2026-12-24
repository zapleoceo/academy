import '@fontsource-variable/onest/index.css';
import '@fontsource-variable/source-serif-4/wght.css';
import '@fontsource-variable/source-serif-4/wght-italic.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/lesson.css';
import './styles/demo.css';
import './styles/calculator.css';
import './styles/account.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

const root = document.getElementById('root');
if (!root) throw new Error('В index.html нет элемента #root');
createRoot(root).render(<StrictMode><App /></StrictMode>);
