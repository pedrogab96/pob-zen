// Two ways to bring a build in: a Path of Building code and a character of the person's account on the game's website.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { engine } from '../bridge/engine';
import { host } from '../bridge/host';
import type { HostEvents } from '../bridge/types';
import { decodeBuild } from '../comum/import-code';
import { Btn } from '../comum/pecas';
import { actions, getStore, notice } from './store';

function Janela({ id, title, children, footer, onClose }: { id: string; title: string; children: ReactNode; footer: ReactNode; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialog.current!.showModal();
    return () => { if (opener?.isConnected) opener.focus(); };
  }, []);
  return <dialog ref={dialog} aria-labelledby={id} onCancel={e => { e.preventDefault(); onClose(); }}><h2 id={id}>{title}</h2>{children}<footer>{footer}</footer></dialog>;
}

export function ImportarCodigo({ onClose }: { onClose(): void }) {
  const [code, setCode] = useState(''), [error, setError] = useState(''), [wait, setWait] = useState(false);
  const go = async () => {
    setWait(true); setError('');
    try { const xml = await decodeBuild(code); onClose(); void actions.openFile({ xml, name: 'Build importada' }); }
    catch (e) { setError((e as Error).message); setWait(false); }
  };
  return <Janela id="codeTitle" title="Importar código" onClose={onClose} footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="primary" disabled={wait || !code.trim()} onClick={() => void go()}>Abrir build</Btn></>}>
    <div className="field dialog-field"><label htmlFor="codeText">Código que o Path of Building gera em Export</label>
      <textarea className="input" id="codeText" rows={7} spellCheck={false} autoFocus value={code} aria-invalid={!!error} aria-describedby="codeErr" onChange={e => setCode(e.target.value)} />
      <span className="err cap" id="codeErr" role="alert">{error}</span></div></Janela>;
}

type Person = HostEvents['poeCharacters']['characters'][number];
const START = 'Você entra na sua conta no navegador. A senha nunca passa por este aplicativo.';
export function ImportarPoe({ onClose }: { onClose(): void }) {
  const [list, setList] = useState<Person[] | null>(null), [at, setAt] = useState<number | null>(null), [league, setLeague] = useState(''), [name, setName] = useState('');
  const [status, setStatus] = useState({ text: START, bad: false }), [wait, setWait] = useState(false), alive = useRef(true);
  const shown = (list ?? []).filter(c => !league || c.league === league).sort((a, b) => b.level - a.level), chosen = shown.some(c => c.name === name) ? name : shown[0]?.name ?? '';
  const ask = (askAgain: boolean) => { setWait(true); setStatus({ text: 'Buscando seus personagens… Se o navegador abrir, entre na sua conta lá.', bad: false }); host.send('poeCharacters', { askAgain }); };
  useEffect(() => {
    alive.current = true;
    const stop = (text: string, bad: boolean) => { if (alive.current) { setWait(false); setStatus({ text, bad }); } };
    host.on('poeSession', m => { if (m.signedIn && alive.current) ask(false); });
    host.on('poeCharacters', m => { setList(m.characters); setAt(m.at ?? null); stop(m.characters.length ? 'Escolha um personagem e clique em Importar.' : 'Essa conta não tem personagens de Path of Exile 2.', !m.characters.length); });
    host.on('poeSignedOut', () => { setList(null); stop('Você saiu da conta. Entre de novo para usar outra.', false); });
    host.on('poeError', m => stop(m.text, true));
    host.on('poeCharacter', m => void (async () => {
      if (!alive.current) return; // closed while the website was answering: nothing is opened behind the person's back
      try {
        const r = await engine.ask('character_import', { character: m.character, name: m.name, who: m.name });
        if (!alive.current) { const b = getStore().current; if (b) void engine.ask('open', { xml: b.xml, name: b.name }, { quiet: true }).catch(() => {}); return; }
        onClose();
        await actions.openFile({ xml: r.xml, name: m.name });
        if (m.fromFile && m.at) notice(`Usei o personagem guardado no computador (${new Date(m.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}).`);
      } catch (e) { stop((e as Error).message || 'Não consegui abrir o personagem.', true); }
    })());
    host.send('poeSession', {});
    return () => { alive.current = false; };
  }, [onClose]);
  const leagues = [...new Set((list ?? []).map(c => c.league).filter((x): x is string => !!x))];
  const footer = list ? <><Btn kind="ghost" disabled={wait} onClick={() => host.send('poeSignOut', {})}>Sair da conta</Btn><Btn disabled={wait} onClick={() => ask(true)}>Atualizar lista</Btn><Btn onClick={onClose}>Cancelar</Btn>
    <Btn kind="primary" disabled={wait || !chosen} onClick={() => { setWait(true); setStatus({ text: 'Buscando o personagem…', bad: false }); host.send('poeCharacter', { name: chosen }); }}>Importar</Btn></>
    : <><Btn onClick={onClose}>Cancelar</Btn><Btn kind="primary" disabled={wait} onClick={() => ask(false)}>Entrar com a conta do jogo</Btn></>;
  return <Janela id="poeTitle" title="Importar do Path of Exile" onClose={onClose} footer={footer}>
    <p role={status.bad ? 'alert' : 'status'}>{status.text}</p>
    {!!list?.length && <div className="field dialog-field">{leagues.length > 1 && <><label htmlFor="poeLeague">Liga</label><select className="input" id="poeLeague" value={league} onChange={e => setLeague(e.target.value)}><option value="">Todas as ligas</option>{leagues.map(l => <option key={l}>{l}</option>)}</select></>}
      <label htmlFor="poeChars">Personagem</label><select className="input" id="poeChars" size={8} value={chosen} onChange={e => setName(e.target.value)}>{shown.map(c => <option key={c.name} value={c.name}>{c.name} · {c.class}, nível {c.level}</option>)}</select>
      {at && <span className="cap">Lista de {new Date(at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>}</div>}</Janela>;
}
