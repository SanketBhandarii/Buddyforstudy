import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// The tokens and base rules first, so each screen's own styles (imported by the screen, and loaded with its chunk)
// come after them and win over a base rule of the same weight.
import './index.css';
import './lib/net';
import { App } from './App';
import './lib/a11y';
import './lib/keyboard';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
