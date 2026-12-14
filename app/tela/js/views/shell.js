'use strict';
// Cabeçalho e botões de cima: nome da build, estado de cálculo e de salvamento.
const Shell = (() => {
  const byId = Dom.byId;

  function renderHeader() {
    const e = State.current;
    byId('vazio').hidden = true;
    byId('oficina').hidden = false;
    byId('nome').textContent = e.nome;
    byId('personagem').textContent = `${e.ascendencia !== 'None' ? e.ascendencia : e.classe}, nível ${e.nivel}`;
  }

  // Chamado a cada mudança de estado do motor: trava os botões enquanto calcula.
  function refresh() {
    const calculando = Engine.busy();
    document.body.classList.toggle('ocupado', calculando);
    byId('situacao').textContent = calculando ? 'Calculando...' : State.current && State.current.xml !== State.savedXml ? 'Mudanças não salvas' : '';
    byId('abrir').disabled = byId('abrir2').disabled = calculando;
    byId('desfazer').disabled = calculando || !State.history.length;
    byId('salvar').disabled = calculando || !State.current;
  }

  return { renderHeader, refresh };
})();
