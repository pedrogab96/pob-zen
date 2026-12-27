// The frame of the app: build bar, tabs and the open area. Areas not rebuilt yet say so instead of pretending.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Item } from './bridge/types';
import { host } from './bridge/host';
import { ImportCode, ImportMobalytics, ImportPoe } from './builds/ImportDialogs';
import { actions, getStore, isDirty, notice, useStore, type Store } from './builds/store';
import { Btn, Live, Menu, Tabs, say } from './common/widgets';
import { Notices, warningCount } from './notices/Notices';
import { Equipment } from './equipment/Equipment';
import { Gems } from './gems/Gems';
import { Tree } from './tree/Tree';
import { Numbers } from './numbers/Numbers';
import { Compare } from './compare/Compare';
import { tradeLink } from './trade/trade';
import { TradeView } from './trade/TradeView';
import { UpdateNotice } from './update/Update';
import { Damage } from './damage/Damage';
import { Settings } from './settings/Settings';

type Import = 'code' | 'poe' | 'mobalytics' | null;

function stateText(s: Store) {
  if (s.phase === 'loading') return 'Abrindo…';
  if (s.phase === 'error') return 'Não abriu';
  if (!s.current) return 'Nenhuma build aberta';
  if (s.busy) return 'Calculando…';
  return isDirty(s) ? 'Mudanças não salvas' : s.history.length ? 'Salvo' : 'Sem alterações';
}

function Stage({ s, onImport }: { s: Store; onImport(which: Import): void }) {
  const open = <Btn kind="primary" onClick={actions.pickFile}>Escolher arquivo</Btn>;
  if (s.phase === 'loading') return <div className="stage" aria-busy="true"><div><div className="skeleton" /><p role="status">Abrindo {s.loadingName}…</p><Btn onClick={actions.cancelOpening}>Cancelar</Btn></div></div>;
  if (s.phase === 'error') return <div className="stage"><div role="alert"><h2 className="sub">Não consegui abrir esta build</h2><p>{s.loadError}</p></div><div className="acts"><Btn kind="primary" onClick={actions.pickFile}>Escolher outro arquivo</Btn><Btn onClick={actions.retry}>Tentar de novo</Btn>{s.current && <Btn onClick={actions.closeError}>Voltar para a build aberta</Btn>}</div></div>;
  return <div className="stage"><div><h2 className="sub">Abra uma build para começar</h2><p>Um arquivo do Path of Building, um código, um guia do Mobalytics ou o seu personagem.</p></div>
    <div className="acts">{open}<Btn onClick={() => onImport('code')}>Importar código</Btn><Btn onClick={() => onImport('poe')}>Importar do PoE</Btn><Btn onClick={() => onImport('mobalytics')}>Importar do Mobalytics</Btn></div></div>;
}

