/* Bora ficar Magrinho — sincronização com um repositório PRIVADO do GitHub (decisão do Marcio em 08/12/2026).
   - A base é CIFRADA no aparelho antes de sair (AES-GCM 256; chave PBKDF2-SHA256 derivada da "senha da criptografia").
     O GitHub só guarda texto cifrado: sem a senha ninguém lê, nem o GitHub. Esqueceu a senha = a cópia da nuvem se perde.
   - Token do GitHub e senha são digitados pelo usuário e ficam só neste aparelho (localStorage). Nunca no código.
   - Mescla em 3 vias por item (coleta, medição, sessão, relatório...): compara aparelho × nuvem × retrato da última
     sincronização deste aparelho. Mudou só de um lado: vale esse lado. Mudou dos dois: vale o mais recente (ou o aparelho).
   Roda no navegador (app local e versão web). A parte de mescla e cifra também roda no Node (testes). */
(function (root, fac) { const m = fac(); if (typeof module === 'object' && module.exports) module.exports = m; else root.Nuvem = m; })(this, function () {
'use strict';
const FORMATO = 'bora-ficar-magrinho/1', CIFRADO = 'bora-ficar-magrinho-cifrado/1', ARQ = 'base.cifrada.json', ITER = 600000;
const REPO_PADRAO = 'doffos/magrinho-dados', API = 'https://api.github.com';

// ---------- impressão digital estável (independe da ordem das chaves) ----------
function estavel(v) {
  if (Array.isArray(v)) return '[' + v.map(estavel).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + estavel(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
function cyrb53(s) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
// campos de coleta que só fazem sentido no aparelho (onde está o original): não contam como mudança e não são trocados
const LOCAIS_COLETA = ['origem', 'arquivo', 'arquivo_md', 'hash'];
function semLocais(x) { const y = { ...x }; for (const f of LOCAIS_COLETA) delete y[f]; return y; }

// como cada chave da base é tratada: lista de itens com id (mescla por item) ou valor único
function tipo(chave) {
  if (chave === 'pessoas') return { lista: v => v || [], id: x => x.id, montar: l => l };
  const s = chave.split('/').pop();
  if (chave.includes('/arq/')) return null;
  if (s === 'exames') return { lista: v => (v && v.coletas) || [], id: x => x.id, limpar: semLocais,
    montar: (l, mod) => ({ ...(mod || {}), coletas: l.sort((a, b) => String(a.data).localeCompare(String(b.data)) || String(a.id).localeCompare(String(b.id))) }) };
  if (s === 'medicoes' || s === 'agenda') return { lista: v => v || [], id: x => x.id, montar: l => l };
  if (s === 'avaliacoes') return { lista: v => v || [], id: x => x.hora || x.data, montar: l => l.sort((a, b) => String(a.hora || a.data).localeCompare(String(b.hora || b.data))).slice(-30) };
  if (s === 'relatorios') return { lista: v => v || [], id: x => x.pasta + '/' + x.nome, montar: l => l };
  return null;
}
const hashItem = (t, x) => cyrb53(estavel(t && t.limpar ? t.limpar(x) : x));

function retratoDe(base) {
  const chaves = {};
  for (const [k, v] of Object.entries((base && base.dados) || {})) {
    const t = tipo(k);
    if (t) { const m = {}; for (const x of t.lista(v)) { const id = t.id(x); if (id != null) m[id] = hashItem(t, x); } chaves[k] = m; }
    else chaves[k] = hashItem(null, v);
  }
  return { chaves };
}

const quando = (v) => (v && typeof v === 'object' && (v.atualizado || v.hora || v.gerado)) || '';
// 'L' = fica o do aparelho; 'N' = fica o da nuvem (undefined de um lado = não existe/foi apagado)
function escolher(hl, hn, hs, vl, vn, res) {
  if (hl === hn) return 'L';
  const recente = () => { const tl = quando(vl), tn = quando(vn); return tl && tn && tl !== tn ? (tl > tn ? 'L' : 'N') : null; };
  if (hs === undefined) { // item que este aparelho ainda não tinha sincronizado
    if (hl === undefined) return 'N';
    if (hn === undefined) return 'L';
    return recente() || 'N';
  }
  if (hl === hs) return 'N'; // só a nuvem mudou (ou apagou)
  if (hn === hs) return 'L'; // só o aparelho mudou (ou apagou)
  res.conflitos++;
  if (hl === undefined) return 'N';
  if (hn === undefined) return 'L';
  return recente() || 'L';
}

function mesclar(local, nuvem, retrato) {
  const L = (local && local.dados) || {}, N = (nuvem && nuvem.dados) || {}, R = (retrato && retrato.chaves) || null;
  const out = {}, res = { daNuvem: 0, removidos: 0, conflitos: 0 };
  for (const k of new Set([...Object.keys(L), ...Object.keys(N)])) {
    if (k.includes('/arq/')) { if (k in L) out[k] = L[k]; continue; } // originais nunca vão para a nuvem
    const t = tipo(k), r = R ? R[k] : undefined;
    if (!t) {
      const hl = k in L ? hashItem(null, L[k]) : undefined, hn = k in N ? hashItem(null, N[k]) : undefined;
      const e = escolher(hl, hn, typeof r === 'string' ? r : undefined, L[k], N[k], res);
      if (e === 'L') { if (k in L) out[k] = L[k]; }
      else if (k in N) { out[k] = N[k]; if (hl !== hn) res.daNuvem++; }
      else if (k in L) res.removidos++;
      continue;
    }
    const ml = new Map(), mn = new Map();
    for (const x of t.lista(L[k])) ml.set(t.id(x), x);
    for (const x of t.lista(N[k])) mn.set(t.id(x), x);
    const ids = [...ml.keys(), ...[...mn.keys()].filter(i => !ml.has(i))], lista = [];
    for (const id of ids) {
      const l = ml.get(id), n = mn.get(id);
      const hl = l ? hashItem(t, l) : undefined, hn = n ? hashItem(t, n) : undefined;
      const e = escolher(hl, hn, r && typeof r === 'object' ? r[id] : undefined, l, n, res);
      if (e === 'L') { if (l) lista.push(l); }
      else if (n) {
        let y = n;
        if (l && t.limpar) { y = { ...n }; for (const f of LOCAIS_COLETA) if (l[f] != null) y[f] = l[f]; } // mantém o vínculo com o original deste aparelho
        lista.push(y); if (hl !== hn) res.daNuvem++;
      } else if (l) res.removidos++;
    }
    out[k] = t.montar(lista, L[k] || N[k]);
  }
  return { base: { formato: FORMATO, exportado: new Date().toISOString(), dados: out }, res };
}
const mesmoRetrato = (a, b) => estavel(retratoDe(a)) === estavel(retratoDe(b));

// ---------- criptografia (Web Crypto: navegador e Node 19+) ----------
const te = new TextEncoder(), td = new TextDecoder();
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function deB64(s) { const b = atob(String(s).replace(/\s/g, '')), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
async function derivar(senha, sal, iter) {
  const k = await crypto.subtle.importKey('raw', te.encode(senha), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: iter, hash: 'SHA-256' }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function cifrar(base, senha) {
  const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derivar(senha, sal, ITER), te.encode(JSON.stringify(base)));
  return { formato: CIFRADO, kdf: 'PBKDF2-SHA256', iter: ITER, cifra: 'AES-GCM-256', sal: b64(sal), iv: b64(iv), dados: b64(new Uint8Array(c)), enviado: new Date().toISOString() };
}
async function decifrar(env, senha) {
  if (!env || env.formato !== CIFRADO) throw new Error('O arquivo da nuvem não é uma base cifrada do app');
  let txt;
  try { txt = td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(env.iv) }, await derivar(senha, deB64(env.sal), env.iter || ITER), deB64(env.dados))); }
  catch { throw new Error('Senha da criptografia errada (ou arquivo da nuvem corrompido). Nada foi alterado.'); }
  const b = JSON.parse(txt);
  if (b.formato !== FORMATO || !b.dados) throw new Error('Base da nuvem em formato desconhecido');
  return b;
}

// ---------- GitHub (API de conteúdo do repositório privado) ----------
async function gh(cfg, metodo, corpo, accept) {
  const r = await fetch(`${API}/repos/${cfg.repo}/contents/${ARQ}`, { method: metodo, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + cfg.token, Accept: accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined });
  if (r.status === 401) throw new Error('Token do GitHub inválido ou vencido. Gere outro e cole em ⚙ Nuvem.');
  if (r.status === 403) throw new Error('O token não tem permissão neste repositório (precisa de "Contents: Read and write").');
  return r;
}
async function lerNuvem(cfg) {
  const r = await gh(cfg, 'GET');
  if (r.status === 404) {
    const repo = await fetch(`${API}/repos/${cfg.repo}`, { cache: 'no-store', headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json' } });
    if (repo.status === 404) throw new Error(`Repositório ${cfg.repo} não encontrado (ou o token não enxerga ele).`);
    return null; // repositório existe, base ainda não foi enviada
  }
  if (!r.ok) throw new Error('GitHub respondeu ' + r.status + ' ao baixar');
  const meta = await r.json();
  let txt = meta.content ? td.decode(deB64(meta.content)) : '';
  if (!txt && meta.size) { const raw = await gh(cfg, 'GET', null, 'application/vnd.github.raw+json'); if (!raw.ok) throw new Error('GitHub respondeu ' + raw.status + ' ao baixar'); txt = await raw.text(); }
  return { sha: meta.sha, env: JSON.parse(txt) };
}
async function gravarNuvem(cfg, env, sha) {
  const r = await gh(cfg, 'PUT', { message: 'base cifrada atualizada', content: b64(te.encode(JSON.stringify(env))), ...(sha ? { sha } : {}) });
  if (r.status === 409 || r.status === 422) throw Object.assign(new Error('A nuvem mudou durante a sincronização'), { conflito: true });
  if (!r.ok) throw new Error('GitHub respondeu ' + r.status + ' ao enviar');
  return (await r.json()).content.sha;
}

// ---------- tela (só no navegador) ----------
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const LS = window.localStorage;
  let senhaSessao = '';
  const cfgLer = () => { try { return JSON.parse(LS.getItem('nuvem_cfg')) || {}; } catch { return {}; } };
  const cfgGravar = (c) => LS.setItem('nuvem_cfg', JSON.stringify(c));
  const chaveRetrato = (repo) => 'nuvem_retrato:' + repo;
  // como ler/gravar a base deste aparelho: a versão web troca por IndexedDB (api-local.js); o app local usa o servidor
  const adaptador = () => window.NuvemAdaptador || {
    obter: async () => { const r = await fetch('/api/base'); const j = await r.json(); if (!r.ok) throw new Error(j.erro || 'Falha ao ler a base'); return j; },
    aplicar: async (b) => { const r = await fetch('/api/base', { method: 'PUT', body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok) throw new Error(j.erro || 'Falha ao gravar a base'); return j; },
  };
  const avisar = (m, erro) => (typeof window.aviso === 'function' ? window.aviso(m, erro) : alert(m));
  const fmt = (iso) => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'nunca';

  function configurar() {
    return new Promise((ok) => {
      const c = cfgLer(), fundo = document.createElement('div');
      fundo.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
      fundo.innerHTML = `<div class="card" style="max-width:460px;width:100%;background:#fff">
        <div class="card-title">☁ Nuvem (GitHub privado, cifrado)</div>
        <p class="muted" style="margin:6px 0 10px">Token e senha ficam só neste aparelho. A base sai daqui cifrada; sem a senha ninguém lê. Se esquecer a senha, a cópia da nuvem não tem como ser recuperada.</p>
        <label>Repositório privado<br><input id="nvRepo" style="width:100%" value="${(c.repo || REPO_PADRAO).replace(/"/g, '')}"></label><br><br>
        <label>Token do GitHub (fine-grained, só este repositório, Contents: Read and write)<br><input id="nvTok" type="password" autocomplete="off" style="width:100%" placeholder="${c.token ? '(já guardado; deixe vazio para manter)' : 'github_pat_...'}"></label><br><br>
        <label>Senha da criptografia (a mesma em todos os aparelhos; mínimo 10 caracteres)<br><input id="nvSen" type="password" autocomplete="new-password" style="width:100%" placeholder="${c.senha ? '(já guardada; deixe vazio para manter)' : ''}"></label><br>
        <label style="display:block;margin:8px 0"><input id="nvLem" type="checkbox" ${c.senha || !c.token ? 'checked' : ''}> lembrar a senha neste aparelho</label>
        <div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap"><button class="sm" id="nvEsq">Esquecer neste aparelho</button><button class="sm" id="nvCan">Cancelar</button><button class="primary sm" id="nvOk">Salvar</button></div></div>`;
      document.body.appendChild(fundo);
      const $ = (s) => fundo.querySelector(s), fechar = (v) => { fundo.remove(); ok(v); };
      $('#nvCan').onclick = () => fechar(false);
      $('#nvEsq').onclick = () => { if (!confirm('Apagar token, senha e retrato da sincronização deste aparelho? (os dados do app e da nuvem não mudam)')) return; LS.removeItem(chaveRetrato(c.repo || REPO_PADRAO)); LS.removeItem('nuvem_cfg'); LS.removeItem('nuvem_ultima'); senhaSessao = ''; fechar(false); };
      $('#nvOk').onclick = () => {
        const repo = $('#nvRepo').value.trim(), tok = $('#nvTok').value.trim() || c.token, sen = $('#nvSen').value || c.senha || senhaSessao;
        if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return alert('Repositório no formato dono/nome');
        if (!tok) return alert('Cole o token do GitHub');
        if (!sen || sen.length < 10) return alert('A senha da criptografia precisa de pelo menos 10 caracteres');
        if (repo !== (c.repo || REPO_PADRAO)) LS.removeItem(chaveRetrato(c.repo || REPO_PADRAO));
        senhaSessao = sen; cfgGravar({ repo, token: tok, senha: $('#nvLem').checked ? sen : undefined }); fechar(true);
      };
    });
  }

  let rodando = false;
  async function sincronizar(tentativa = 1) {
    let c = cfgLer();
    if (!c.token || !(c.senha || senhaSessao)) { if (!(await configurar())) return; c = cfgLer(); }
    const cfg = { repo: c.repo || REPO_PADRAO, token: c.token }, senha = c.senha || senhaSessao, ad = adaptador();
    const local = await ad.obter(), remoto = await lerNuvem(cfg);
    let retrato = null; try { retrato = JSON.parse(LS.getItem(chaveRetrato(cfg.repo))); } catch { retrato = null; }
    let base = local, res = { daNuvem: 0, removidos: 0, conflitos: 0 }, nuvem = null;
    if (remoto) {
      nuvem = await decifrar(remoto.env, senha);
      if (!retrato && !confirm(`Primeira sincronização deste aparelho.\n\nVou JUNTAR os dados daqui com os da nuvem (enviados em ${fmt(remoto.env.enviado)}). Quando o mesmo item estiver diferente, fica a versão mais recente (ou a da nuvem). Continuar?`)) return;
      ({ base, res } = mesclar(local, nuvem, retrato));
      if (res.removidos && !confirm(`Outro aparelho excluiu ${res.removidos} item(ns) que ainda estão aqui. Excluir aqui também e continuar?`)) return;
    } else if (!confirm(`A nuvem (${cfg.repo}) ainda está vazia. Enviar a base deste aparelho, cifrada?`)) return;
    const mudaAqui = !mesmoRetrato(base, local), mudaNuvem = !nuvem || !mesmoRetrato(base, nuvem);
    if (mudaNuvem) {
      try { await gravarNuvem(cfg, await cifrar(base, senha), remoto && remoto.sha); }
      catch (e) { if (e.conflito && tentativa < 3) return sincronizar(tentativa + 1); throw e; }
    }
    if (mudaAqui) await ad.aplicar(base); // grava aqui só depois que a nuvem aceitou
    LS.setItem(chaveRetrato(cfg.repo), JSON.stringify(retratoDe(base))); LS.setItem('nuvem_ultima', new Date().toISOString());
    const partes = [mudaNuvem ? 'nuvem atualizada' : 'nuvem já estava igual', mudaAqui ? `${res.daNuvem} item(ns) vieram da nuvem` : 'nada novo para este aparelho'];
    if (res.removidos) partes.push(`${res.removidos} excluído(s) aqui`);
    if (res.conflitos) partes.push(`${res.conflitos} item(ns) editados nos dois lados (ficou o mais recente)`);
    avisar('Sincronizado: ' + partes.join(' · '));
    if (mudaAqui) setTimeout(() => location.reload(), 1200);
  }

  window.addEventListener('DOMContentLoaded', () => {
    const alvo = document.querySelector('.pessoa'); if (!alvo) return;
    const b = document.createElement('button'), g = document.createElement('button');
    b.className = 'sm'; b.textContent = '☁ Sincronizar'; g.className = 'sm'; g.textContent = '⚙'; g.title = 'Configurar a nuvem (token e senha)';
    const dica = () => { b.title = 'Sincroniza com o repositório privado, cifrado. Última vez: ' + fmt(LS.getItem('nuvem_ultima')); };
    dica();
    b.onclick = async () => {
      if (rodando) return; rodando = true; b.textContent = '☁ Sincronizando…';
      try { await sincronizar(); } catch (e) { avisar('Não sincronizei: ' + e.message, true); }
      finally { rodando = false; b.textContent = '☁ Sincronizar'; dica(); }
    };
    g.onclick = () => configurar();
    alvo.prepend(b, g);
  });
}

return { mesclar, retratoDe, mesmoRetrato, cifrar, decifrar, estavel, FORMATO, CIFRADO, ARQ, REPO_PADRAO };
});
