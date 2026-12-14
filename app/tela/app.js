'use strict';
const $ = id => document.getElementById(id);
const janela = window.chrome.webview;
const DEMORA = 90000;

let estado = null, antes = null;   // resultado do motor agora e antes da última mudança
let mudanca = '';                  // frase da última mudança
let historico = [];                // builds anteriores, para o Desfazer
let salvo = '';                    // texto da build como está no arquivo
let perdidas = [];                 // passivas do arquivo que o motor não aceitou
let achados = null, espaco = 'Weapon 1', reabrindo = false;
let modo = '';                     // o que está aberto no item: '', 'trocar', 'editar' ou 'colar'

// ---- conversa com o motor ----
let ultimoPedido = 0;
const esperando = new Map();
function motor(pedido, dados = {}) {
  const n = ++ultimoPedido;
  return new Promise((ok, falha) => {
    const relogio = setTimeout(() => caiu('O motor demorou demais para responder.'), DEMORA);
    esperando.set(n, { ok, falha, relogio });
    janela.postMessage({ tipo: 'motor', dados: { n, pedido, ...dados } });
    ocupado();
  }).finally(ocupado);
}
function ocupado() {
  const calculando = esperando.size > 0;
  document.body.classList.toggle('ocupado', calculando);
  $('situacao').textContent = calculando ? 'Calculando...' : estado && estado.xml !== salvo ? 'Mudanças não salvas' : '';
  $('abrir').disabled = $('abrir2').disabled = calculando;
  $('desfazer').disabled = calculando || !historico.length;
  $('salvar').disabled = calculando || !estado;
}
janela.addEventListener('message', ({ data: m }) => {
  if (m.tipo === 'motor') {
    const r = m.dados, e = esperando.get(r.n);
    if (!e) return;
    clearTimeout(e.relogio);
    esperando.delete(r.n);
    if (r.erro !== undefined) e.falha(new Error(r.erro)); else e.ok(r.ok);
  } else if (m.tipo === 'motorCaiu') caiu('O motor parou de repente.');
  else if (m.tipo === 'arquivo') abrirArquivo(m);
  else if (m.tipo === 'salvo') { salvo = m.xml; avisarPendente(); ocupado(); recado('Cópia salva em ' + m.caminho); }
  else if (m.tipo === 'erro') recado(m.texto, true);
});

// Se o motor cair, liga outro e reabre a última build boa.
async function caiu(motivo) {
  for (const e of esperando.values()) { clearTimeout(e.relogio); e.falha(new Error('')); }
  esperando.clear();
  if (reabrindo) return;
  reabrindo = true;
  janela.postMessage({ tipo: 'reiniciarMotor' });
  try {
    if (estado) await motor('abrir', { xml: estado.xml, nome: estado.nome });
    recado(motivo + (estado ? ' Liguei de novo e reabri sua build como estava. Se você tinha acabado de pedir algo, peça de novo.' : ' Liguei de novo. Tente abrir a build outra vez.'), true);
  } catch {
    recado(motivo + ' Não consegui ligar de novo.', true, ['Tentar de novo', () => caiu(motivo)]);
  }
  reabrindo = false;
  ocupado();
}

// Toda mudança de build passa por aqui. Erro do motor vira recado e a tela fica como estava.
async function pedirEstado(pedido, dados, aoChegar) {
  if (esperando.size) return;
  recado('');
  try {
    const r = await motor(pedido, dados);
    aoChegar(r);
    estado = r;
    modo = '';
    avisarPendente();
    desenhar();
    ocupado();
    if (!$('passivas').hidden) buscar();
  } catch (e) {
    if (e.message) recado(e.message, true);
  }
}
const abrirArquivo = m => pedirEstado('abrir', { xml: m.xml, nome: m.nome }, r => {
  antes = null; historico = []; salvo = r.xml; achados = null; perdidas = r.passivasPerdidas;
  if (!r.itens.some(e => e.slot === espaco)) espaco = r.itens[0].slot;
  const a = r.atributos;
  $('atributo').value = a.Strength >= a.Dexterity && a.Strength >= a.Intelligence ? 1 : a.Dexterity >= a.Intelligence ? 2 : 3;
  $('busca').value = '';
});
const mudar = (frase, pedido, dados) => pedirEstado(pedido, dados, r => {
  historico.push(estado.xml);
  antes = estado;
  mudanca = typeof frase === 'function' ? frase(r) : frase;
});
const desfazer = () => pedirEstado('abrir', { xml: historico.at(-1), nome: estado.nome }, () => { historico.pop(); antes = null; });
const avisarPendente = () => janela.postMessage({ tipo: 'pendente', valor: estado.xml !== salvo });