export function App() {
  const s = useStore(x => x), b = s.current, [picked, setTab] = useState('equip'), tab = picked === 'compare' && !s.other ? 'equip' : picked, [importing, setImporting] = useState<Import>(null), [menu, setMenu] = useState(false), [address, setAddress] = useState<string | null>(null), [incoming, setIncoming] = useState<{ text: string; n: number } | null>(null);
  const ready = s.phase === 'ready' && !!b, locked = s.busy || s.phase === 'loading';
  const closeImport = useCallback(() => setImporting(null), []), opened = useCallback(() => setAddress(null), []);
  useEffect(() => { document.title = b ? `${b.name} · POB Zen` : 'POB Zen'; }, [b]);
  // The trade site's "copy to the app" button: the item goes (in English, as the site gives it, with no translation) to the paste panel of Equipment, which shows what it would change.
  useEffect(() => {
    let n = 0;
    host.on('tradeItemText', m => void (async () => {
      const st = getStore();
      if (st.phase !== 'ready' || !st.current) { notice('Abra uma build para colar o item.', true); return; }
      setTab('equip'); setIncoming({ text: m.text, n: ++n });
    })());
  }, []);
  const trade = async (item: Item) => {
    notice('Preparando a busca no Trade…');
    try {
      const { link, missing } = await tradeLink(item);
      setAddress(link); setTab('trade');
      notice(missing.length ? 'O site de trade não tem estas linhas, e elas ficaram fora da busca: ' + missing.join('; ') : '', missing.length > 0);
    } catch (e) { if ((e as Error).message) notice((e as Error).message, true); }
  };
  // A build loaded to compare opens its tab; stopping (or opening another build) closes it.
  useEffect(() => { if (s.other) setTab('compare'); }, [s.other]);
  const undo = () => void actions.undo().then(ok => { if (ok) say('Desfeito.'); });
  const tabs = [{ id: 'equip', label: 'Equipamento' }, { id: 'gems', label: 'Gemas' }, { id: 'damage', label: 'Dano' }, { id: 'tree', label: 'Árvore' }, { id: 'numbers', label: 'Todos os números' }, ...(s.other ? [{ id: 'compare', label: 'Comparar' }] : []), { id: 'trade', label: 'Trade' }, { id: 'warnings', label: 'Avisos', ...(b && { count: warningCount(b, s.lost) }) }, { id: 'settings', label: 'Configurações' }];

  let area: ReactNode;
  if (tab === 'trade') area = <main id="main" className="solo"><TradeView url={address} covered={menu || !!importing} onOpened={opened} /></main>;
  else if (tab === 'settings') area = <main id="main" className="solo"><Settings /></main>; // of the app, not of a build: it opens with none
  else if (!ready) area = <main id="main" className="solo"><Stage s={s} onImport={setImporting} /></main>;
  else if (tab === 'equip') area = <Equipment key={s.opened} build={b} was={s.previous} busy={s.busy} onTrade={item => void trade(item)} incoming={incoming} onTaken={() => setIncoming(null)} />;
  else if (tab === 'gems') area = <Gems key={s.opened} opened={s.opened} build={b} was={s.previous} busy={s.busy} />;
  else if (tab === 'damage') area = <main id="main" className="solo"><Damage key={s.opened} build={b} /></main>;
  else if (tab === 'tree') area = <Tree key={s.opened} opened={s.opened} build={b} was={s.previous} busy={s.busy} />;
  else if (tab === 'numbers') area = <main id="main" className="solo"><Numbers build={b} was={s.previous} change={s.lastChange} busy={s.busy} /></main>;
  else if (tab === 'compare' && s.other) area = <Compare build={b} other={s.other} opened={s.opened} busy={s.busy} />;
  else if (tab === 'warnings') area = <main id="main" className="solo"><Notices build={b} lost={s.lost} /></main>;
  else area = <main id="main" className="solo"><div className="stage"><div><h2 className="sub">{tabs.find(t => t.id === tab)!.label}</h2><p>Esta área ainda não foi refeita. Por enquanto ela só existe na versão atual do aplicativo.</p></div><Btn onClick={() => setTab('equip')}>Ir para o equipamento</Btn></div></main>;

  return <><a className="skip" href="#main" onClick={e => { e.preventDefault(); (document.getElementById('mid') ?? document.getElementById('main'))?.focus(); }}>Pular para o conteúdo</a>
    <header className="buildbar"><div className="who"><h1 id="who">{b?.name ?? 'POB Zen'}</h1>{b && <span className="cap">{b.ascendancy || b.class}, nível {b.level}</span>}<span className={`state${isDirty(s) && !s.busy ? ' dirty' : ''}`} role="status">{stateText(s)}</span></div>
      <Btn disabled={!ready || locked || !s.history.length} title={s.lastChange ? `Desfazer: ${s.lastChange}` : undefined} onClick={undo}>Desfazer</Btn>
      <Btn disabled={!ready || locked} title="Abre outra build só para comparar com esta. Ela não muda nem é salva." onClick={actions.askCompare}>Comparar</Btn>
      <Menu label="Mais" onOpen={setMenu} items={[{ label: 'Abrir build', run: actions.pickFile, disabled: locked }, { label: 'Importar código', run: () => setImporting('code'), disabled: locked }, { label: 'Importar do PoE', run: () => setImporting('poe'), disabled: locked }, { label: 'Importar do Mobalytics', run: () => setImporting('mobalytics'), disabled: locked }, ...(b?.importHash ? [{ label: 'Atualizar do jogo', run: actions.updateFromGame, disabled: !ready || locked }] : []), { label: 'Salvar como', run: () => actions.save(true), disabled: !ready || locked }]} />
      <Btn kind="primary" disabled={!ready || locked || (!isDirty(s) && !!s.filePath)} onClick={() => actions.save(false)}>Salvar</Btn></header>
    <Tabs label="Áreas da build" tabs={tabs} value={tab} onChange={setTab} controls="main" />
    {area}
    <div className="app-notices"><UpdateNotice />
    {s.notice && <div className={`notice app-notice ${s.notice.error ? 'bad' : 'info'}`} role={s.notice.error ? 'alert' : 'status'}><p>{s.notice.text}</p>{s.notice.action && <Btn onClick={s.notice.action.run}>{s.notice.action.label}</Btn>}<Btn kind="ghost" onClick={() => notice('')}>Fechar</Btn></div>}</div>
    <Live />
    {importing === 'code' && <ImportCode onClose={closeImport} />}{importing === 'poe' && <ImportPoe onClose={closeImport} />}{importing === 'mobalytics' && <ImportMobalytics onClose={closeImport} />}</>;
}
