'use strict';
// Import by code: the person pastes the text Path of Building makes with "Export" (a build compressed and written as letters).
// It is unpacked here, on this computer, and opened like a file. Nothing goes over the network.
const ImportCode = (() => {
  const dialog = Dom.byId('codeImport');
  const box = Dom.byId('codeText');
  const problem = Dom.byId('codeProblem');

  // PoB's code is zlib-compressed XML written in base64 with "-" and "_" in place of "+" and "/".
  async function decode(text) {
    const clean = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!clean) throw new Error('Cole o código da build.');
    let bytes;
    try { bytes = Uint8Array.from(atob(clean), c => c.charCodeAt(0)); } catch { throw new Error('Isso não parece um código do Path of Building.'); }
    try {
      const unpacked = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
      const xml = await new Response(unpacked).text();
      if (!xml.includes('<PathOfBuilding2')) throw new Error('wrong');
      return xml;
    } catch {
      throw new Error('Esse código não é de uma build de Path of Exile 2 do Path of Building.');
    }
  }

  async function run() {
    problem.textContent = '';
    try {
      const ok = await Build.openFile({ xml: await decode(box.value), name: 'Build importada' });
      if (ok) { dialog.close(); box.value = ''; }
    } catch (e) { problem.textContent = e.message; }
  }

  function open() { problem.textContent = ''; dialog.showModal(); box.focus(); }

  function init() {
    for (const id of ['importCode', 'importCode2']) Dom.byId(id).onclick = open;
    Dom.byId('codeGo').onclick = run;
    Dom.byId('codeCancel').onclick = () => dialog.close();
  }

  return { init, decode };
})();
