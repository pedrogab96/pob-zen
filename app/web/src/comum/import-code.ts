// The code Path of Building gives in Export: base64url of the deflated build file.
export async function decodeBuild(code: string): Promise<string> {
  const clean = code.replace(/\s+/g, '').replaceAll('-', '+').replaceAll('_', '/');
  if (!clean) throw new Error('Cole o código da build.');
  let xml: string;
  try {
    const bytes = Uint8Array.from(atob(clean), c => c.charCodeAt(0));
    xml = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
  } catch { throw new Error('Isso não parece um código do Path of Building.'); }
  if (!xml.includes('<PathOfBuilding2')) throw new Error('Esse código não é de uma build de Path of Exile 2 do Path of Building.');
  return xml;
}
