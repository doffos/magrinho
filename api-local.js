// Versão web: substitui o servidor. Atende as chamadas /api/* dentro do navegador, com a base em IndexedDB.
// Nada de saúde sai do aparelho. O arquivo original (PDF/foto) só fica guardado até a coleta ser validada.
'use strict';
(function () {
  const fetchReal = window.fetch.bind(window);
  const PADRAO = 'eu';

  // ---------- IndexedDB (chave -> valor) ----------
  let bd;
  const abrir = () => bd || (bd = new Promise((ok, no) => {
    const r = indexedDB.open('bora-ficar-magrinho', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  }));
  async function op(modo, fn) {
    const db = await abrir();
    return new Promise((ok, no) => {
      const t = db.transaction('kv', modo), q = fn(t.objectStore('kv'));
      t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error || new Error('Falha ao gravar no navegador (sem espaço?)'));
    });
  }
  const ler = async (k, padrao) => { const v = await op('readonly', s => s.get(k)); return v === undefined ? padrao : v; };
  const gravar = (k, v) => op('readwrite', s => s.put(v, k));
  const apagar = (k) => op('readwrite', s => s.delete(k));
  const chaves = () => op('readonly', s => s.getAllKeys());

  // ---------- apoio ----------
  const idPessoa = (s) => String(s || PADRAO).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || PADRAO;
  const pessoas = () => ler('pessoas', [{ id: PADRAO, nome: 'Eu' }]);
  const nomePessoa = async (p) => ((await pessoas()).find(x => x.id === p) || { nome: p }).nome;
  const nomeSeguro = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\- ]+/g, '_').trim().slice(0, 80) || 'arquivo';
  const ordenar = (cs) => cs.sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id));
  const SEMAFORO_NOVO = { cor: 'vermelho', motivo: 'Ainda não avaliado. Preencha o perfil e use Reavaliar.', atualizado: null };
  const hex = async (buf) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');

  function inferirFlag(valor, ref) {
    const numero = Regras.numero, n = numero(valor); if (n == null || !ref) return '';
    const r = String(ref).replace(/\s/g, '');
    let m = r.match(/(\d[\d.,]*)a(\d[\d.,]*)/);
    if (m) { const a = numero(m[1]), b = numero(m[2]); return n < a ? 'baixo' : n > b ? 'alto' : 'normal'; }
    m = r.match(/^(?:<|ate|até|inferiora|menorque)(\d[\d.,]*)/i); if (m) return n >= numero(m[1]) ? 'alto' : 'normal';
    m = r.match(/^(?:>|acimade|superiora|maiorque)(\d[\d.,]*)/i); if (m) return n <= numero(m[1]) ? 'baixo' : 'normal';
    return '';
  }

  // ---------- arquivos originais (temporários) ----------
  const urls = new Map();
  const chaveArq = (p, nome) => `${p}/arq/${nome}`;
  window.urlArq = (nome) => urls.get(nome) || '';
  async function prepararUrls(p, coletas) {
    for (const u of urls.values()) URL.revokeObjectURL(u);
    urls.clear();
    for (const c of coletas) { if (!c.origem) continue; const a = await ler(chaveArq(p, c.origem), null); if (a) urls.set(c.origem, URL.createObjectURL(a.blob)); }
  }
  // apaga o original e o texto quando nenhuma coleta pendente ainda precisa dele
  async function descartarOriginais(p, coletas) {
    const emUso = new Set(coletas.filter(c => c.status !== 'validado').map(c => c.origem).filter(Boolean));
    for (const c of coletas) {
      if (c.status !== 'validado' || !c.origem) continue;
      if (!emUso.has(c.origem)) await apagar(chaveArq(p, c.origem));
      c.arquivo = c.origem; c.origem = null;
    }
    for (const k of await chaves()) if (k.startsWith(`${p}/arq/`) && !coletas.some(c => c.origem === k.slice(p.length + 5))) await apagar(k);
  }

  // ---------- transcrição ----------
  let pdfPronto;
  async function textoPdf(buf) {
    if (!pdfPronto) pdfPronto = (async () => {
      const pdfjs = await import(new URL('vendor/pdf.min.mjs', document.baseURI).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', document.baseURI).href;
      const { textoDoPdf } = await import(new URL('pdf-texto.mjs', document.baseURI).href);
      return (b) => textoDoPdf(pdfjs, new Uint8Array(b.slice(0)));
    })();
    return (await pdfPronto)(buf);
  }
  async function transcreverBuf(p, buf) {
    let texto;
    try { texto = await textoPdf(buf); } catch (e) { return { texto: '', t: { erro: 'Não consegui ler o PDF (protegido ou corrompido).', marcadores: [], naoLidos: [], conferir: [] } }; }
    const perfil = await ler(`${p}/perfil`, {});
    return { texto, t: Transcrever.transcrever(texto, { sexo: Regras.sexoDe(perfil), idade: parseInt(perfil.idade, 10) || 0 }) };
  }
  async function preencherColeta(p, col, t, avisos) {
    const falha = (motivo) => ({ status: 'falha', total: 0, motivo, avisos });
    if (!t) return falha('Foto/imagem não é lida automaticamente (sem OCR). Envie o PDF do laboratório.');
    if (t.erro) return falha(t.erro);
    if (!t.temTexto) return falha('O PDF é uma imagem escaneada, sem texto. Baixe o PDF original no site do laboratório.');
    if (!t.marcadores.length) return falha('Não reconheci nenhum resultado: o layout deste laudo é diferente, ou é um laudo descritivo (imagem, ECG, MAPA).');
    col.marcadores = t.marcadores.map(k => ({ grupo: k.grupo, nome: k.nome, valor: k.valor, unidade: k.unidade, ref: k.ref, flag: k.flag || '', conferido: false }));
    const nome = await nomePessoa(p), limpo = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (t.paciente && !limpo(t.paciente).includes(limpo(nome).split(' ')[0])) avisos.unshift(`ATENÇÃO: o laudo é de "${t.paciente}" e a pessoa selecionada é "${nome}". Confira antes de validar.`);
    if (t.naoLidos.length) avisos.push('Não lidos: ' + t.naoLidos.join('; '));
    if (t.conferir.length) avisos.push('Conferir com atenção: ' + t.conferir.join('; '));
    return { status: avisos.length ? 'parcial' : 'ok', total: col.marcadores.length, fora: col.marcadores.filter(k => Regras.isFora(k.flag)).map(k => `${k.nome}: ${k.valor} ${k.unidade}`.trim()), avisos };
  }

  const relatorios = (p) => ler(`${p}/relatorios`, []);
  const listaMd = (rs, pasta) => rs.filter(r => r.pasta === pasta).map(r => ({ nome: r.nome, pasta })).sort((a, b) => b.nome.localeCompare(a.nome));
  function resumoDiff(ant, novo) {
    if (!ant) return null;
    const ch = (a) => a.nivel + '|' + a.titulo, A = new Set(ant.achados.map(ch)), B = new Set(novo.achados.map(ch));
    return { data_anterior: ant.data, novos: novo.achados.filter(a => !A.has(ch(a)) && a.nivel !== 'info').map(a => a.titulo), resolvidos: ant.achados.filter(a => !B.has(ch(a)) && a.nivel !== 'info').map(a => a.titulo), semaforo_antes: ant.semaforo.cor, semaforo_agora: novo.semaforo.cor };
  }

  // ---------- rotas ----------
  const rotas = {
    'GET /api/pessoas': () => pessoas(),
    'POST /api/pessoas': async ({ json }) => {
      const n = String(json().nome || '').trim(); if (!n) throw new Error('Informe o nome');
      const lista = await pessoas(), id = idPessoa(n); if (lista.some(x => x.id === id)) throw new Error('Já existe uma pessoa com esse nome');
      lista.push({ id, nome: n }); await gravar('pessoas', lista); return { ok: true, id };
    },
    'GET /api/estado': async ({ p }) => {
      const rs = await relatorios(p);
      return { pessoa: { id: p, nome: await nomePessoa(p) }, porta: 0, pdftotext: true, semaforo: await ler(`${p}/semaforo`, SEMAFORO_NOVO), perfil: await ler(`${p}/perfil`, {}),
        relatorios: listaMd(rs, 'relatorios'), treino: listaMd(rs, 'treino'), alimentacao: listaMd(rs, 'alimentacao'), avaliacao: (await ler(`${p}/avaliacoes`, [])).slice(-1)[0] || null };
    },
    'GET /api/exames': async ({ p }) => { const db = await ler(`${p}/exames`, { coletas: [] }); await prepararUrls(p, db.coletas); return { coletas: db.coletas, arquivos: [] }; },
    'PUT /api/exames/coleta': async ({ p, json }) => {
      const x = json();
      if (!x.id || !/^\d{4}-\d{2}-\d{2}$/.test(x.data || '')) throw new Error('Coleta precisa de id e data AAAA-MM-DD');
      x.marcadores = (x.marcadores || []).map(k => ({ grupo: k.grupo || '', nome: String(k.nome || '').trim(), valor: String(k.valor ?? '').trim(), unidade: k.unidade || '', ref: k.ref || '', flag: k.flag || inferirFlag(k.valor, k.ref), conferido: !!k.conferido })).filter(k => k.nome);
      const db = await ler(`${p}/exames`, { coletas: [] }), i = db.coletas.findIndex(y => y.id === x.id);
      if (i >= 0) db.coletas[i] = x; else db.coletas.push(x);
      ordenar(db.coletas);
      const copia = JSON.parse(JSON.stringify(db)); // grava a base antes de descartar qualquer original
      await gravar(`${p}/exames`, copia);
      if (x.status === 'validado') { await descartarOriginais(p, db.coletas); await gravar(`${p}/exames`, db); }
      return { ok: true };
    },
    'DELETE /api/exames/coleta': async ({ p, url }) => {
      const db = await ler(`${p}/exames`, { coletas: [] }); db.coletas = db.coletas.filter(x => x.id !== url.searchParams.get('id'));
      await gravar(`${p}/exames`, db); await descartarOriginais(p, db.coletas); await gravar(`${p}/exames`, db); return { ok: true };
    },
    'POST /api/importar': async ({ p, url, corpo }) => {
      let nome = nomeSeguro(url.searchParams.get('nome') || 'exame.pdf'); const informada = url.searchParams.get('data') || '';
      if (!/\.(pdf|png|jpe?g)$/i.test(nome)) throw new Error('Envie PDF, PNG ou JPG');
      if (informada && !/^\d{4}-\d{2}-\d{2}$/.test(informada)) throw new Error('Data inválida (AAAA-MM-DD)');
      const buf = corpo, h = await hex(buf), ehPdf = /\.pdf$/i.test(nome);
      const db = await ler(`${p}/exames`, { coletas: [] }), avisos = [];
      let col = db.coletas.find(x => x.hash === h);
      if (col && col.marcadores.length) return { ok: true, status: 'duplicado', id: col.id, arquivo: col.origem || col.arquivo || nome, total: col.marcadores.length, data: col.data, avisos };
      const { texto, t } = ehPdf ? await transcreverBuf(p, buf) : { texto: '', t: null };
      const data = (t && t.data) || (col && col.data) || informada;
      if (!data) throw new Error('Não achei a data da coleta no arquivo: preencha o campo Data da coleta e importe de novo');
      if (!col) {
        let final = `${data}_${nome.replace(/^\d{4}-\d{2}-\d{2}_/, '')}`;
        for (let n = 2; db.coletas.some(c => c.id === final.replace(/\.\w+$/, '') || c.origem === final); n++) final = final.replace(/(-\d+)?(\.\w+)$/, `-${n}$2`);
        col = { id: final.replace(/\.\w+$/, ''), data, tipo: final.replace(/\.\w+$/, '').slice(11), origem: final, arquivo_md: null, hash: h, status: 'pendente', marcadores: [] };
        db.coletas.push(col);
      }
      col.data = data; col.origem = col.origem || nome;
      if (informada && t && t.data && informada !== t.data) avisos.push(`A data informada era diferente: usei a data da coleta que está no laudo (${t.data.split('-').reverse().join('/')}).`);
      const res = await preencherColeta(p, col, t, avisos);
      const tipo = ehPdf ? 'application/pdf' : /\.png$/i.test(nome) ? 'image/png' : 'image/jpeg';
      await gravar(chaveArq(p, col.origem), { blob: new Blob([buf], { type: tipo }), texto });
      ordenar(db.coletas); await gravar(`${p}/exames`, db);
      return { ok: true, id: col.id, arquivo: col.origem, data: col.data, ...res };
    },
    'POST /api/exames/transcrever': async ({ p, url }) => {
      const db = await ler(`${p}/exames`, { coletas: [] }), col = db.coletas.find(x => x.id === url.searchParams.get('id'));
      if (!col) throw new Error('Coleta não encontrada');
      if (col.marcadores.length) throw new Error('Esta coleta já tem valores: não sobrescrevo');
      const a = col.origem && await ler(chaveArq(p, col.origem), null);
      if (!a || a.blob.type !== 'application/pdf') throw new Error('Esta coleta não tem PDF para transcrever');
      const { texto, t } = await transcreverBuf(p, await a.blob.arrayBuffer()), avisos = [];
      if (t.data) col.data = t.data;
      const res = await preencherColeta(p, col, t, avisos);
      await gravar(chaveArq(p, col.origem), { blob: a.blob, texto });
      ordenar(db.coletas); await gravar(`${p}/exames`, db);
      return { ok: true, id: col.id, arquivo: col.origem, data: col.data, ...res };
    },
    'GET /api/texto-extraido': async ({ p, url }) => { const a = await ler(chaveArq(p, url.searchParams.get('origem') || ''), null); return { existe: !!(a && a.texto), texto: (a && a.texto) || '' }; },
    'GET /api/perfil': ({ p }) => ler(`${p}/perfil`, {}),
    'PUT /api/perfil': async ({ p, json }) => { const d = json(); d.atualizado = new Date().toISOString(); await gravar(`${p}/perfil`, d); return { ok: true }; },
    'GET /api/medicoes': ({ p }) => ler(`${p}/medicoes`, []),
    'PUT /api/medicoes': async ({ p, json }) => { const r = json(); if (!Array.isArray(r)) throw new Error('Esperava lista'); await gravar(`${p}/medicoes`, r); return { ok: true }; },
    'GET /api/agenda': ({ p }) => ler(`${p}/agenda`, []),
    'PUT /api/agenda': async ({ p, json }) => {
      const r = json(); if (!Array.isArray(r)) throw new Error('Esperava lista');
      for (const s of r) { if (!s.id || !/^\d{4}-\d{2}-\d{2}$/.test(s.data || '')) throw new Error('Sessão sem id ou data AAAA-MM-DD'); if (!['planejada', 'feita', 'faltei'].includes(s.status)) throw new Error('Status inválido'); }
      await gravar(`${p}/agenda`, r); return { ok: true, total: r.length };
    },
    'GET /api/apple': ({ p }) => ler(`${p}/apple`, null),
    'POST /api/apple/importar': async ({ p, url, bruto }) => {
      const dias = Math.max(30, Math.min(1825, parseInt(url.searchParams.get('dias')) || 180));
      if (!bruto || !bruto.size) throw new Error('Arquivo vazio');
      const r = await Apple.importar(bruto, { dias });
      if (!r.resumo.dias_com_dados && !r.treinos.length) throw new Error('O arquivo foi lido, mas não há dados no período escolhido (' + dias + ' dias). Tente um período maior.');
      await gravar(`${p}/apple`, r); return { ok: true, resumo: r.resumo, treinos: r.treinos.length, eventos: r.eventos.length, campos: r.campos.length, registros: r.registros_lidos, periodo: r.periodo };
    },
    'DELETE /api/apple': async ({ p }) => { await apagar(`${p}/apple`); return { ok: true }; },
    'PUT /api/semaforo': async ({ p, json }) => {
      const s = json();
      if (!['vermelho', 'amarelo', 'verde'].includes(s.cor)) throw new Error('Cor invalida');
      if (s.cor !== 'vermelho' && s.confirmacao !== 'LIBERAR') throw new Error('Para sair do vermelho digite LIBERAR');
      await gravar(`${p}/semaforo`, { cor: s.cor, motivo: String(s.motivo || '').slice(0, 800), atualizado: new Date().toISOString() }); return { ok: true };
    },
    'POST /api/reavaliar': async ({ p }) => {
      const av = Regras.avaliar({ perfil: await ler(`${p}/perfil`, {}), coletas: (await ler(`${p}/exames`, { coletas: [] })).coletas, medicoes: await ler(`${p}/medicoes`, []), agenda: await ler(`${p}/agenda`, []), apple: await ler(`${p}/apple`, null), hoje: new Date().toISOString().slice(0, 10) });
      av.hora = new Date().toISOString();
      const hist = await ler(`${p}/avaliacoes`, []); av.diff = resumoDiff(hist[hist.length - 1], av); hist.push(av); await gravar(`${p}/avaliacoes`, hist.slice(-30));
      const nome = `${av.data}_reavaliacao-app.md`, rs = (await relatorios(p)).filter(r => !(r.pasta === 'relatorios' && r.nome === nome));
      rs.push({ pasta: 'relatorios', nome, texto: Regras.paraMd(av, await nomePessoa(p)) }); await gravar(`${p}/relatorios`, rs);
      return { ...av, relatorio: 'relatorios/' + nome };
    },
    'GET /api/texto': async ({ p, url }) => {
      const [pasta, nome] = String(url.searchParams.get('p') || '').split('/'), r = (await relatorios(p)).find(x => x.pasta === pasta && x.nome === nome);
      if (!r) throw Object.assign(new Error('Nao encontrado'), { cod: 404 });
      return { nome: r.nome, texto: r.texto };
    },
  };

  const resposta = (cod, obj) => new Response(JSON.stringify(obj), { status: cod, headers: { 'Content-Type': 'application/json' } });
  window.fetch = async function (alvo, o = {}) {
    if (typeof alvo !== 'string' || !alvo.startsWith('/api/')) return fetchReal(alvo, o);
    try {
      const url = new URL(alvo, 'http://local'), h = rotas[(o.method || 'GET') + ' ' + url.pathname];
      if (!h) return resposta(404, { erro: 'Função não disponível na versão web' });
      const p = idPessoa(url.searchParams.get('p'));
      if (url.pathname !== '/api/pessoas' && !(await pessoas()).some(x => x.id === p)) return resposta(404, { erro: 'Pessoa nao cadastrada' });
      return resposta(200, await h({ p, url, bruto: o.body, corpo: o.body, json: () => JSON.parse(o.body) }));
    } catch (e) { return resposta(e.cod || 400, { erro: e.message }); }
  };

  // ---------- backup da base (único jeito de levar entre aparelhos) ----------
  const FORMATO = 'bora-ficar-magrinho/1';
  async function exportarBase() {
    const dados = {};
    for (const k of await chaves()) if (!k.includes('/arq/')) dados[k] = await ler(k);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ formato: FORMATO, exportado: new Date().toISOString(), dados })], { type: 'application/json' }));
    a.download = `base-bora-ficar-magrinho_${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function importarBase(arquivo) {
    const b = JSON.parse(await arquivo.text());
    if (b.formato !== FORMATO || !b.dados || !Array.isArray(b.dados.pessoas)) throw new Error('Este arquivo não é uma base do app');
    if (!confirm(`Importar a base de ${String(b.exportado || '').slice(0, 10)} (${b.dados.pessoas.map(x => x.nome).join(', ')})?\n\nEla SUBSTITUI os dados que estão neste aparelho.`)) return;
    const db = await abrir();
    await new Promise((ok, no) => { // troca tudo numa única transação: ou entra inteira, ou nada muda
      const t = db.transaction('kv', 'readwrite'), s = t.objectStore('kv');
      s.clear(); for (const [k, v] of Object.entries(b.dados)) s.put(v, k);
      t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error);
    });
    localStorage.setItem('pessoa', b.dados.pessoas[0].id); location.reload();
  }
  // sincronização cifrada (nuvem.js): lê e grava a base deste navegador sem tocar nos originais guardados (/arq/)
  window.NuvemAdaptador = {
    obter: async () => { const dados = {}; for (const k of await chaves()) if (!k.includes('/arq/')) dados[k] = await ler(k); return { formato: FORMATO, exportado: new Date().toISOString(), dados }; },
    aplicar: async (b) => {
      if (b.formato !== FORMATO || !b.dados) throw new Error('Base inválida');
      const db = await abrir(), atuais = await chaves();
      await new Promise((ok, no) => { // uma transação só: ou entra inteira, ou nada muda
        const t = db.transaction('kv', 'readwrite'), s = t.objectStore('kv');
        for (const k of atuais) if (!k.includes('/arq/') && !(k in b.dados)) s.delete(k);
        for (const [k, v] of Object.entries(b.dados)) s.put(v, k);
        t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error);
      });
      const ps = b.dados.pessoas || [];
      if (ps.length && !ps.some(x => x.id === localStorage.getItem('pessoa'))) localStorage.setItem('pessoa', ps[0].id);
      return { ok: true };
    },
  };
  window.addEventListener('DOMContentLoaded', () => {
    const d = document.createElement('div');
    d.className = 'row baseweb'; d.style.cssText = 'margin:0;padding:8px 16px;justify-content:flex-end;flex-wrap:wrap';
    d.innerHTML = '<span class="muted">Dados neste aparelho; ☁ Sincronizar leva para o repositório privado, cifrado.</span><button class="sm" id="bExp">Exportar base</button><button class="sm" id="bImp">Importar base</button><input type="file" id="fImp" accept=".json" hidden>';
    document.body.prepend(d);
    d.querySelector('#bExp').onclick = () => exportarBase().catch(e => alert(e.message));
    d.querySelector('#bImp').onclick = () => d.querySelector('#fImp').click();
    d.querySelector('#fImp').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importarBase(f).catch(x => alert('Não importei: ' + x.message)); };
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  });
  if (!localStorage.getItem('pessoa')) localStorage.setItem('pessoa', PADRAO);
})();
