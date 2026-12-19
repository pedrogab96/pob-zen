import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { start } from './builds/store';
import './estilos/kit.css';
import './estilos/moldura.css';
import './estilos/equipamento.css';
import './estilos/gemas.css';
import './estilos/arvore.css';
import './estilos/numeros.css';
import './estilos/app.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
start();
