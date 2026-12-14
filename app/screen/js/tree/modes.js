'use strict';
// Tree part 5b: the weapon set selector. It is also the point counter: normal points, each weapon set and the ascendancy, used / available,
// from the engine (the same numbers as PoB's tree header). The chosen mode goes with every tree command, as PoB's Alt + wheel mode does.
const TreeModes = (() => {
  const T = TREE_TEXTS;
  const bar = Dom.byId('treeModes');
  const stage = Dom.byId('treeStage');
  const { state, STYLE } = TreeModel;
  const colorOf = mode => STYLE.color.weaponSet[mode];
  let onChange = () => {};

  function chip(label, [used, max], mode, selectable) {
    const over = used > max;
    const inner = [
      mode > 0 && Dom.h('i', { class: 'dot set' + mode }),
      Dom.h('span', {}, label),
      Dom.h('strong', { class: over ? 'worse' : '' }, `${used} / ${max}`),
    ];
    if (!selectable) return Dom.h('span', { class: 'chip' }, inner);
    return Dom.h('button', { class: 'chip', 'aria-pressed': String(state.mode === mode), title: mode ? T.modeSet(mode) : T.modeNormalHint, onclick: () => select(mode) }, inner);
  }

  function select(mode) {
    if (state.mode === mode) return;
    state.mode = mode;
    render();
    onChange();
  }

  // Called after every engine reply: the counts change with the build, and a build with fewer weapon sets drops back to the normal points.
  function render() {
    const build = State.current;
    if (!build) return;
    const sets = build.weaponSets;
    if (state.mode > sets) state.mode = 0;
    const [normal, ...rest] = build.points;
    const ascendancy = rest.pop();
    bar.replaceChildren(
      chip(T.modeNormal, normal, 0, true),
      ...rest.map((p, i) => chip(T.modeSetShort(i + 1), p, i + 1, i < sets)),
      chip(T.modeAscendancy, ascendancy, 0, false),
      Dom.h('p', { class: 'hint' }, state.mode ? T.modeActive(state.mode) : T.modeHelp));
    stage.style.borderColor = state.mode ? colorOf(state.mode) : '';
  }

  Dom.byId('treeModes').setAttribute('aria-label', T.modeGroup);
  return { render, set onChange(fn) { onChange = fn; } };
})();
