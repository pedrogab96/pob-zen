import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { start } from './builds/store';
import './styles/kit.css';
import './styles/frame.css';
import './styles/equipment.css';
import './styles/gems.css';
import './styles/tree.css';
import './styles/numbers.css';
import './styles/app.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
start();
