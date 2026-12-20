// The notice of a new version: it shows when the app finds a newer release, and the button downloads it and restarts the app.
// "Ver novidades" opens the list of what changed; Esc closes it and the focus goes back to the button.
import { useEffect, useRef, useState } from 'react';
import { host } from '../bridge/host';
import { Btn } from '../common/widgets';

type Phase = 'available' | 'installing' | 'ready' | 'error';
interface Found { version: string; current: string; notes: string[] }

export function UpdateNotice() {
  const [found, setFound] = useState<Found | null>(null), [phase, setPhase] = useState<Phase>('available'), [percent, setPercent] = useState(0), [step, setStep] = useState<'download' | 'unpack'>('download'), [problem, setProblem] = useState(''), [hidden, setHidden] = useState(false), [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    host.on('updateAvailable', m => { setFound(m); setPhase('available'); setHidden(false); setOpen(false); });
    host.on('updateProgress', m => { setPercent(m.percent); setStep(m.step); });
    host.on('updateReady', () => setPhase('ready'));
    host.on('updateError', m => { setProblem(m.text); setPhase('error'); });
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); toggle.current?.focus(); } };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);
  if (!found || hidden) return null;
  const apply = () => host.send('updateApply', {}), install = () => { setPercent(0); setStep('download'); setProblem(''); setOpen(false); setPhase('installing'); host.send('updateInstall', {}); };
  const idle = phase !== 'installing', ready = phase === 'ready';
  return <>
    {open && idle && <section id="update-notes" className="update-notes" aria-label={`Novidades da versão ${found.version}`}>
      <h2 className="sub">Novidades da versão {found.version}</h2>
      <ul>{found.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></section>}
    <div className={`notice update-notice ${phase === 'error' ? 'bad' : 'info'}`} role={phase === 'error' ? 'alert' : 'status'}>
      <p>{phase === 'installing' ? <>{step === 'download' ? 'Baixando' : 'Instalando'} a versão {found.version}… <progress value={percent} max={100} aria-label="Progresso da atualização" /> {percent}%</>
        : ready ? <><strong>Versão {found.version} pronta.</strong> Salve o que estiver aberto e clique em Reiniciar para concluir.</>
        : phase === 'error' ? problem
        : <><strong>Nova versão {found.version}</strong> disponível (você usa a {found.current}).</>}</p>
      {idle && found.notes.length > 0 && <Btn ref={toggle} kind="ghost" aria-expanded={open} aria-controls="update-notes" onClick={() => setOpen(!open)}>{open ? 'Esconder novidades' : 'Ver novidades'}</Btn>}
      {idle && (ready ? <Btn kind="primary" onClick={apply}>Reiniciar e atualizar</Btn> : <Btn kind="primary" onClick={install}>{phase === 'error' ? 'Tentar de novo' : 'Atualizar'}</Btn>)}
      {idle && <Btn kind="ghost" onClick={() => setHidden(true)}>{ready ? 'Fechar aviso' : 'Depois'}</Btn>}
    </div></>;
}
