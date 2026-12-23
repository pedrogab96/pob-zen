// Settings of the app. For now: the shortcuts used inside the game. The app (Windows side) validates and keeps them; this screen only asks.
import { useEffect, useState, type KeyboardEvent } from 'react';
import { host } from '../bridge/host';
import type { Shortcut, ShortcutId } from '../bridge/types';
import { Btn, say } from '../common/widgets';

const ACTIONS: Record<ShortcutId, { name: string; what: string }> = {
  look: { name: 'Preço do item', what: 'Com o mouse sobre um item, abre o preço e o efeito dele na build.' },
  store: { name: 'Salvar item', what: 'Copia o item sob o mouse para a lista de itens da build.' },
  screen: { name: 'Preço das recompensas', what: 'Mostra quanto valem as recompensas do livro da Expedição ou do Ritual.' },
};

/** The Windows key code of a physical key, or null for a key that cannot be a shortcut. */
function keyCode(code: string): number | null {
  const letter = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(code);
  if (letter) return (letter[1] ?? letter[2]!).charCodeAt(0);
  const f = /^F([1-9]|1[0-2])$/.exec(code);
  return f ? 111 + Number(f[1]) : null;
}

export function Settings() {
  const [list, setList] = useState<Shortcut[] | null>(null), [recording, setRecording] = useState<ShortcutId | null>(null), [problem, setProblem] = useState<{ id?: string | null; text: string } | null>(null), [late, setLate] = useState(false);
  useEffect(() => {
    let asked = false;
    host.on('shortcuts', m => {
      setList(m.items); setLate(false);
      setProblem(m.error ? { id: m.id, text: m.error } : null);
      const changed = m.items.find(x => x.id === m.id);
      if (changed && !m.error) say(`Salvo. ${ACTIONS[changed.id].name}: ${changed.label}.`);
      else if (asked && !m.id && !m.error) say('Atalhos padrão restaurados.');
      asked = true;
    });
    host.send('shortcutsGet', {});
    const wait = setTimeout(() => setLate(true), 4000);
    return () => { clearTimeout(wait); host.on('shortcuts', () => {}); };
  }, []);

  const record = (id: ShortcutId) => { setRecording(id); setProblem(null); };
  const keys = (id: ShortcutId) => (e: KeyboardEvent) => {
    if (recording !== id) return;
    if (e.key === 'Tab') { setRecording(null); return; } // moving on gives up
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { setRecording(null); return; }
    if (e.repeat || ['Control', 'Alt', 'AltGraph', 'Shift', 'Meta'].includes(e.key)) return; // waits for the key that completes it
    const key = keyCode(e.code);
    if (key === null || e.metaKey) { setProblem({ id, text: 'Use Ctrl, Alt ou Shift com uma letra, um número ou uma tecla de F1 a F12.' }); return; }
    setRecording(null);
    host.send('shortcutSet', { id, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, key });
  };

  return <div className="settings"><h2 className="sub" id="shortcutsTitle">Atalhos no jogo</h2>
    <p className="cap">Só funcionam com o Path of Exile 2 em primeiro plano. Clique em Alterar e aperte a nova combinação.</p>
    {!list ? <p role={late ? 'alert' : 'status'}>{late ? 'Os atalhos só podem ser vistos e alterados no aplicativo do Windows.' : 'Lendo os atalhos…'}</p> : <>
      <ul aria-labelledby="shortcutsTitle">{list.map(x => {
        const { name, what } = ACTIONS[x.id], on = recording === x.id, wrong = problem?.id === x.id;
        return <li key={x.id}>
          <div><strong>{name}</strong><p className="cap">{what}</p>
            {x.busy && <p className="err cap">Outro programa está usando esta combinação. Feche-o ou escolha outra.</p>}
            <p className="err cap" id={`err-${x.id}`} role="alert">{wrong ? problem.text : ''}</p></div>
          <kbd className={on ? 'recording' : undefined}>{on ? 'Aperte as teclas…' : x.label}</kbd>
          <Btn aria-label={on ? `Cancelar a alteração de ${name}` : `Alterar o atalho de ${name}, hoje ${x.label}`} aria-describedby={wrong ? `err-${x.id}` : undefined}
            onClick={() => on ? setRecording(null) : record(x.id)} onKeyDown={keys(x.id)} onKeyUp={e => { if (on) e.preventDefault(); }} onBlur={() => on && setRecording(null)}>{on ? 'Cancelar' : 'Alterar'}</Btn>
        </li>;
      })}</ul>
      {problem && !problem.id && <p className="err" role="alert">{problem.text}</p>}
      <div><Btn disabled={list.every(x => x.isDefault)} onClick={() => { setRecording(null); host.send('shortcutsReset', {}); }}>Restaurar padrão</Btn></div></>}
  </div>;
}
