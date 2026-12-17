'use strict';
// Screen helpers: find elements, build HTML, format numbers and show notices.
const Dom = (() => {
  const byId = id => document.getElementById(id);

  // Creates an element. An attribute starting with "on" becomes an event; true becomes an empty attribute; false and null are left out.
  function h(tag, attributes, ...children) {
    const e = document.createElement(tag);
    for (const [key, value] of Object.entries(attributes ?? {})) {
      if (key.startsWith('on')) e.addEventListener(key.slice(2), value);
      else if (value === true) e.setAttribute(key, '');
      else if (value !== false && value != null) e.setAttribute(key, value);
    }
    e.append(...children.flat().filter(child => child != null && child !== false));
    return e;
  }

  const formatNumber = (n, decimals) => n.toLocaleString('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  // How much a value changed between two readings. Without a visible change, returns null.
  function difference(now, before) {
    if (now?.n === undefined || before?.n === undefined) return now?.text === before?.text ? null : { text: 'mudou', className: '' };
    const d = now.n - before.n;
    if (Math.abs(d) < 0.5 * 10 ** -now.decimals) return null;
    return {
      text: (d > 0 ? '+' : '−') + formatNumber(Math.abs(d), now.decimals) + (now.suffix ?? ''),
      className: d > 0 !== !!now.lowerIsBetter ? 'better' : 'worse',
    };
  }
  const mark = d => d ? h('em', { class: d.className }, d.text) : '';

  // One line of an item or passive effect. A line the engine does not calculate is shown faded.
  const statLine = line => h('li', { class: line.outside ? 'not-counted' : null }, line.rune && h('small', { class: 'rune-tag' }, 'Runa '), line.text, line.outside && h('small', {}, ' (o motor não calcula)'));

  // Notice bar at the top. Empty text hides the bar.
  function notice(text, isError = false, action) {
    const box = byId('notice');
    box.hidden = !text;
    box.classList.toggle('error', isError);
    box.firstElementChild.textContent = text;
    byId('noticeAction').hidden = !action;
    if (action) { byId('noticeAction').textContent = action[0]; byId('noticeAction').onclick = action[1]; }
  }

  return { byId, h, formatNumber, difference, mark, statLine, notice };
})();
