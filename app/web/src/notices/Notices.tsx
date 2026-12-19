// Warnings: what the engine said about the build, and the lines it does not calculate.
import type { BuildState } from '../bridge/types';
import type { Store } from '../builds/store';
import { formatNumber } from '../common/numbers';
import { useNames } from '../common/names';
import { Text } from '../common/widgets';
import { translateWarning, warningTitle } from '../common/texts';

interface Card { title: string; body: string; names?: string[] }
type Lost = Store['lost'];
export function warningCards(b: BuildState, lost: Lost): Card[] {
  const cards: Card[] = [];
  if (lost.gems.length) cards.push({ title: 'Gemas fora do motor', names: lost.gems, body: lost.gems.length === 1
    ? 'A versão do motor não conhece esta gema. Ela saiu da build. O arquivo salvo também fica sem ela.'
    : 'A versão do motor não conhece estas gemas. Elas saíram da build. O arquivo salvo também fica sem elas.' });
  if (lost.passives.length) cards.push({ title: 'Passivas fora do motor', names: lost.passives, body: 'O motor não liga estas passivas ao resto da árvore, então elas ficam fora das contas. O arquivo salvo também fica sem elas.' });
  if (b.treeVersion !== b.latestTreeVersion) cards.push({ title: 'Árvore antiga', body: `Esta build usa a árvore ${formatNumber(b.treeVersion, 1)}. A mais nova do motor é a ${formatNumber(b.latestTreeVersion, 1)}, então algumas passivas podem ser diferentes do jogo de hoje.` });
  return [...cards, ...b.warnings.map(w => ({ title: warningTitle(w), body: translateWarning(w) }))];
}
export const warningCount = (b: BuildState, lost: Lost) => warningCards(b, lost).length + b.outside.length;

export function Notices({ build, lost }: { build: BuildState; lost: Lost }) {
  const said = useNames(), cards = warningCards(build, lost), origins = [...new Set(build.outside.map(o => o.origin))];
  return <div className="notices">
    <section aria-labelledby="wBuild"><h2 className="sub" id="wBuild">Sobre esta build</h2>
      {cards.length ? <ul>{cards.map((c, i) => <li className="warn-card" key={i}><strong>{c.title}</strong><p>{c.body}</p>{c.names && <ul className="names">{c.names.map((n, k) => <li key={k}>{n}</li>)}</ul>}</li>)}</ul> : <p>Nenhum aviso.</p>}</section>
    <section aria-labelledby="wOut"><h2 className="sub" id="wOut">O que o motor não calcula</h2>
      <p className="cap">{origins.length ? 'Estas linhas estão na build, mas não entram em nenhum número desta tela.' : 'Nenhuma linha da build ficou fora das contas.'}</p>
      {origins.length > 0 && <ul>{origins.map(o => <li className="warn-card" key={o}><strong>{o}</strong><ul className="names lines">{build.outside.filter(x => x.origin === o).map((x, k) => <li key={k}><Text of={said.line(x.line)} /></li>)}</ul></li>)}</ul>}</section></div>;
}