// ---- desenho ----
function h(tag, atributos, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(atributos ?? {})) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...filhos.flat().filter(f => f != null && f !== false));
  return e;
}
function recado(texto, erro = false, acao) {
  const r = $('recado');
  r.hidden = !texto;
  r.classList.toggle('erro', erro);
  r.firstElementChild.textContent = texto;
  $('recadoAcao').hidden = !acao;
  if (acao) { $('recadoAcao').textContent = acao[0]; $('recadoAcao').onclick = acao[1]; }
}

const numero = (n, casas) => n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
function diferenca(agora, era) {
  if (agora?.n === undefined || era?.n === undefined) return agora?.texto === era?.texto ? null : { texto: 'mudou', classe: '' };
  const d = agora.n - era.n;
  if (Math.abs(d) < 0.5 * 10 ** -agora.casas) return null;
  return { texto: (d > 0 ? '+' : '−') + numero(Math.abs(d), agora.casas) + (agora.sufixo ?? ''), classe: d > 0 !== !!agora.menorMelhor ? 'melhor' : 'pior' };
}

function desenhar() {
  $('vazio').hidden = true;
  $('oficina').hidden = false;
  $('nome').textContent = estado.nome;
  $('personagem').textContent = `${estado.ascendencia !== 'None' ? estado.ascendencia : estado.classe}, nível ${estado.nivel}`;
  const [p, c1, c2, asc] = estado.pontos.map(x => x.join(' de '));
  $('pontos').textContent = `Pontos usados: ${p}. Conjunto de armas 1: ${c1}. Conjunto de armas 2: ${c2}. Ascendência: ${asc}.`;
  desenharResumo();
  desenharContexto();
  desenharMudanca();
  desenharNumeros();
  desenharAvisos();
  desenharItens();
  desenharAchados();
  pedirArvore();
}

// A árvore vem do motor só com a aba aberta, e de novo quando a build muda.
let arvoreDe = '';
function pedirArvore() {
  if (!estado || $('arvore').hidden || arvoreDe === estado.xml) return;
  const xml = arvoreDe = estado.xml, build = estado;
  Arvore.carregando();
  motor('arvore').then(r => {
    if (estado.xml === xml) Arvore.mostrar(r, build); // se a build mudou, a nova desenhar() pede a sua árvore
  }, e => { arvoreDe = ''; Arvore.erro(e.message || 'Não consegui desenhar a árvore. Tente de novo.'); });
}

const pegar = (e, id) => e?.numeros.find(n => n.id === id);
const mudou = id => antes && diferenca(pegar(estado, id), pegar(antes, id));
const marca = d => d ? h('em', { class: d.classe }, d.texto) : '';
const danoDe = e => ({ ...e.skill, casas: 1 });
const nomeDoInimigo = () => INIMIGOS[estado.inimigo.tipoId] ?? estado.inimigo.tipo ?? 'inimigo não definido';

