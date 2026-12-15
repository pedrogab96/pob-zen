'use strict';
// "Motor" window: shows the engine version and tries an official new one (download, the 4 engine tests, before and after).
// The app only switches when every test passed, and the switch happens the next time the app opens.
const EngineUpdate = (() => {
  const { h, byId } = Dom;
  const dialog = byId('engineUpdate'), log = byId('engineLog'), result = byId('engineResult'), problem = byId('engineProblem');
  const input = byId('engineVersionInput'), test = byId('engineTest'), use = byId('engineUse');
  const TESTS = { 'run-tests': 'Contas, itens, árvore e salvar', 'gems-tests': 'Gemas', 'weapon-sets-tests': 'Conjuntos de armas', 'character-import-tests': 'Importar personagem' };
  let info = {}, latest = null, report = null, busy = false;

  const number = n => n === undefined || n === null ? '—' : n.toLocaleString('pt-BR');

  function describe() {
    byId('engineVersion').textContent = info.version ?? '';
    byId('engineNow').textContent = [
      `Em uso: ${info.version}.`,
      latest && `Mais nova publicada: ${latest}.`,
      info.waiting && `A ${info.waiting} já passou nos testes e entra quando você fechar e abrir o app.`,
      info.available === false && 'Testar outra versão só funciona na pasta de desenvolvimento do app, onde ficam os testes do motor.',
    ].filter(Boolean).join(' ');
    if (!input.value && latest && latest !== info.version) input.value = latest;
    test.disabled = busy || !info.available;
    const ready = report?.allPassed && report.next !== info.waiting && report.next !== info.version;
    use.hidden = !ready;
    use.disabled = busy;
    if (ready) use.textContent = `Trocar para ${report.next}`;
  }

  function show(r) {
    report = r;
    if (!r) { result.replaceChildren(); return; }
    const passed = r.tests.filter(t => t.passed).length;
    result.replaceChildren(
      h('h3', {}, `${r.current} → ${r.next}: ${passed} de ${r.tests.length} testes passaram`),
      h('ul', { class: 'engine-tests' }, r.tests.map(t => h('li', { class: t.passed ? 'better' : 'worse' }, `${t.passed ? '✓' : '✗'} ${TESTS[t.name] ?? t.name}`))),
      ...(r.allPassed ? [] : [h('p', { class: 'worse' }, 'O app continua no motor atual: só dá para trocar quando todos os testes passam.')]),
      ...r.builds.flatMap(b => b.error ? [h('h4', {}, b.name), h('p', { class: 'worse' }, `Não abriu: ${b.error}`)] : [
        h('h4', {}, b.name),
        h('p', {}, `Dano (${b.skill ?? 'habilidade principal'}): ${number(b.damage.before)} → ${number(b.damage.after)}`),
        b.warnings.length ? h('ul', { class: 'engine-warnings' }, b.warnings.map(w => h('li', {}, w))) : null,
        b.changed.length ? h('table', { class: 'engine-diff' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Número'), h('th', {}, r.current), h('th', {}, r.next))),
          h('tbody', {}, b.changed.map(c => h('tr', {}, h('td', {}, c.label), h('td', {}, number(c.before)), h('td', {}, number(c.after))))))
          : h('p', { class: 'hint' }, 'Nenhum outro número mudou.'),
      ]).filter(Boolean));
  }

  function run(useIt) {
    busy = true;
    problem.textContent = '';
    log.textContent = '';
    log.hidden = false;
    if (!useIt) show(null);
    describe();
    Host.send('engineTest', { version: (useIt ? report.next : input.value).trim(), use: useIt });
  }

  function init() {
    Host.on('engineInfo', m => { info = m; busy = m.running; describe(); });
    Host.on('engineLatest', m => { latest = m.version; describe(); });
    Host.on('engineUpdateLine', m => { log.textContent += m.text + '\n'; log.scrollTop = log.scrollHeight; });
    Host.on('engineUpdateDone', m => {
      busy = false;
      info.waiting = m.waiting;
      if (m.report) show(m.report);
      problem.textContent = m.problem ?? '';
      if (m.ok && info.waiting === report?.next) Dom.notice(`O motor ${info.waiting} passou nos testes. Feche e abra o app para usar.`);
      describe();
    });
    byId('engineOpen').onclick = () => { dialog.showModal(); Host.send('engineInfo'); Host.send('engineLatest'); };
    byId('engineClose').onclick = () => dialog.close();
    test.onclick = () => run(false);
    use.onclick = () => run(true);
    Host.send('engineInfo');
  }

  return { init };
})();
