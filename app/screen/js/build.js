'use strict';
// Ações sobre a build: abrir, mudar, desfazer, salvar e buscar passivas. Tudo passa pelo motor.
// Se o motor cair, liga outro e reabre a última build boa.
const Build = (() => {
  let render = () => {}, refresh = () => {};
  let searchTimer;

  function init(callbacks) {
    render = callbacks.render;
    refresh = callbacks.refresh;
  }

  // Toda mudança de build passa por aqui. Erro do motor vira aviso e a tela fica como estava.
  async function ask(pedido, dados, aoChegar) {
    if (Engine.busy()) return;
    Dom.notice('');
    try {
      const r = await Engine.request(pedido, dados);
      aoChegar(r);
      State.current = r;
      State.mode = '';
      announcePending();
      render();
      refresh();
      if (!Dom.byId('passivas').hidden) searchPassives();
    } catch (e) {
      if (e.message) Dom.notice(e.message, true);
    }
  }

  async function crashed(motivo) {
    Engine.failAll();
    if (State.restarting) return;
    State.restarting = true;
    Host.send('reiniciarMotor');
    try {
      await TreeArt.sendSizes(); // o motor novo não tem as medidas das imagens da árvore
      if (State.current) await Engine.request('abrir', { xml: State.current.xml, nome: State.current.nome });
      Dom.notice(motivo + (State.current ? ' Liguei de novo e reabri sua build como estava. Se você tinha acabado de pedir algo, peça de novo.' : ' Liguei de novo. Tente abrir a build outra vez.'), true);
    } catch {
      Dom.notice(motivo + ' Não consegui ligar de novo.', true, ['Tentar de novo', () => crashed(motivo)]);
    }
    State.restarting = false;
    refresh();
  }

  function openFile(m) {
    return ask('abrir', { xml: m.xml, nome: m.nome }, r => {
      State.previous = null;
      State.history = [];
      State.savedXml = r.xml;
      State.found = null;
      State.lostPassives = r.passivasPerdidas;
      if (!r.itens.some(e => e.slot === State.slot)) State.slot = r.itens[0].slot;
      Passives.setDefaultAttribute(r.atributos);
      Dom.byId('busca').value = '';
    });
  }

  const change = (frase, pedido, dados) => ask(pedido, dados, r => {
    State.history.push(State.current.xml);
    State.previous = State.current;
    State.lastChange = typeof frase === 'function' ? frase(r) : frase;
  });

  function undo() {
    return ask('abrir', { xml: State.history.at(-1), nome: State.current.nome }, () => {
      State.history.pop();
      State.previous = null;
    });
  }

  function announcePending() {
    Host.send('pendente', { valor: State.current.xml !== State.savedXml });
  }

  function save() {
    Host.send('salvar', { nome: State.current.nome, xml: State.current.xml });
  }

  function savedOk(m) {
    State.savedXml = m.xml;
    announcePending();
    refresh();
    Dom.notice('Cópia salva em ' + m.caminho);
  }

  async function searchPassives() {
    const texto = Dom.byId('busca').value.trim();
    try {
      State.found = texto.length < 2 ? null : await Engine.request('passiva_buscar', { texto });
    } catch {
      return;
    }
    Passives.renderFound();
  }

  // Espera a pessoa parar de digitar antes de buscar.
  function searchSoon() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(searchPassives, 300);
  }

  return {
    init, crashed, openFile, change, undo, save, savedOk, searchPassives, searchSoon,
    openDialog: () => Host.send('abrir'),
  };
})();