// O que importa primeiro: quanto a build bate e quanto ela aguenta.
function desenharResumo() {
  const k = estado.skill;
  $('manchete').replaceChildren(
    h('h2', {}, k.media ? 'Dano médio' : 'Dano por segundo'),
    h('p', { class: 'grande dano' }, h('strong', { id: 'dano' }, k.texto), marca(antes && diferenca(danoDe(estado), danoDe(antes)))),
    h('p', { class: 'dica' }, `${k.minion ?? k.nome} contra ${nomeDoInimigo()}, nível ${estado.inimigo.nivel}`),
    k.desligada !== undefined ? h('p', { class: 'pior' }, 'O motor não calcula esta skill assim: ' + (k.desligada || 'skill desligada')) : '');

  const protecao = texto => {
    const [, valor, resto] = texto.match(/^(\S+) \((.+)\)$/) ?? [null, texto];
    return resto === 'Immune' ? 'imune' : [h('small', {}, resto && resto + ' de sobra'), ' ' + valor];
  };
  const campo = (id, como = t => t) => h('td', {}, marca(mudou(id)), ' ', como(pegar(estado, id)?.texto ?? 'não há'));
  $('defesa').replaceChildren(
    h('h2', {}, 'Quanto você aguenta (EHP)'),
    h('p', { class: 'grande' }, h('strong', {}, pegar(estado, 'TotalEHP')?.texto ?? 'não há'), marca(mudou('TotalEHP'))),
    h('p', { class: 'dica' }, 'Dano que os golpes do inimigo precisam somar, em média, para te matar.'),
    h('div', { class: 'reservas' }, RESERVAS.filter(([id]) => pegar(estado, id)).map(([id, nome]) =>
      h('div', {}, h('small', {}, nome), h('strong', {}, pegar(estado, id).texto), marca(mudou(id))))),
    h('table', { class: 'tipos' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Tipo de dano'), h('th', {}, 'Proteção'), h('th', {}, 'Maior golpe que aguenta'))),
      h('tbody', {}, DANOS.map(([nome, classe, idProtecao, idGolpe]) =>
        h('tr', {}, h('th', { class: classe }, nome), campo(idProtecao, protecao), campo(idGolpe))))));
}

function desenharContexto() {
  const { skill: k, inimigo: i } = estado;
  const cond = i.condicoes.map(c => {
    const nome = CONDICOES[c.var] ?? c.rotulo.replace(/[:?]\s*$/, '');
    return c.valor === true ? nome : `${nome}: ${c.valor}`;
  });
  if (i.missoes) cond.push(`${i.missoes} recompensas de missão`);
  $('contexto').replaceChildren(
    h('h2', {}, 'As contas consideram'),
    h('p', {}, h('strong', {}, k.nome), ` nível ${k.nivel}`, k.suportes.length > 0 && ' com ' + k.suportes.join(', '),
      k.info && '. ' + traduzInfo(k.info), k.info2 && '. ' + k.info2, '.'),
    h('p', {}, h('strong', {}, nomeDoInimigo()), ` nível ${i.nivel}. Resistências antes das suas curses e Exposure: fogo ${i.fogo ?? 0}%, gelo ${i.gelo ?? 0}%, raio ${i.raio ?? 0}%, caos ${i.caos ?? 0}%. Armour ${numero(i.armour ?? 0, 0)}, Evasion ${numero(i.evasion ?? 0, 0)}.`),
    h('p', {}, h('strong', {}, 'Condições ligadas: '), (cond.join(', ') || 'nenhuma') + '.'));
}

// Depois de cada mudança, uma frase com o ganho ou a perda.
function desenharMudanca() {
  $('mudanca').hidden = !antes;
  if (!antes) return;
  const efeito = (nome, agora, era) => {
    const d = agora && era && diferenca(agora, era);
    const pct = d && agora.n !== undefined && era.n > 0 && `${d.texto[0]}${numero(Math.abs(agora.n / era.n - 1) * 100, 1)}%`;
    return h('span', { class: 'efeito' }, nome + ' ', h('b', { class: d?.classe }, pct || d?.texto || 'igual'));
  };
  $('mudanca').replaceChildren(h('strong', {}, mudanca),
    efeito('Dano', danoDe(estado), danoDe(antes)),
    efeito('EHP', pegar(estado, 'TotalEHP'), pegar(antes, 'TotalEHP')),
    h('button', { id: 'verMudou', onclick: () => mostrarAba('Numeros') }, 'Ver tudo que mudou'));
}

const GRUPOS = [['dano', 'Skill'], ['minion', 'Minion'], ['full', 'Full DPS'], ['atributos', 'Atributos'], ['defesa', 'Defesas']];
const grupoDe = n => /^(Req)?(Str|Dex|Int)(String)?$/.test(n.id) ? 'atributos' : n.grupo;

function desenharNumeros() {
  const agora = new Map(estado.numeros.map(n => [n.id, n])), velho = new Map((antes?.numeros ?? []).map(n => [n.id, n]));
  const todos = [...agora.values(), ...[...velho.values()].filter(n => !agora.has(n.id))];
  $('numeros').replaceChildren(h('div', {}, ...GRUPOS.flatMap(([g, titulo]) => {
    const linhas = todos.filter(n => grupoDe(n) === g);
    return linhas.length ? h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, titulo), antes && h('th', {}, 'Antes'), h('th', {}, 'Agora'), antes && h('th', {}, 'Diferença'))),
      h('tbody', {}, linhas.map(n => {
        const a = agora.get(n.id), b = velho.get(n.id), dif = antes && diferenca(a, b);
        return h('tr', { 'data-id': n.id, class: dif ? 'mudou' : null },
          h('th', { title: n.rotulo }, (n.skill ?? ROTULOS[n.rotulo] ?? n.rotulo) + (n.id.endsWith('UnreservedPercent') ? ', em %' : '')),
          antes && h('td', {}, b?.texto ?? 'não há'), h('td', {}, a?.texto ?? 'não há'),
          antes && h('td', { class: dif?.classe }, dif?.texto ?? ''));
      }))) : [];
  })));
}

