import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { host } from '../bridge/host';
import { Preco } from './Preco';
import '../estilos/kit.css';
import '../estilos/moldura.css';
import '../estilos/app.css';
import './sobre-o-jogo.css';

host.listen();
createRoot(document.getElementById('root')!).render(<StrictMode><Preco /></StrictMode>);
