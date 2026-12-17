'use strict';
// Header and top buttons: build name, calculating state and save state.
const Shell = (() => {
  const byId = Dom.byId;

  function renderHeader() {
    const e = State.current;
    byId('empty').hidden = true;
    byId('workshop').hidden = false;
    byId('name').textContent = e.name;
    byId('character').textContent = `${e.ascendancy !== 'None' ? e.ascendancy : e.class}, nível ${e.level}`;
  }

  // Called on every engine state change: locks the buttons while the engine calculates.
  function refresh() {
    const calculating = Engine.busy();
    document.body.classList.toggle('busy', calculating);
    byId('status').textContent = calculating ? 'Calculando...' : State.current && State.current.xml !== State.savedXml ? 'Mudanças não salvas' : '';
    byId('open').disabled = byId('open2').disabled = byId('importCode').disabled = byId('importCode2').disabled = byId('importPoe').disabled = byId('importPoe2').disabled = calculating;
    byId('importPoe').textContent = State.current && State.current.importHash ? 'Trocar personagem' : 'Importar do PoE';
    byId('updatePoe').hidden = !(State.current && State.current.importHash);
    byId('updatePoe').disabled = calculating;
    byId('compareOpen').disabled = calculating || !State.current;
    byId('undo').disabled = calculating || !State.history.length;
    byId('save').disabled = byId('saveAs').disabled = calculating || !State.current;
  }

  return { renderHeader, refresh };
})();