function desenharAvisos() {
  const avisos = estado.avisos.map(traduzAviso);
  if (estado.arvore !== estado.arvoreAtual) avisos.unshift(`Esta build usa a árvore de passivas ${numero(estado.arvore, 1)}. A mais nova do motor é a ${numero(estado.arvoreAtual, 1)}: no jogo de hoje, algumas passivas podem ser diferentes.`);
  if (perdidas.length) avisos.unshift(`O motor deixou de fora ${perdidas.length === 1 ? 'uma passiva que está' : perdidas.length + ' passivas que estão'} no arquivo, por falta de ligação com o resto da árvore: ${perdidas.join(', ')}. A cópia salva também fica sem isso.`);
  const origens = [...new Set(estado.fora.map(f => f.origem))];
  $('quantosAvisos').textContent = avisos.length + estado.fora.length || '';
  $('avisos').replaceChildren(
    h('h3', {}, 'Sobre esta build'),
    h('ul', { class: 'lista' }, avisos.length ? avisos.map(a => h('li', {}, a)) : h('li', {}, 'Nenhum aviso.')),
    h('h3', {}, 'O que o motor não calcula'),
    h('p', { class: 'dica' }, origens.length ? 'Estas linhas estão na build, mas não entram em nenhum número desta tela.' : 'Nenhuma linha da build ficou fora das contas.'),
    ...origens.map(o => h('div', { class: 'fora' }, h('strong', {}, o), h('ul', {}, estado.fora.filter(f => f.origem === o).map(f => h('li', {}, f.linha))))));
}

const linha = l => h('li', { class: l.fora ? 'naoconta' : null }, l.t, l.fora && h('small', {}, ' (o motor não calcula)'));
const partes = it => it.nome.split(/, (?=[^,]*$)/); // "Nome, Tipo base"

function caixa(e) {
  const [nome, base] = e.item ? partes(e.item) : ['Vazio'];
  return h('button', { 'data-slot': e.slot, 'aria-pressed': String(e.slot === espaco), title: e.item?.nome, onclick: () => { espaco = e.slot; modo = ''; desenharItens(); } },
    h('small', {}, nomeDoEspaco(e.rotulo)), h('span', { class: e.item ? 'r-' + e.item.raridade : 'nada' }, nome), base && h('small', {}, base));
}
const FILEIRAS = [['Frascos e charms', e => /^(Flask|Charm)/.test(e.slot)], ['Joias', e => e.joia], ['Outros', () => true]];

function desenharItens() {
  const corpo = estado.itens.filter(e => CORPO.includes(e.slot));
  let resto = estado.itens.filter(e => !CORPO.includes(e.slot));
  $('espacos').replaceChildren(h('div', { class: 'corpo' }, corpo.map(caixa)), ...FILEIRAS.flatMap(([titulo, serve]) => {
    const meus = resto.filter(serve);
    resto = resto.filter(e => !serve(e));
    return meus.length ? [h('h3', {}, titulo), h('div', { class: 'fileira' }, meus.map(caixa))] : [];
  }));

  const e = estado.itens.find(x => x.slot === espaco) ?? estado.itens[0], it = e.item, nome = nomeDoEspaco(e.rotulo);
  const opcoes = e.opcoes.filter(o => o.id !== it?.id);
  const botao = (m, texto) => h('button', { id: 'modo-' + m, 'aria-expanded': String(modo === m), onclick: () => { modo = modo === m ? '' : m; desenharItens(); $('textoItem')?.focus(); } }, texto);
  $('item').replaceChildren(
    h('small', {}, nome),
    h('h3', { class: it && 'r-' + it.raridade }, it ? partes(it)[0] : 'Nenhum item aqui'),
    h('p', { class: 'dica' }, it && partes(it)[1]),
    h('ul', { class: 'linhas' }, it && it.linhas.map(linha)),
    h('div', { class: 'modos' }, (it || opcoes.length > 0) && botao('trocar', 'Trocar ou tirar'), it && botao('editar', 'Editar'), botao('colar', 'Colar outro item')),
    modo === 'trocar' ? painelTrocar(e, nome, opcoes) : modo ? painelTexto(e, nome) : '');
}
function painelTrocar(e, nome, opcoes) {
  const trocar = (id, frase) => () => mudar(frase, 'item_trocar', { slot: e.slot, id });
  return h('div', { class: 'acao' },
    h('p', { class: 'dica' }, opcoes.length ? 'Itens desta build que servem aqui. Clique para usar e comparar.' : 'Esta build não tem outro item que sirva aqui.'),
    opcoes.map(o => h('button', { onclick: trocar(o.id, `${nome}: trocado por ${o.nome}`) }, o.nome)),
    e.item && h('button', { onclick: trocar(0, `${nome}: sem item`) }, 'Tirar e deixar vazio'));
}
function painelTexto(e, nome) {
  const novo = modo === 'colar', it = e.item;
  const texto = h('textarea', { id: 'textoItem', spellcheck: 'false', 'aria-label': 'Texto do item' });
  texto.value = novo ? '' : it.texto;
  const aplicar = () => {
    const t = texto.value.trim();
    if (!t) return recado('Cole o texto do item primeiro.', true);
    if (!novo && t === it.texto.trim()) return recado('O texto do item está igual. Mude alguma linha primeiro.', true);
    mudar(r => `${nome}: ${r.itens.find(x => x.slot === e.slot).item.nome} ${novo ? 'colado' : 'editado'}`, 'item_texto', { slot: e.slot, texto: t, novo });
  };
  return h('div', { class: 'acao' },
    h('p', { class: 'dica' }, novo ? 'Cole o texto copiado do jogo em inglês ou exportado do Path of Building.' : 'Mude os números ou as linhas, em inglês. Se apagar ou criar um modificador implícito, acerte também o número em Implicits.'),
    texto,
    h('button', { id: 'aplicar', class: 'forte', onclick: aplicar }, 'Usar e comparar'));
}

