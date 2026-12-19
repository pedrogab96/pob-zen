// The choice of attribute (Strength, Dexterity or Intelligence). Choosing applies it; Cancel and Esc change nothing.
import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { BuildState, PassiveInfo } from '../bridge/types';
import { formatNumber } from '../common/numbers';
import { Btn } from '../common/widgets';
import { Icon } from './Icon';
import { nameOf, plural, points } from './passive';

let lastChoice = ''; // the next time, this one comes first
export const rememberAttribute = (a: string) => { lastChoice = a; };

interface Props { node: MapNode; info: PassiveInfo; build: BuildState; mode: number; onChoose(attribute: string): void; onClose(): void }
export function Attribute({ node: n, info: i, build, mode, onChoose, onClose }: Props) {
  const dlg = useRef<HTMLDialogElement>(null), from = useRef(document.activeElement as HTMLElement | null);
  const has = n.allocated, now = has ? i.attribute ?? '' : '', by = TreeModel.state.byId;
  const k = [n, ...i.pathIds.map(x => by.get(x))].filter(x => x?.attribute && !x.allocated).length, same = k > 1 ? ' Todas recebem a mesma escolha.' : '';
  const cost = `Custa ${points(i.cost ?? 0)}${mode ? ` das armas ${mode}` : ''}.`;
  useEffect(() => {
    const d = dlg.current!;
    d.showModal();
    const ops = [...d.querySelectorAll<HTMLButtonElement>('.attr-op:not(:disabled)')];
    (ops.find(b => b.dataset.a === lastChoice) ?? ops[0])?.focus();
    return () => { d.close(); };
  }, []);
  const close = () => { onClose(); const f = from.current; requestAnimationFrame(() => (f?.isConnected && f !== document.body ? f : document.getElementById('treeCanvas'))?.focus()); };
  const keys = (e: KeyboardEvent) => {
    const l = [...dlg.current!.querySelectorAll<HTMLButtonElement>('.attr-op:not(:disabled)')], j = l.indexOf(document.activeElement as HTMLButtonElement);
    const m = ({ ArrowDown: j + 1, ArrowUp: j - 1 } as Record<string, number>)[e.key];
    if (m === undefined || !l.length) return;
    e.preventDefault(); l[(m + l.length) % l.length]!.focus();
  };
  return <dialog className="attr" ref={dlg} aria-labelledby="atT" aria-describedby="atD" onCancel={e => { e.preventDefault(); close(); }} onMouseDown={e => { if (e.target === dlg.current) { e.preventDefault(); close(); } }} onKeyDown={keys}>
    <h2 id="atT">Escolha o atributo</h2>
    <p id="atD">{has ? 'O novo atributo entra no lugar do atual.' : n.attribute
      ? <>{k > 1 && `O caminho passa por ${k === 2 ? 'mais uma passiva' : `mais ${k - 1} passivas`} de atributo.${same} `}{cost}</>
      : <>O caminho até <span lang="en">{nameOf(n)}</span> passa por {plural(k, 'passiva')} de atributo.{same} {cost}</>}</p>
    <ul>{(i.attributes ?? []).map(a => <li key={a}><button type="button" className="attr-op" data-a={a} disabled={a === now} onClick={() => { lastChoice = a; onChoose(a); }}>
      <Icon n={n} size={40} icon={`Art/2DArt/SkillIcons/passives/plus${a.toLowerCase()}.dds`} />
      <span><b lang="en">{a}</b><span className="cap">{a === now ? 'Atual' : `Você tem ${formatNumber(build.attributes?.[a] ?? 0, 0)}`}</span></span></button></li>)}</ul>
    <footer><Btn onClick={close}>Cancelar</Btn></footer></dialog>;
}
