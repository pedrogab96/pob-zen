// Confere o aplicativo contra o motor oficial rodando sozinho.
// uso: node testes/testar.mjs   (precisa de dist montado e do launcher "py")
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { motor } from './ponte.mjs';

const aqui = p => fileURLToPath(new URL(p, import.meta.url));
const shared = aqui('../../../../Shared/poe2-app/');
const ler = p => fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n');
let falhas = 0;
const conferir = (nome, ok, extra = '') => { console.log(`${ok ? 'PASSOU' : 'FALHOU'}  ${nome} ${extra}`); if (!ok) falhas++; };
const erroDe = p => p.then(() => null, e => e.message);

const arquivo = shared + 'builds-teste/Zencritic.xml', copia = path.join(os.tmpdir(), 'oficina-teste.xml');
const m = motor();
const e = { base: await m.pedir('abrir', { xml: ler(arquivo), nome: 'Zencritic' }) };
const luvas = e.base.itens.find(i => i.slot === 'Gloves').item.texto;

// erros não podem mudar a build
conferir('arquivo que não é build', /formato do Path of Building/.test(await erroDe(m.pedir('abrir', { xml: '<a></a>', nome: 'x' }))));
conferir('XML quebrado', !!(await erroDe(m.pedir('abrir', { xml: ler(arquivo).slice(0, 5000), nome: 'x' }))));
conferir('item sem sentido', /não reconheceu/.test(await erroDe(m.pedir('item_texto', { slot: 'Gloves', texto: 'qualquer coisa' }))));
conferir('item no lugar errado', /não cabe/.test(await erroDe(m.pedir('item_texto', { slot: 'Helmet', texto: luvas, novo: true }))));

e.item = await m.pedir('item_texto', { slot: 'Gloves', texto: luvas + '\n+50 to maximum Energy Shield\n-20% to Fire Resistance' });
const achado = (await m.pedir('passiva_buscar', { texto: 'energise' })).lista[0];
e.passiva = await m.pedir('passiva_alocar', { id: achado.id, atributo: 1 });
conferir('custo anunciado = pontos usados', achado.custo === e.passiva.alocadas && e.passiva.pontos[0][0] - e.item.pontos[0][0] === achado.custo, `${achado.custo}`);
const arv = await m.pedir('arvore');
const daBuild = new Set(e.passiva.xml.match(/<Spec\s[^>]*? nodes="([^"]*)"/)[1].split(',').map(Number));
const alocadas = arv.nos.filter(n => n.alocada), noId = new Map(arv.nos.map(n => [n.id, n]));
const pares = new Set(arv.ligacoes.map(p => [...p].sort((a, b) => a - b).join()));
conferir('árvore: posição, alocadas e ligações', noId.size === 4914 && arv.total.nos === 4914 && arv.nos.every(n => Number.isFinite(n.x) && Number.isFinite(n.y))
  && alocadas.length === daBuild.size && alocadas.every(n => daBuild.has(n.id)) && pares.size === arv.ligacoes.length && arv.ligacoes.flat().every(id => noId.has(id))
  && arv.raiz.every(c => noId.get(c.id)?.tipo === 'ClassStart'), `${arv.total.nos} nós, ${arv.total.ligacoes} ligações, ${alocadas.length} alocadas`);
const perto = arv.nos.filter(n => n.custo > 0 && !n.ascendencia && n.custo < 6).slice(0, 5), custos = [];
for (const n of perto) custos.push((await m.pedir('passiva_buscar', { texto: n.nome })).lista.find(x => x.id === n.id)?.custo);
conferir('árvore: custo igual ao da busca', perto.length === 5 && perto.every((n, i) => custos[i] === undefined || custos[i] === n.custo) && custos.some(c => c !== undefined), custos.join(' '));
e.troca = await m.pedir('item_trocar', { slot: 'Ring 2', id: 0 });
fs.writeFileSync(copia, e.troca.xml);
e.reaberta = await m.pedir('abrir', { xml: ler(copia), nome: 'copia' });
conferir('cópia reaberta é igual à salva', e.reaberta.xml === e.troca.xml);

const saida = execFileSync('py', ['-I', shared + 'prova-motor/run.py', aqui('../../motores/v0.25.0'), aqui('sozinho.lua'), arquivo, copia], { encoding: 'utf8', maxBuffer: 1 << 28 });
const so = {};
for (const l of saida.split(/\r?\n/)) { const [r, etapa, k, v] = l.split('\t'); if (r === 'RESULT') (so[etapa] ??= {})[k] = Number(v); }
for (const etapa of Object.keys(e)) {
  let n = 0; const erradas = [];
  for (const s of e[etapa].numeros) {
    if (s.n === undefined) continue;
    const v = so[etapa][s.id]; n++;
    // sem casas decimais o motor às vezes corta a fração (1,9 vira 1) e às vezes arredonda
    const perto = x => s.casas ? Math.abs(x - s.n) <= 0.5001 * 10 ** -s.casas : [Math.trunc(x + 1e-9 * Math.sign(x)), Math.round(x)].includes(s.n);
    if (v === undefined || ![v, v * 100, v * 100 - 100].some(perto)) erradas.push(`${s.id}: tela ${s.n}, motor ${v}`);
  }
  const dano = e[etapa].skill.bruto;
  conferir(`${etapa}: ${n} números iguais ao motor sozinho`, !erradas.length && Math.abs(dano - so[etapa].CombinedDPS) < 1e-6, `dano ${dano} ${erradas.join('; ')}`);
}

// Abrir e salvar sem mexer não pode perder partes da build. Duas mudanças são do próprio motor:
// ModRange (marca de linha de item sem valor variável) e grupo de skill repetido de um item, que ele junta num só.
for (const arq of fs.readdirSync(shared + 'builds-teste').filter(f => f.endsWith('.xml'))) {
  const xml = ler(path.join(shared, 'builds-teste', arq));
  const r = await m.pedir('abrir', { xml, nome: arq });
  const contar = t => { const c = {}; for (const [, tag] of t.matchAll(/<([A-Z]\w*)/g)) c[tag] = (c[tag] ?? 0) + 1; return c; };
  const a = contar(xml), b = contar(r.xml);
  const gems = t => new Set([...t.matchAll(/ nameSpec="([^"]*)"/g)].map(x => x[1]));
  const juntados = a.Skill - b.Skill;
  const menos = Object.keys(a).filter(k => k !== 'ModRange' && (b[k] ?? 0) < a[k] - (k === 'Skill' || k === 'Gem' ? juntados : 0)).map(k => `${k} ${a[k]}->${b[k] ?? 0}`);
  const nos = t => [...t.matchAll(/<Spec\s[^>]*? nodes="([^"]*)"/g)].reduce((s, x) => s + x[1].split(',').length, 0);
  conferir(`${arq}: nada se perde ao salvar`, !menos.length && [...gems(xml)].every(g => gems(r.xml).has(g)) && nos(xml) === nos(r.xml) + r.passivasPerdidas.length, `${menos.join(', ')} | ${juntados} grupos repetidos juntados | avisa passivas fora: ${r.passivasPerdidas.join(', ') || 'nenhuma'} | ${r.skill.nome} ${r.skill.texto}`);
}
m.fechar();
console.log(falhas ? `${falhas} falha(s)` : 'Tudo passou');
process.exit(falhas ? 1 : 0);
