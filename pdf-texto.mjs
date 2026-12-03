// Texto do PDF na ordem do conteúdo, no formato que o transcritor espera (equivalente a `pdftotext -raw`):
// uma linha por mudança de altura e \f entre páginas. `pdfjs` é o módulo do pdf.js já carregado.
export async function textoDoPdf(pdfjs, bytes) {
  const tarefa = pdfjs.getDocument({ data: bytes, isEvalSupported: false, verbosity: 0 });
  const doc = await tarefa.promise;
  let tudo = '';
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent({ disableNormalization: true });
    let linha = '', y = null, fim = null, pag = '';
    for (const it of items) {
      if (!it.str || !it.str.trim()) continue;
      const iy = it.transform[5], ix = it.transform[4], alt = it.height || Math.abs(it.transform[3]) || 8;
      if (y !== null && Math.abs(iy - y) > alt * 0.5) { pag += linha.trim() + '\n'; linha = ''; fim = null; }
      else if (fim !== null && (ix - fim > alt * 0.15 || ix < fim - alt) && !/\s$/.test(linha) && !/^\s/.test(it.str)) linha += ' ';
      linha += it.str; y = iy; fim = ix + it.width;
    }
    if (linha) pag += linha.trim() + '\n';
    tudo += pag.replace(/[ \t]+/g, ' ') + '\f';
  }
  await tarefa.destroy();
  return tudo;
}
