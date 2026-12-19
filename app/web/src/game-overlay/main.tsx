import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { host } from '../bridge/host';
import { Price } from './Price';
import '../styles/kit.css';
import '../styles/frame.css';
import '../styles/app.css';
import './game-overlay.css';

host.listen();
createRoot(document.getElementById('root')!).render(<StrictMode><Price /></StrictMode>);
