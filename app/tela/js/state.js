'use strict';
// O que a tela lembra da build aberta. Só o Build muda estes valores; as views só leem.
const State = {
  current: null,        // resposta do motor para a build atual
  previous: null,       // a build antes da última mudança (para "Ver tudo que mudou")
  history: [],          // XMLs anteriores (Desfazer)
  savedXml: '',         // texto da build como está no arquivo
  lostPassives: [],     // passivas do arquivo que o motor não aceitou
  found: null,          // resultado da última busca de passivas
  slot: 'Weapon 1',     // espaço de item selecionado
  mode: '',             // o que está aberto no item: '', 'trocar', 'editar' ou 'colar'
  lastChange: '',       // frase da última mudança
  restarting: false,    // motor está sendo ligado de novo
  treeXml: '',          // build cuja árvore já foi pedida ao motor
  numberOf: (build, id) => build?.numeros.find(n => n.id === id),
  changed: id => State.previous && Dom.diferenca(State.numberOf(State.current, id), State.numberOf(State.previous, id)),
  damageOf: e => ({ ...e.skill, casas: 1 }),
};