async function buscar() {
  const texto = $('busca').value.trim();
  try { achados = texto.length < 2 ? null : await motor('passiva_buscar', { texto }); } catch { return; }
  desenharAchados();
}
function desenharAchados() {
  $('achadas').textContent = !achados ? 'Escolha um atalho acima ou digite pelo menos 2 letras.'
    : !achados.total ? 'Nenhuma passiva encontrada. Tente outra palavra em inglês.'
    : achados.total > achados.lista.length ? `${achados.total} passivas encontradas. Estas são as ${achados.lista.length} primeiras: escreva mais para reduzir.`
    : `${achados.total} ${achados.total === 1 ? 'passiva encontrada' : 'passivas encontradas'}.`;
  $('lista').replaceChildren(...(achados?.lista ?? []).map(n => h('li', { 'data-id': n.id },
    h('div', {}, h('strong', {}, n.nome), h('small', {}, ` ${TIPOS[n.tipo] ?? n.tipo}${n.ascendencia ? ', ' + n.ascendencia : ''}`),
      h('ul', { class: 'linhas' }, n.linhas.map(linha)),
      n.caminho.length > 0 && h('p', { class: 'dica' }, 'Passa por: ' + n.caminho.join(', ')),
      n.convertidas > 0 && h('p', { class: 'dica' }, `Também passa ${n.convertidas} ${n.convertidas === 1 ? 'passiva' : 'passivas'} de conjunto de armas para os pontos normais.`),
      n.pedeAtributo && h('p', { class: 'dica' }, 'Há pontos de atributo no caminho. Escolha acima no que eles viram.')),
    n.alocada ? h('span', { class: 'dica' }, 'Já alocada')
      : h('button', { class: 'forte', onclick: () => mudar(r => `Passiva ${n.nome} alocada por ${pontos(r.alocadas)}`, 'passiva_alocar', { id: n.id, atributo: Number($('atributo').value) }) },
        `Alocar (${pontos(n.custo)})`))));
}
const pontos = n => `${n} ${n === 1 ? 'ponto' : 'pontos'}`;

// ---- botões ----
let pausa;
$('abrir').onclick = $('abrir2').onclick = () => janela.postMessage({ tipo: 'abrir' });
$('salvar').onclick = () => janela.postMessage({ tipo: 'salvar', nome: estado.nome, xml: estado.xml });
$('desfazer').onclick = desfazer;
$('recadoFechar').onclick = () => recado('');
$('busca').oninput = () => { clearTimeout(pausa); pausa = setTimeout(buscar, 300); };
$('atalhos').append(...ATALHOS.map(([nome, texto]) => h('button', { title: texto, onclick: () => { $('busca').value = texto; buscar(); } }, nome)));
const ABAS = ['Itens', 'Passivas', 'Arvore', 'Numeros', 'Avisos'];
function mostrarAba(aba) {
  for (const a of ABAS) {
    $('aba' + a).setAttribute('aria-selected', String(a === aba));
    $(a.toLowerCase()).hidden = a !== aba;
  }
  if (aba === 'Passivas') { buscar(); $('busca').focus(); }
  if (aba === 'Arvore') { Arvore.aparecer(); pedirArvore(); }
}
for (const a of ABAS) $('aba' + a).onclick = () => mostrarAba(a);
janela.postMessage({ tipo: 'telaPronta' });
