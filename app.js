'use strict';
const { numero, norm, CAMPOS, MED_SECOES } = Regras;
const ABAS = [['painel', 'Painel'], ['agenda', 'Agenda'], ['apple', 'Apple Saúde'], ['reavaliar', 'Reavaliar'], ['exames', 'Exames (importar e validar)'], ['evolucao', 'Evolução'], ['medicoes', 'Medições'], ['perfil', 'Perfil'], ['relatorios', 'Relatórios'], ['plano', 'Treino e alimentação']];
const S = { aba: localStorage.getItem('aba') || 'painel', p: localStorage.getItem('pessoa') || 'eu', pessoas: [], estado: null, exames: null, medicoes: [], sel: null, marcador: null, relSel: null, editMed: null, metrica: 'peso', soAlt: false };
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtData = (d) => d ? d.split('-').reverse().join('/') : '';
const hojeISO = () => new Date().toISOString().slice(0, 10);
function aviso(m, err) { const t = $('#toast'); t.textContent = m; t.className = 'toast' + (err ? ' err' : ''); t.style.display = 'block'; clearTimeout(aviso.t); aviso.t = setTimeout(() => t.style.display = 'none', err ? 8000 : 3500); }
async function api(m, u, body, raw) {
  const o = { method: m, headers: {} }; if (body !== undefined) o.body = raw ? body : JSON.stringify(body);
  const r = await fetch(u + (u.includes('?') ? '&' : '?') + 'p=' + encodeURIComponent(S.p), o), j = await r.json().catch(() => ({}));
  if (r.status === 401) location.href = '/';
  if (!r.ok) throw new Error(j.erro || ('Erro ' + r.status)); return j;
}
async function acao(fn) { try { await fn(); } catch (e) { aviso(e.message, true); } }
const fora = (k) => Regras.isFora(k.flag);
const sexoP = () => Regras.sexoDe(S.estado.perfil || {});

// ---------- markdown simples ----------
function md(t) {
  const L = t.split(/\r?\n/); let h = '', lista = false, tab = false;
  const il = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');
  const fecha = () => { if (lista) { h += '</ul>'; lista = false; } if (tab) { h += '</table>'; tab = false; } };
  for (const l of L) {
    if (/^\s*\|/.test(l)) { const c = l.trim().replace(/^\||\|$/g, '').split('|'); if (c.every(x => /^[\s:-]+$/.test(x))) continue;
      if (lista) { h += '</ul>'; lista = false; } if (!tab) { h += '<table>'; tab = true; h += '<tr>' + c.map(x => '<th>' + il(x.trim()) + '</th>').join('') + '</tr>'; continue; }
      h += '<tr>' + c.map(x => '<td>' + il(x.trim()) + '</td>').join('') + '</tr>'; continue; }
    if (tab) { h += '</table>'; tab = false; }
    let m;
    if ((m = l.match(/^(#{1,4})\s+(.*)/))) { fecha(); const n = Math.min(m[1].length, 3); h += `<h${n}>${il(m[2])}</h${n}>`; }
    else if ((m = l.match(/^\s*[-*]\s+(.*)/))) { if (!lista) { h += '<ul>'; lista = true; } h += '<li>' + il(m[1]) + '</li>'; }
    else if (/^---+$/.test(l.trim())) { fecha(); h += '<hr>'; }
    else if ((m = l.match(/^>\s?(.*)/))) { fecha(); h += '<blockquote>' + il(m[1]) + '</blockquote>'; }
    else if (!l.trim()) fecha(); else { fecha(); h += '<p>' + il(l) + '</p>'; }
  }
  fecha(); return h;
}

// ---------- gráfico SVG ----------
function grafico(pts, opts = {}) {
  if (!pts.length) return '<div class="muted">Sem valores numéricos ainda.</div>';
  const W = 900, H = 310, m = { l: 52, r: 30, t: 22, b: 60 }, folga = 18;
  const ts = pts.map(p => new Date(p.x).getTime()); let x0 = Math.min(...ts), x1 = Math.max(...ts); if (x0 === x1) { x0 -= 864e5 * 30; x1 += 864e5 * 30; }
  let ys = pts.map(p => p.y); if (opts.faixa) opts.faixa.forEach(v => v != null && ys.push(v));
  let y0 = Math.min(...ys), y1 = Math.max(...ys); if (y0 === y1) { y0 -= 1; y1 += 1; }
  // eixo vertical em números redondos (passo 1, 2, 2,5 ou 5)
  const bruto = (y1 - y0) / 4, pot = Math.pow(10, Math.floor(Math.log10(bruto))), passo = [1, 2, 2.5, 5, 10].map(k => k * pot).find(k => k >= bruto);
  const pad = (y1 - y0) * .1, positivo = y0 >= 0; y0 = Math.floor((y0 - pad) / passo) * passo; if (positivo) y0 = Math.max(0, y0); y1 = Math.ceil((y1 + pad) / passo) * passo;
  const X = (t) => m.l + folga + (t - x0) / (x1 - x0) * (W - m.l - m.r - 2 * folga), Y = (v) => H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b);
  const num = (v) => String(+v.toFixed(2)).replace('.', ',');
  // rótulos só entram se não baterem em outro já escrito
  const caixas = [], livre = (c) => !caixas.some(o => c[0] < o[2] && c[2] > o[0] && c[1] < o[3] && c[3] > o[1]);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img">`;
  if (opts.faixa) { const a = opts.faixa[0] ?? y0, b = opts.faixa[1] ?? y1; s += `<rect x="${m.l}" y="${Y(Math.min(b, y1))}" width="${W - m.l - m.r}" height="${Math.max(0, Y(Math.max(a, y0)) - Y(Math.min(b, y1)))}" fill="rgba(46,125,50,.12)"/>`; }
  for (let v = y0; v <= y1 + passo / 2; v += passo) { const y = Y(v); s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" stroke="#E7E0D6"/><text x="${m.l - 8}" y="${y + 4}" font-size="11" text-anchor="end" fill="#5F5A54">${num(v)}</text>`; }
  (opts.faixa || []).forEach((v, i) => { if (v == null) return; const t = (i ? 'máx ' : 'mín ') + num(v), y = Y(v) - 5; caixas.push([W - m.r - t.length * 6.6, y - 10, W - m.r, y + 2]); s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#C62828" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${W - m.r}" y="${y}" font-size="11" text-anchor="end" fill="#C62828">${t}</text>`; });
  const P = pts.map((p, i) => ({ p, i, cx: X(ts[i]), cy: Y(p.y) }));
  s += `<path d="${P.map((q, i) => (i ? 'L' : 'M') + q.cx + ' ' + q.cy).join(' ')}" fill="none" stroke="#1F6F4A" stroke-width="2"/>`;
  P.forEach(q => caixas.push([q.cx - 5, q.cy - 5, q.cx + 5, q.cy + 5]));
  // valores: primeiro o último, o primeiro, o maior e o menor; depois do mais novo para o mais antigo
  const vals = P.map(q => q.p.y), ordem = [...new Set([P.length - 1, 0, vals.indexOf(Math.max(...vals)), vals.indexOf(Math.min(...vals)), ...P.map(q => q.i).reverse()])];
  const escritos = new Set(); // mesmo valor no mesmo dia sai uma vez só
  for (const i of ordem) { const q = P[i], t = num(q.p.y), w = t.length * 7.4;
    if (escritos.has(q.p.x + t)) continue; escritos.add(q.p.x + t);
    for (const y of [q.cy - 10, q.cy + 19]) { const c = [q.cx - w / 2, y - 10, q.cx + w / 2, y + 2];
      if (c[3] < H - m.b && livre(c)) { caixas.push(c); s += `<text x="${q.cx}" y="${y}" font-size="12" text-anchor="middle" fill="#17161A">${t}</text>`; break; } } }
  // datas na diagonal: a última e a primeira sempre; as do meio só se couberem
  const datas = []; for (const q of [P[P.length - 1], P[0], ...P.slice(1, -1).reverse()]) { if (datas.some(o => Math.abs(o.cx - q.cx) < 20)) continue; datas.push(q); }
  datas.forEach(q => { s += `<line x1="${q.cx}" x2="${q.cx}" y1="${H - m.b}" y2="${H - m.b + 4}" stroke="#B8B0A4"/><text transform="translate(${q.cx + 4} ${H - m.b + 14}) rotate(-45)" font-size="11" text-anchor="end" fill="#5F5A54">${fmtData(q.p.x).slice(0, 5) + '/' + q.p.x.slice(2, 4)}</text>`; });
  // pontos por último; passar o mouse mostra data e valor (inclusive os sem rótulo)
  P.forEach(q => { s += `<g><circle cx="${q.cx}" cy="${q.cy}" r="4" fill="${q.p.fora ? '#C62828' : '#1F6F4A'}"/><circle cx="${q.cx}" cy="${q.cy}" r="10" fill="transparent"><title>${fmtData(q.p.x)}: ${num(q.p.y)}</title></circle></g>`; });
  return s + '</svg>';
}

// ---------- carga e navegação ----------
async function carregar() {
  S.pessoas = await (await fetch('/api/pessoas')).json();
  if (!S.pessoas.some(x => x.id === S.p)) S.p = S.pessoas[0].id;
  S.estado = await api('GET', '/api/estado'); S.exames = await api('GET', '/api/exames'); S.medicoes = await api('GET', '/api/medicoes'); S.agenda = await api('GET', '/api/agenda'); S.apple = await api('GET', '/api/apple');
  $('#pessoa').innerHTML = S.pessoas.map(x => `<option value="${esc(x.id)}" ${x.id === S.p ? 'selected' : ''}>${esc(x.nome)}</option>`).join('');
}
function trocarPessoa(id) { S.p = id; localStorage.setItem('pessoa', id); S.sel = null; S.marcador = null; S.relSel = null; S.editMed = null; S.agEdit = null; S.agPainel = null; acao(async () => { await carregar(); render(); }); }
function novaPessoa() { const n = prompt('Nome da nova pessoa:'); if (!n) return; acao(async () => { const r = await (await fetch('/api/pessoas', { method: 'POST', body: JSON.stringify({ nome: n }) })).json(); if (r.erro) throw new Error(r.erro); trocarPessoa(r.id); }); }
// recarrega os dados do servidor e redesenha a tela atual (sem recarregar o navegador)
function atualizar() {
  if (S.sujo && !confirm('Há alterações de exame ainda não salvas. Atualizar agora vai descartá-las. Continuar?')) return;
  const b = $('#btnAtualizar'); b.disabled = true; b.textContent = '↻ Atualizando…';
  acao(async () => { await carregar(); S.sujo = false; render(); aviso('Dados atualizados'); }).finally(() => { b.disabled = false; b.textContent = '↻ Atualizar'; });
}
function abas() { $('#tabs').innerHTML = ABAS.map(([k, n]) => `<div class="tab ${S.aba === k ? 'active' : ''}" onclick="ir('${k}')">${n}</div>`).join(''); }
function ir(k) { S.aba = k; localStorage.setItem('aba', k); render(); }
const TELAS = { painel, agenda: agendaTela, apple, reavaliar, exames, evolucao, medicoes, perfil, relatorios, plano };
function render() { if (!TELAS[S.aba]) { S.aba = 'painel'; localStorage.setItem('aba', 'painel'); } abas(); TELAS[S.aba](); }

// ---------- séries ----------
function serie() { return Regras.montarSeries(S.exames.coletas); }
function ultimo(se, ...nomes) { for (const n of nomes) { const e = se.get(norm(n)); if (e && e.pts.length) return { e, p: e.pts[e.pts.length - 1] }; } return null; }
const faixa = (ref) => Regras.limites(ref);

// ---------- painel ----------
function painel() {
  const sm = S.estado.semaforo, av = S.estado.avaliacao, se = serie(), pend = S.exames.coletas.filter(c => c.status !== 'validado').length;
  const tiles = [['HbA1c', '%', 'Hemoglobina glicada (A1c)', 'HbA1c'], ['LDL', 'mg/dL', 'LDL-colesterol', 'LDL'], ['Triglicérides', 'mg/dL', 'Triglicérides'], ['Creatinina', 'mg/dL', 'Creatinina'], ['TFG', 'mL/min', 'TFG CKD-EPI 2021'], ['Ferritina', 'µg/L', 'Ferritina'], ['CK', 'U/L', 'CK total']];
  let h = `<div class="sem ${sm.cor}"><div class="luz"></div><div style="flex:1"><b style="font-size:15px">${esc(S.estado.pessoa.nome)} — semáforo para treino/dieta: ${sm.cor.toUpperCase()}</b><div style="margin-top:6px;font-size:13px">${esc(sm.motivo)}</div>
    <div class="row"><button class="sm" onclick="mudarSemaforo()">Alterar semáforo…</button><button class="sm primary" onclick="reavaliarAgora()">Reavaliar agora</button><span class="muted">${sm.atualizado ? 'Definido em ' + new Date(sm.atualizado).toLocaleDateString('pt-BR') : 'Valor inicial'}${av ? ' · última reavaliação ' + fmtData(av.data) + ' recomenda ' + av.semaforo.cor.toUpperCase() : ' · ainda sem reavaliação'}</span></div></div></div>`;
  if (pend) h += `<div class="aviso">${pend} coleta(s) <b>ainda não validada(s)</b>. Os números vêm das transcrições e só valem depois de conferidos com o PDF original. <button class="sm" onclick="ir('exames')">Ir validar</button></div>`;
  if (av) h += `<div class="grid3" style="margin-bottom:16px">${['leve', 'intenso', 'dieta'].map(k => `<div class="lib ${av.liberacao[k].cor}"><div class="t">${{ leve: 'Atividade leve', intenso: 'Treino moderado/intenso', dieta: 'Dieta para emagrecer' }[k]}</div><div class="c">${av.liberacao[k].cor.toUpperCase()}</div><p>${esc(av.liberacao[k].texto)}</p></div>`).join('')}</div>`;
  h += '<div class="card"><div class="card-title">Últimos valores de exames</div><div class="grid">';
  for (const [r, un, ...ns] of tiles) { const u = ultimo(se, ...ns);
    if (!u) { h += `<div class="tile"><div class="l">${r}</div><div class="n">—</div><div class="d">não encontrado</div></div>`; continue; }
    const ant = u.e.pts.length > 1 ? u.e.pts[u.e.pts.length - 2] : null;
    h += `<div class="tile ${fora({ flag: u.p.flag }) ? 'alt' : ''}"><div class="l">${r}</div><div class="n">${esc(u.p.valor)} <span class="muted">${esc(u.e.un || un)}</span></div><div class="d">${fmtData(u.p.data)}${ant ? ' · antes ' + esc(ant.valor) : ''}${u.p.flag && u.p.flag !== 'normal' ? ' · ' + esc(u.p.flag) : ''}</div></div>`; }
  const um = S.medicoes.filter(m => (m.an || {}).peso).sort((a, b) => a.data.localeCompare(b.data)), lp = um[um.length - 1];
  h += `<div class="tile"><div class="l">Peso (medições)</div><div class="n">${lp ? esc(lp.an.peso) + ' <span class="muted">kg</span>' : '—'}</div><div class="d">${lp ? fmtData(lp.data) : 'registre na aba Medições'}</div></div></div></div>`;
  if (av) { const top = av.achados.filter(a => a.nivel === 'vermelho' || a.nivel === 'amarelo').slice(0, 8);
    h += `<div class="card"><div class="card-title">Principais pontos da reavaliação de ${fmtData(av.data)}<button class="sm" onclick="ir('reavaliar')">Ver tudo</button></div>${top.map(achado).join('') || '<span class="muted">Nenhum ponto de atenção.</span>'}</div>`; }
  else h += '<div class="card"><div class="card-title">Reavaliação</div><span class="muted">Preencha o perfil e clique em <b>Reavaliar agora</b> para gerar alertas por especialidade, perguntas para a consulta e o semáforo recomendado.</span></div>';
  $('#tela').innerHTML = h;
}
function mudarSemaforo() {
  const cor = prompt('Nova cor (vermelho, amarelo ou verde):', S.estado.semaforo.cor); if (!cor) return;
  const motivo = prompt('Motivo (ex.: liberado pela cardiologista em AAAA-MM-DD):', S.estado.semaforo.motivo); if (motivo == null) return;
  let confirmacao = ''; if (cor.toLowerCase().trim() !== 'vermelho') confirmacao = prompt('Sair do vermelho só com liberação médica. Digite LIBERAR para confirmar:') || '';
  acao(async () => { await api('PUT', '/api/semaforo', { cor: cor.toLowerCase().trim(), motivo, confirmacao }); await carregar(); render(); aviso('Semáforo atualizado'); });
}

// ---------- reavaliar ----------
const achado = (a) => `<div class="achado ${a.nivel}"><b>${esc(a.titulo)}</b> <span class="badge">${esc(a.area)}</span><p>${esc(a.texto)}</p>${a.ref ? `<div class="ref">${esc(a.ref)}</div>` : ''}</div>`;
function reavaliarAgora() { acao(async () => { aviso('Reavaliando…'); S.estado.avaliacao = await api('POST', '/api/reavaliar'); await carregar(); S.aba = 'reavaliar'; localStorage.setItem('aba', 'reavaliar'); render(); aviso('Reavaliação concluída e salva em relatórios'); }); }
function reavaliar() {
  const av = S.estado.avaliacao;
  let h = `<div class="card"><div class="card-title">Reavaliação automática de ${esc(S.estado.pessoa.nome)}</div>
    <div class="aviso">A reavaliação cruza <b>perfil, exames e medições</b> com regras de diretrizes médicas. <b>Não é inteligência artificial nem diagnóstico</b>: aponta pontos de atenção, perguntas para a consulta e uma recomendação de semáforo. Quem decide é o seu médico.</div>
    <div class="row" style="margin-top:0"><button class="primary" onclick="reavaliarAgora()">Reavaliar agora</button>${av ? `<span class="muted">Última: ${new Date(av.hora).toLocaleString('pt-BR')} · baseada em ${av.base.coletas} coleta(s) (${av.base.coletas_validadas} validada(s)) e ${av.base.medicoes} medição(ões)</span>` : ''}</div></div>`;
  if (!av) { $('#tela').innerHTML = h + '<div class="card muted">Ainda não há reavaliação. Preencha o perfil, cadastre exames e medições e clique em Reavaliar agora.</div>'; return; }
  h += `<div class="sem ${av.semaforo.cor}"><div class="luz"></div><div style="flex:1"><b style="font-size:15px">Semáforo recomendado: ${av.semaforo.cor.toUpperCase()}</b><div style="margin-top:6px;font-size:13px">${esc(av.semaforo.motivo)}</div>
    <div class="row"><button class="sm" onclick="aplicarSemaforo()">Registrar este semáforo…</button><button class="sm" onclick="window.print()">Imprimir / salvar PDF</button><span class="muted">O semáforo registrado hoje é ${S.estado.semaforo.cor.toUpperCase()}</span></div></div></div>`;
  h += `<div class="grid3" style="margin-bottom:16px">${['leve', 'intenso', 'dieta'].map(k => { const l = av.liberacao[k]; return `<div class="lib ${l.cor}"><div class="t">${{ leve: 'Atividade leve', intenso: 'Treino moderado/intenso', dieta: 'Dieta para emagrecer' }[k]}</div><div class="c">${l.cor.toUpperCase()}</div><p>${esc(l.texto)}</p>${l.motivos.length ? `<p class="muted" style="margin-top:6px">${esc(l.motivos.join('; '))}</p>` : ''}</div>`; }).join('')}</div>`;
  if (av.diff) h += `<div class="card"><div class="card-title">O que mudou desde ${fmtData(av.diff.data_anterior)}</div><p style="font-size:13px">Semáforo: ${av.diff.semaforo_antes} → <b>${av.diff.semaforo_agora}</b></p>
    ${av.diff.novos.length ? '<p style="font-size:13px;margin-top:6px"><b>Novos:</b> ' + av.diff.novos.map(esc).join('; ') + '</p>' : ''}${av.diff.resolvidos.length ? '<p style="font-size:13px;margin-top:6px"><b>Resolvidos:</b> ' + av.diff.resolvidos.map(esc).join('; ') + '</p>' : ''}${!av.diff.novos.length && !av.diff.resolvidos.length ? '<p class="muted">Sem mudança nos alertas.</p>' : ''}</div>`;
  if (av.pendencias.length) h += `<div class="aviso"><b>Dados que faltam</b><ul style="margin:6px 0 0 18px">${av.pendencias.map(p => '<li>' + esc(p) + '</li>').join('')}</ul></div>`;
  const por = {}; av.achados.forEach(a => (por[a.area] = por[a.area] || []).push(a));
  h += '<div class="card"><div class="card-title">Achados por especialidade</div>' + Object.keys(por).map(area => `<details ${por[area].some(a => a.nivel === 'vermelho' || a.nivel === 'amarelo') ? 'open' : ''}><summary>${esc(area)} (${por[area].length})</summary>${por[area].map(achado).join('')}</details>`).join('') + '</div>';
  const pq = {}; av.perguntas.forEach(q => (pq[q.area] = pq[q.area] || []).push(q.texto));
  h += '<div class="card"><div class="card-title">Perguntas para levar às consultas</div>' + (Object.keys(pq).map(area => `<p style="font-weight:600;margin-top:10px">${esc(area)}</p><ul style="margin-left:20px;font-size:13px;line-height:1.55">${pq[area].map(t => '<li>' + esc(t) + '</li>').join('')}</ul>`).join('') || '<span class="muted">Nenhuma pergunta.</span>') + '</div>';
  h += `<details class="card"><summary>Para o administrador (quem usa o Claude Code)</summary><p class="muted" style="margin-bottom:8px">Pedidos prontos para análise aprofundada pelos agentes de especialidade, na pasta do projeto.</p>${PROMPTS.map(([t, p], i) => `<div class="muted" style="margin:10px 0 4px">${t}</div><div class="prompt" id="pr${i}">${esc(p)}</div><button class="sm" onclick="navigator.clipboard.writeText(document.getElementById('pr${i}').textContent).then(()=>aviso('Copiado'))">Copiar</button>`).join('')}</details>`;
  $('#tela').innerHTML = h;
}
function aplicarSemaforo() {
  const av = S.estado.avaliacao; if (!av) return; const cor = av.semaforo.cor; let confirmacao = '';
  if (cor !== 'vermelho') { confirmacao = prompt(`Registrar o semáforo ${cor.toUpperCase()} só vale com liberação do seu médico. Digite LIBERAR para confirmar:`) || ''; if (!confirmacao) return; }
  acao(async () => { await api('PUT', '/api/semaforo', { cor, motivo: 'Reavaliação automática de ' + fmtData(av.data) + ': ' + av.semaforo.motivo, confirmacao }); await carregar(); render(); aviso('Semáforo registrado'); });
}
const PROMPTS = [
  ['Depois de importar um exame novo', 'Leia os exames novos em exames\\ (leitor-exames), grave a transcrição em exames\\_leitura\\ e atualize a _serie-historica.md. Depois reimporte no app para validar.'],
  ['Análise aprofundada', 'Rode cardiologista, endocrinologista, medicina-integrativa e as especialidades pertinentes ao perfil (urologista-andrologia, ginecologista, obstetra-gestacao, gastro-hepatologista, nefrologista, medico-do-sono, nutrologo-bariatrico, ortopedista-fisiatra, analista-composicao-corporal) e consolide com o coordenador-saude.'],
  ['Depois de liberado pelo médico', 'Já tenho liberação médica (descreva). Rode o coordenador-saude e, se o semáforo permitir, monte o plano de treino (medicina-esportiva) e o plano alimentar (nutricionista).'],
  ['Revisão periódica', 'Compare as medições do app (peso, cintura, bioimpedância, pressão) com o plano atual e ajuste treino e alimentação.'],
];

// ---------- exames ----------
function exames() {
  const cs = S.exames.coletas;
  let h = `<datalist id="catalogo">${(window.CATALOGO || []).map(c => `<option value="${esc(c[0])}">`).join('')}</datalist>
    <div class="card"><div class="card-title">Importar exame (PDF ou foto)<span class="muted">o arquivo é apagado do app quando você valida a coleta</span></div>
    <div class="grid"><div class="field"><label>Arquivo</label><input type="file" id="arq" accept=".pdf,.png,.jpg,.jpeg"></div><div class="field"><label>Data da coleta</label><input type="date" id="arqdata"></div></div>
    <div class="row"><button class="primary" onclick="importar()">Importar</button>
    <button onclick="novaColeta()">+ Nova coleta digitada</button></div>
    <div class="muted" style="margin-top:8px">PDF do laboratório é <b>transcrito automaticamente</b> (a data da coleta é lida do laudo). Foto, PDF escaneado e laudo de imagem não são lidos. Confira os valores com o original antes de validar.</div></div>
    ${resultadoImport()}
    <div class="grid2"><div class="lista"><div class="card-title">Coletas (${cs.length})</div>`;
  h += cs.map(c => { const conf = c.marcadores.filter(k => k.conferido).length; return `<div class="it ${S.sel === c.id ? 'sel' : ''}" onclick="selecionar('${esc(c.id)}')"><b>${fmtData(c.data)}</b> · ${esc(c.tipo)}<br>
    <span class="badge ${c.status === 'validado' ? 'ok' : 'pend'}">${c.status}</span> <span class="badge">${c.marcadores.length} itens</span> <span class="badge">${conf} conferidos</span> ${c.marcadores.some(fora) ? '<span class="badge alto">' + c.marcadores.filter(fora).length + ' fora</span>' : ''}</div>`; }).join('') || '<div class="muted">Nenhuma coleta.</div>';
  $('#tela').innerHTML = h + '</div><div id="detalhe"></div></div>'; detalhe();
}
function selecionar(id) { S.sel = id; exames(); }
function importar() { acao(async () => {
  const f = $('#arq').files[0], d = $('#arqdata').value; if (!f) throw new Error('Escolha um arquivo');
  S.importado = { p: S.p, status: 'lendo', arquivo: f.name }; exames();
  try { const r = await api('POST', '/api/importar?nome=' + encodeURIComponent(f.name) + (d ? '&data=' + d : ''), await f.arrayBuffer(), true); await concluirImport(r); }
  catch (e) { S.importado = { p: S.p, status: 'falha', arquivo: f.name, motivo: e.message }; exames(); aviso('Falha na importação: ' + e.message, true); } }); }
function transcrever(id) { acao(async () => { await concluirImport(await api('POST', '/api/exames/transcrever?id=' + encodeURIComponent(id))); }); }
async function concluirImport(r) {
  S.importado = { p: S.p, ...r }; await carregar(); S.sel = r.id; exames();
  if (r.status === 'falha') aviso('Falha na transcrição: ' + r.motivo, true);
  else if (r.status === 'duplicado') aviso('Este arquivo já tinha sido importado.');
  else aviso(`Sucesso: ${r.total} resultados transcritos.`);
}
function resultadoImport() {
  const r = S.importado; if (!r || r.p !== S.p) return '';
  const dt = r.data ? fmtData(r.data) : '', av = (r.avisos || []).map(a => `<div>• ${esc(a)}</div>`).join('');
  const T = { lendo: ['info', '⏳ Lendo o arquivo…', ''],
    ok: ['ok', `✓ Importação com sucesso: ${r.total} resultados transcritos (coleta de ${dt})`, ''],
    parcial: ['atencao', `⚠ Importado com ressalvas: ${r.total} resultados transcritos (coleta de ${dt})`, ''],
    duplicado: ['atencao', `⚠ Este arquivo já estava importado (coleta de ${dt}, ${r.total} resultados). Nada foi duplicado.`, ''],
    falha: ['erro', '✕ Falha: nenhum valor foi transcrito', `<div>${esc(r.motivo || '')}</div>${r.id ? '<div>O arquivo foi guardado; você pode digitar os valores na coleta criada.</div>' : ''}`] }[r.status];
  const fr = r.fora ? `<div><b>${r.fora.length} fora da referência${r.fora.length ? ':' : '.'}</b> ${esc(r.fora.join(' · '))}</div>` : '';
  const conf = r.status === 'ok' || r.status === 'parcial' ? '<div>Confira com o original e clique em <b>Validar coleta</b>.</div>' : '';
  return `<div class="resimp ${T[0]}" role="status"><b>${T[1]}</b>${r.arquivo ? `<div class="muted">${esc(r.arquivo)}</div>` : ''}${T[2]}${fr}${av}${conf}</div>`;
}
function novaColeta() { const d = prompt('Data da coleta (AAAA-MM-DD):', hojeISO()); if (!d) return; const t = prompt('Tipo (ex.: laboratorio, ultrassom, mapa):', 'laboratorio') || 'laboratorio';
  acao(async () => { const id = d + '_' + t.toLowerCase().replace(/[^a-z0-9]+/g, '-'); await api('PUT', '/api/exames/coleta', { id, data: d, tipo: t, status: 'pendente', origem: null, marcadores: [] }); await carregar(); S.sel = id; exames(); }); }
function reimportar() { acao(async () => { const r = await api('POST', '/api/exames/reimportar'); await carregar(); exames(); aviso(`Transcrições: ${r.novas} novas, ${r.atualizadas} atualizadas, ${r.puladas_validadas} validadas preservadas`); }); }
const coletaSel = () => S.exames.coletas.find(c => c.id === S.sel);
function detalhe() {
  const c = coletaSel(), el = $('#detalhe'); if (!c) { el.innerHTML = '<div class="card"><span class="muted">Selecione uma coleta para conferir os valores com o original.</span></div>'; return; }
  let h = `<div class="card"><div class="card-title">${fmtData(c.data)} · ${esc(c.tipo)} <span class="badge ${c.status === 'validado' ? 'ok' : 'pend'}">${c.status}</span></div>
    <div class="row" style="margin:0 0 12px"><label class="muted"><input type="checkbox" onchange="S.soAlt=this.checked;detalhe()" ${S.soAlt ? 'checked' : ''}> só fora da referência</label>
    ${c.origem ? `<a class="muted" target="_blank" href="${urlArq(c.origem)}">abrir original ↗</a>` : ''}</div>`;
  if (!c.marcadores.length) h += `<div class="aviso">Coleta sem marcadores. ${/\.pdf$/i.test(c.origem || '') ? `<button class="sm primary" onclick="transcrever('${esc(c.id)}')">Transcrever automaticamente</button> ou d` : 'D'}igite abaixo (comece a escrever o nome e escolha no catálogo) ou cole uma tabela.</div>`;
  h += '<div style="overflow-x:auto"><table><tr><th>✓</th><th>Marcador</th><th>Valor</th><th>Unidade</th><th>Referência</th><th>Flag</th><th></th></tr>'; let g = null;
  c.marcadores.forEach((k, i) => { if (S.soAlt && !fora(k)) return; if (k.grupo !== g) { g = k.grupo; h += `<tr class="grp"><td colspan="7">${esc(g || '(sem grupo)')}</td></tr>`; }
    h += `<tr class="${fora(k) ? 'fora' : ''}"><td><input type="checkbox" ${k.conferido ? 'checked' : ''} onchange="mk(${i},'conferido',this.checked)"></td>
    <td><input list="catalogo" value="${esc(k.nome)}" onchange="mk(${i},'nome',this.value);preencher(${i})"></td><td style="width:110px"><input value="${esc(k.valor)}" onchange="mk(${i},'valor',this.value)"></td>
    <td style="width:90px"><input value="${esc(k.unidade)}" onchange="mk(${i},'unidade',this.value)"></td><td style="width:140px"><input value="${esc(k.ref)}" onchange="mk(${i},'ref',this.value)"></td>
    <td style="width:130px"><input value="${esc(k.flag)}" onchange="mk(${i},'flag',this.value)"></td><td><button class="sm" onclick="rm(${i})">✕</button></td></tr>`; });
  h += `</table></div><div class="row"><button class="sm" onclick="add()">+ marcador</button><button class="sm" onclick="todos(true)">marcar todos conferidos</button></div>
    <div class="field" style="margin-top:14px"><label>Colar tabela (linhas "Marcador; valor; unidade; referência" ou linhas de tabela markdown)</label><textarea id="cola" placeholder="Hemoglobina; 16,3; g/dL; 13,3 a 16,5"></textarea></div>
    <div class="row"><button class="sm" onclick="colar()">Adicionar linhas coladas</button></div>
    <div class="row" style="margin-top:18px"><button class="primary" onclick="salvar(false)">Salvar</button><button class="primary" onclick="salvar(true)" ${c.status === 'validado' ? 'disabled' : ''}>Validar coleta</button>
    ${c.status === 'validado' ? '<button onclick="reabrir()">Reabrir para edição</button>' : ''}<button class="danger" onclick="excluir()">Excluir coleta</button></div>
    <div class="muted" style="margin-top:8px">Validar exige todos os itens conferidos contra o original. A flag é calculada pela referência quando fica em branco. Referências do catálogo são gerais: prevalece a do seu laudo.</div></div>`;
  if (c.origem && /\.pdf$/i.test(c.origem)) h += `<div class="card"><div class="card-title">Original (confira lado a lado)</div><iframe src="${urlArq(c.origem)}"></iframe></div><details class="card"><summary onclick="textoExtraido('${esc(c.origem)}')">Texto extraído do PDF</summary><pre class="txt" id="txtext">carregando…</pre></details>`;
  else if (c.origem) h += `<div class="card"><img style="max-width:100%" src="${urlArq(c.origem)}"></div>`;
  el.innerHTML = h;
}
function textoExtraido(o) { acao(async () => { const r = await api('GET', '/api/texto-extraido?origem=' + encodeURIComponent(o)); $('#txtext').textContent = r.existe ? r.texto : 'Texto não extraído (pdftotext indisponível ou PDF escaneado).'; }); }
function mk(i, campo, v) { S.sujo = true; const c = coletaSel(); c.marcadores[i][campo] = v; if (campo === 'valor' || campo === 'ref') c.marcadores[i].flag = ''; if (c.status === 'validado') c.status = 'pendente'; }
function preencher(i) { const k = coletaSel().marcadores[i], e = (window.CATALOGO || []).find(x => norm(x[0]) === norm(k.nome)); if (!e) return; const f = sexoP() === 'F' && e[3] ? e[3] : e[2]; if (!k.unidade) k.unidade = e[1]; if (!k.ref) k.ref = f; detalhe(); }
function rm(i) { S.sujo = true; coletaSel().marcadores.splice(i, 1); detalhe(); }
function add() { S.sujo = true; const c = coletaSel(); c.marcadores.push({ grupo: c.marcadores.length ? c.marcadores[c.marcadores.length - 1].grupo : '', nome: '', valor: '', unidade: '', ref: '', flag: '', conferido: false }); detalhe(); }
function todos(v) { S.sujo = true; coletaSel().marcadores.forEach(k => k.conferido = v); detalhe(); }
function colar() { S.sujo = true; const c = coletaSel(); let n = 0;
  for (const l of $('#cola').value.split(/\r?\n/)) { if (!l.trim() || /^[\s|:-]+$/.test(l)) continue;
    const p = (l.includes('|') ? l.trim().replace(/^\||\|$/g, '').split('|') : l.split(/;|\t/)).map(x => x.trim()); if (p.length < 2) continue;
    c.marcadores.push({ grupo: 'Digitado', nome: p[0], valor: p[1] || '', unidade: p[2] || '', ref: p[3] || '', flag: (p[4] || '').toLowerCase(), conferido: false }); n++; }
  c.marcadores.forEach((k, i) => { if (k.grupo === 'Digitado' && (!k.unidade || !k.ref)) { const e = (window.CATALOGO || []).find(x => norm(x[0]) === norm(k.nome)); if (e) { k.unidade = k.unidade || e[1]; k.ref = k.ref || (sexoP() === 'F' && e[3] ? e[3] : e[2]); } } });
  detalhe(); aviso(n + ' linha(s) adicionada(s). Salve para gravar.'); }
function salvar(validar) { acao(async () => { const c = coletaSel();
  if (validar) { const f = c.marcadores.filter(k => !k.conferido).length; if (f) throw new Error(f + ' item(ns) sem conferência. Marque todos depois de comparar com o original.'); if (!c.marcadores.length) throw new Error('Coleta vazia'); c.status = 'validado'; if (c.origem && !confirm('Ao validar, o arquivo original é apagado deste app e não dá mais para conferir. Guarde sua cópia do PDF. Validar?')) { c.status = 'pendente'; return; } }
  await api('PUT', '/api/exames/coleta', c); S.sujo = false; await carregar(); exames(); aviso(validar ? 'Coleta validada' : 'Salvo'); }); }
function reabrir() { coletaSel().status = 'pendente'; salvar(false); }
function excluir() { const c = coletaSel(); if (!confirm('Excluir a coleta ' + c.id + ' do app? (o arquivo guardado no app também é apagado)')) return; acao(async () => { await api('DELETE', '/api/exames/coleta?id=' + encodeURIComponent(c.id)); S.sel = null; await carregar(); exames(); }); }

// ---------- evolução ----------
// mini gráfico (sparkline) com faixa de referência
function mini(c) {
  const W = 190, H = 58, m = { l: 6, r: 6, t: 8, b: 8 }, pts = c.pts, f = c.faixa;
  const ts = pts.map(p => new Date(p.x).getTime()); let x0 = Math.min(...ts), x1 = Math.max(...ts); if (x0 === x1) { x0 -= 864e5 * 15; x1 += 864e5 * 15; }
  const ys = pts.map(p => p.y); if (f) f.forEach(v => v != null && ys.push(v)); let y0 = Math.min(...ys), y1 = Math.max(...ys); if (y0 === y1) { y0 -= 1; y1 += 1; }
  const X = (t) => m.l + (t - x0) / (x1 - x0) * (W - m.l - m.r), Y = (v) => H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${esc(c.rot)}">`;
  if (f) { const a = f[0] ?? y0, b = f[1] ?? y1; s += `<rect x="0" y="${Y(Math.min(b, y1))}" width="${W}" height="${Math.max(1, Y(Math.max(a, y0)) - Y(Math.min(b, y1)))}" fill="rgba(46,125,50,.14)"/>`; }
  (f || []).forEach(v => { if (v != null) s += `<line x1="0" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="#C62828" stroke-width="1" stroke-dasharray="4 3"/>`; });
  if (pts.length > 1) s += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + X(new Date(p.x).getTime()) + ' ' + Y(p.y)).join(' ')}" fill="none" stroke="#1F6F4A" stroke-width="2"/>`;
  pts.forEach((p, i) => { s += `<circle cx="${X(new Date(p.x).getTime())}" cy="${Y(p.y)}" r="${i === pts.length - 1 ? 4 : 2.6}" fill="${p.fora ? '#C62828' : '#1F6F4A'}"/>`; });
  return s + '</svg>';
}
function cartaoMini(c) {
  const z = c.ultimo, cor = { melhorou: 'var(--verde)', piorou: 'var(--verm)', estavel: 'var(--muted)', unico: 'var(--muted)' }[c.status];
  const seta = c.status === 'unico' ? '' : (c.delta > 0 ? '▲' : c.delta < 0 ? '▼' : '■');
  const rot = { melhorou: 'melhorou', piorou: 'piorou', estavel: 'estável', unico: '1 registro' }[c.status];
  const fm = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
  return `<div class="tile" style="cursor:pointer" onclick="abrirMini('${c.grupo === 'Medições corporais' ? 'med' : c.grupo.startsWith('Apple') ? 'ap' : 'ex'}','${c.id}')" title="${esc(c.texto)}">
    <div class="l">${esc(c.rot)}</div>${mini(c)}
    <div class="n" style="${c.fora ? 'color:var(--verm)' : ''}">${fm(z.y)} <span class="muted">${esc(c.un || '')}</span></div>
    <div class="d" style="color:${cor}">${seta} ${rot}${c.status !== 'unico' ? ' (' + (c.delta >= 0 ? '+' : '−') + fm(Math.abs(c.delta)) + ')' : ''}${c.fora ? ' · fora da referência' : ''}</div></div>`;
}
function abrirMini(tipo, id) {
  if (tipo === 'med') { S.metrica = ({ peso: 'peso', cintura: 'cintura', imc: 'imc', gordura: 'gordura', mm: 'mm', visc: 'visc', pas: 'pas', pad: 'pad', fc: 'fc', sono: 'sono' })[id] || 'peso'; ir('medicoes'); return; }
  if (tipo === 'ap') { ir('apple'); return; }
  const c = Regras.tendencias(S.exames.coletas, S.medicoes, S.estado.perfil || {}).cartoes.find(x => x.id === id); if (!c || !c.chave) return;
  S.marcador = c.chave; evolucao(); document.querySelector('#detalheEvo').scrollIntoView({ behavior: 'smooth' });
}
// amplia o mini gráfico de um insight (histórico completo); fecha com Esc, no botão ou clicando fora
function ampliar(n) {
  const g = S.graficos[n]; if (!g) return;
  const d = document.createElement('dialog'); d.className = 'amp';
  d.innerHTML = `<div class="card-title">${esc(g.rot)}${g.un ? ' (' + esc(g.un) + ')' : ''}<button class="sm">Fechar</button></div>${grafico(g.pts, { faixa: g.faixa })}<div class="muted">Todos os ${g.pts.length} registros · linha vermelha = mínimo/máximo do laudo · faixa verde = referência · ponto vermelho = fora</div>${textoRef(g)}`;
  d.querySelector('button').onclick = () => d.close();
  d.onclick = (e) => { if (e.target === d) d.close(); };
  d.onclose = () => d.remove();
  document.body.appendChild(d); d.showModal();
}
// mínimo/máximo da referência do último laudo, com o texto original para não perder ressalvas
function textoRef(g) {
  if (!g || !g.ref) return '';
  const f = g.faixa || [], n = (v) => String(v).replace('.', ','), lim = [f[0] != null ? 'mínimo ' + n(f[0]) : '', f[1] != null ? 'máximo ' + n(f[1]) : ''].filter(Boolean).join(' · ');
  return `<p class="muted"><b>Referência:</b> ${lim ? esc(lim + (g.un ? ' ' + g.un : '')) + ' — ' : ''}laudo: ${esc(g.ref)}</p>`;
}
const ICONE = { melhora: ['▲', 'var(--verde)', 'Melhorou'], piora: ['▼', 'var(--verm)', 'Piorou'], atencao: ['●', 'var(--amar)', 'Atenção'], info: ['ℹ', 'var(--muted)', 'Informação'] };
function evolucao() {
  const t = Regras.tendencias(S.exames.coletas, S.medicoes, S.estado.perfil || {}, undefined, S.apple);
  S.graficos = [];
  let top = '<div class="card"><div class="card-title">Insights<span class="muted">leitura automática das tendências (regras, não diagnóstico)</span></div>';
  const alertas = t.insights.filter(i => i.tipo !== 'melhora').slice(0, 8), boas = t.insights.filter(i => i.tipo === 'melhora').slice(0, 5);
  top += t.insights.length ? alertas.concat(boas).map(i => { const [ic, cor, rot] = ICONE[i.tipo] || ICONE.info;
    const n = S.graficos.push(i.g) - 1, ult = i.g && i.g.pts.slice(-5);
    const gr = ult && ult.length > 1 ? `<button type="button" class="ins-g" onclick="ampliar(${n})" title="Ampliar gráfico">${mini({ rot: i.g.rot, pts: ult, faixa: i.g.faixa })}<span class="muted">${ult.length === i.g.pts.length ? ult.length + ' registros' : 'últimos 5 de ' + i.g.pts.length} · ampliar</span></button>` : '';
    return `<div class="achado ins ${i.tipo === 'melhora' ? 'verde' : i.tipo === 'piora' ? 'vermelho' : i.tipo === 'atencao' ? 'amarelo' : 'info'}"><div class="ins-t"><b style="color:${cor}">${ic} ${esc(i.titulo)}</b><p>${esc(i.texto)}</p>${textoRef(i.g)}</div>${gr}</div>`; }).join('')
    : '<span class="muted">Sem dados suficientes: importe exames e registre medições.</span>';
  top += '</div>';
  // o que já tem gráfico ao lado de um insight não se repete embaixo
  const chave = (g) => g.rot + '|' + g.pts.map(p => p.y).join(';'), acima = new Set(S.graficos.filter(g => g && g.pts.length > 1).map(chave)), resto = t.cartoes.filter(c => !acima.has(chave(c))); // rótulo + valores: mesma série de fontes diferentes não se confunde
  const grupos = [...new Set(resto.map(c => c.grupo))];
  top += '<div class="card"><div class="card-title">Principais pontos em mini gráficos<span class="muted">clique para abrir o gráfico completo · ponto vermelho = fora da referência · faixa verde = referência</span></div>' +
    (grupos.map(g => `<details open><summary>${esc(g)}</summary><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(210px,1fr))">${resto.filter(c => c.grupo === g).map(cartaoMini).join('')}</div></details>`).join('') || `<span class="muted">${t.cartoes.length ? 'Todos os pontos acompanhados já aparecem acima.' : 'Sem marcadores acompanhados ainda.'}</span>`) + '</div>';
  $('#tela').innerHTML = top + evolucaoDetalhe();
}
function evolucaoDetalhe() {
  const se = serie(), lista = [...se.entries()].filter(([, e]) => e.pts.some(p => p.n != null)).sort((a, b) => a[1].nome.localeCompare(b[1].nome));
  if (!S.marcador || !se.has(S.marcador)) { const u = ultimo(se, 'Hemoglobina glicada (A1c)'); S.marcador = u ? norm(u.e.nome) : (lista[0] || [])[0]; }
  const e = se.get(S.marcador);
  let h = `<div class="card" id="detalheEvo"><div class="card-title">Gráfico completo por marcador</div><div class="field"><label>Marcador</label><select onchange="S.marcador=this.value;evolucao()">${lista.map(([id, x]) => `<option value="${esc(id)}" ${id === S.marcador ? 'selected' : ''}>${esc(x.nome)} (${x.pts.length})</option>`).join('')}</select></div>`;
  if (e) { const pts = e.pts.filter(p => p.n != null).map(p => ({ x: p.data, y: p.n, fora: fora({ flag: p.flag }) }));
    h += `<div style="margin-top:14px">${grafico(pts, { faixa: faixa(e.pts[e.pts.length - 1].ref) })}</div><div class="muted">Unidade: ${esc(e.un)} · referência do laudo: ${esc(e.pts[e.pts.length - 1].ref) || '—'} · faixa verde = referência · ponto vermelho = fora</div>
    <table style="margin-top:12px"><tr><th>Data</th><th>Valor</th><th>Flag</th><th>Coleta</th></tr>${e.pts.map(p => `<tr><td>${fmtData(p.data)}</td><td>${esc(p.valor)}</td><td>${esc(p.flag)}</td><td class="muted">${esc(p.coleta)}</td></tr>`).join('')}</table>`; }
  return h + '</div>';
}

// ---------- perfil ----------
function perfil() {
  const p = S.estado.perfil || {}, vis = CAMPOS.filter(c => Regras.campoAplica(c, p)), prench = vis.filter(c => String(p[c.k] || '').trim()).length; let g = '', h = '';
  for (const c of vis) { if (c.g !== g) { if (g) h += '</div>'; g = c.g; h += `<div class="card-title" style="margin-top:18px">${esc(g)}</div><div class="grid">`; }
    const v = esc(p[c.k] || ''), larga = c.tipo === 'area' || c.larga ? 'style="grid-column:span 2"' : '';
    h += `<div class="field" ${larga}><label>${esc(c.t)}</label>${c.tipo === 'area' ? `<textarea id="p_${c.k}">${v}</textarea>` : c.tipo === 'select' ? `<select id="p_${c.k}" ${c.k === 'sexo' ? 'onchange="trocouSexo()"' : ''}>${c.op.map(o => `<option ${o === (p[c.k] || '') ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : `<input id="p_${c.k}" ${c.tipo === 'date' ? 'type="date"' : ''} value="${v}">`}</div>`; }
  $('#tela').innerHTML = `<div class="card"><div class="card-title">Perfil de ${esc(S.estado.pessoa.nome)} — ${prench}/${vis.length} campos<span class="muted">grava também em perfil\\ para os agentes lerem</span></div>
    <div class="aviso">Sem estes dados a reavaliação não calcula risco com segurança. Os mais importantes: medicações, doenças, histórico familiar, peso e altura, sono/ronco. ${sexoP() ? '' : 'Escolha o <b>sexo</b> para liberar as perguntas de saúde do homem ou da mulher e gestação.'}</div>${h}</div><div class="row"><button class="primary" onclick="salvarPerfil()">Salvar perfil</button></div></div>`;
}
function coletarPerfil() { const p = { ...(S.estado.perfil || {}) }; CAMPOS.forEach(c => { const el = $('#p_' + c.k); if (el) p[c.k] = el.value; }); return p; }
function trocouSexo() { S.estado.perfil = coletarPerfil(); perfil(); }
function salvarPerfil() { acao(async () => { await api('PUT', '/api/perfil', coletarPerfil()); await carregar(); perfil(); aviso('Perfil salvo'); }); }

// ---------- medições ----------
const MET = [['peso', 'Peso (kg)', (m) => numero((m.an || {}).peso)], ['imc', 'IMC', (m, d) => d.imc], ['cintura', 'Cintura (cm)', (m) => numero((m.an || {}).cintura)], ['rcq', 'Cintura/quadril', (m, d) => d.rcq], ['rce', 'Cintura/altura', (m, d) => d.rce],
  ['gordura', 'Gordura corporal (%)', (m, d) => d.gordura_pct], ['mm', 'Massa magra (kg)', (m, d) => d.massa_magra], ['musc', 'Músculo esquelético (kg)', (m) => numero((m.bio || {}).musculo_esq)], ['visc', 'Gordura visceral (nível)', (m) => numero((m.bio || {}).visceral)],
  ['pas', 'Pressão sistólica', (m) => numero((m.vit || {}).pas)], ['pad', 'Pressão diastólica', (m) => numero((m.vit || {}).pad)], ['fc', 'FC de repouso', (m) => numero((m.vit || {}).fc)], ['glic', 'Glicemia em jejum', (m) => numero((m.vit || {}).glic_jejum)],
  ['sono', 'Sono (h)', (m) => numero((m.bem || {}).sono_h)], ['vo2', 'VO₂máx estimado', (m, d) => d.vo2_rockport ?? d.vo2_cooper]];
function rascunhoMed() { const m = { data: $('#m_data').value, an: {}, dobras: {}, vit: {}, bio: {}, teste: {}, bem: {} };
  for (const s of MED_SECOES) for (const [k] of s.campos) { const el = $(`#m_${s.id}_${k}`); if (el && el.value.trim() !== '') m[s.id][k] = el.value.trim(); } return m; }
function previa() { const m = rascunhoMed(), d = Regras.derivados(m, S.estado.perfil || {}, hojeISO()), t = [];
  if (d.imc) t.push(`IMC <b>${d.imc}</b> (${d.imc_classe})`); if (d.rcq) t.push(`Cintura/quadril <b>${d.rcq}</b>`); if (d.rce) t.push(`Cintura/altura <b>${d.rce}</b>`);
  if (d.gordura_pct != null) t.push(`Gordura <b>${d.gordura_pct}%</b> (${m.bio.gordura_pct ? 'bioimpedância' : d.gordura_dobras_metodo}), massa gorda ${d.massa_gorda} kg, massa magra ${d.massa_magra} kg`);
  if (d.pa_classe) t.push(`Pressão: <b>${d.pa_classe}</b>, PAM ${d.pam}`); if (d.tmb_estimada) t.push(`TMB estimada (Mifflin) ${d.tmb_estimada} kcal`); if (d.vo2_rockport) t.push(`VO₂máx (Rockport) ${d.vo2_rockport}`); if (d.vo2_cooper) t.push(`VO₂máx (Cooper) ${d.vo2_cooper}`);
  const el = $('#previa'); if (el) el.innerHTML = t.length ? t.join('<br>') : '<span class="muted">Preencha peso e altura (ou cintura e quadril, dobras, pressão…) para ver os cálculos.</span>'; }
function medicoes() {
  const ed = S.editMed ? S.medicoes.find(x => x.id === S.editMed) : null, ls = [...S.medicoes].sort((a, b) => (b.data + (b.hora || '')).localeCompare(a.data + (a.hora || '')));
  const val = (s, k) => esc(ed ? ((ed[s] || {})[k] ?? '') : '');
  let h = `<div class="card"><div class="card-title">${ed ? 'Editando medição de ' + fmtData(ed.data) : 'Nova medição'}<span class="muted">preencha só o que medir; tudo é opcional</span></div>
    <div class="grid"><div class="field"><label>Data</label><input type="date" id="m_data" value="${ed ? ed.data : hojeISO()}"></div><div class="field"><label>Hora</label><input type="time" id="m_hora" value="${ed ? ed.hora || '' : ''}"></div>
    <div class="field"><label>Condição</label><select id="m_ctx">${['', 'jejum, ao acordar', 'após refeição', 'após treino', 'hidratado', 'outro'].map(o => `<option ${ed && ed.ctx === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div></div>`;
  MED_SECOES.forEach((s, si) => { h += `<details ${si < 1 || (ed && ed[s.id] && Object.keys(ed[s.id]).length) ? 'open' : ''}><summary>${esc(s.nome)}</summary><div class="grid">${s.campos.map(([k, t, un, dica, tipo]) => `<div class="field"><label>${esc(t)}${un ? ' (' + un + ')' : ''}</label><input id="m_${s.id}_${k}" ${tipo === 'texto' ? '' : 'inputmode="decimal"'} oninput="previa()" value="${val(s.id, k)}">${dica ? `<div class="dica">${esc(dica)}</div>` : ''}</div>`).join('')}</div></details>`; });
  h += `<div class="field" style="margin-top:8px"><label>Observação</label><input id="m_nota" value="${esc(ed ? ed.nota || '' : '')}"></div>
    <div class="deriv" id="previa" style="margin-top:12px"></div>
    <div class="row"><button class="primary" onclick="salvarMed()">${ed ? 'Salvar alterações' : 'Registrar medição'}</button>${ed ? '<button onclick="S.editMed=null;medicoes()">Cancelar edição</button>' : ''}</div>
    <div class="muted" style="margin-top:8px">Dicas: meça sempre no mesmo horário e nas mesmas condições. Bioimpedância varia com hidratação, refeição e exercício. Dobras cutâneas em quem tem obesidade têm precisão limitada. Testes de aptidão só com liberação médica.</div></div>`;
  const pts = MET.find(x => x[0] === S.metrica), serieM = ls.slice().reverse().map(m => ({ x: m.data, y: pts[2](m, Regras.derivados(m, S.estado.perfil || {}, m.data)) })).filter(p => p.y != null);
  h += `<div class="card"><div class="card-title">Evolução<select style="width:auto" onchange="S.metrica=this.value;medicoes()">${MET.map(x => `<option value="${x[0]}" ${x[0] === S.metrica ? 'selected' : ''}>${x[1]}</option>`).join('')}</select></div>${grafico(serieM)}</div>`;
  h += `<div class="card"><div class="card-title">Histórico (${ls.length})</div><div style="overflow-x:auto"><table><tr><th>Data</th><th>Peso</th><th>Cintura</th><th>IMC</th><th>% gord.</th><th>M. magra</th><th>Pressão</th><th>FC</th><th></th></tr>${ls.map(m => { const d = Regras.derivados(m, S.estado.perfil || {}, m.data);
    return `<tr><td>${fmtData(m.data)}${m.hora ? ' ' + m.hora : ''}</td><td>${esc((m.an || {}).peso || '')}</td><td>${esc((m.an || {}).cintura || '')}</td><td>${d.imc ?? ''}</td><td>${d.gordura_pct ?? ''}</td><td>${d.massa_magra ?? ''}</td><td>${(m.vit || {}).pas ? esc(m.vit.pas + '/' + (m.vit.pad || '')) : ''}</td><td>${esc((m.vit || {}).fc || '')}</td>
    <td><button class="sm" onclick="S.editMed='${m.id}';medicoes();scrollTo(0,0)">editar</button> <button class="sm" onclick="delMed('${m.id}')">✕</button></td></tr>`; }).join('') || '<tr><td colspan="9" class="muted">Sem medições.</td></tr>'}</table></div></div>`;
  $('#tela').innerHTML = h; previa();
}
function salvarMed() { acao(async () => { const m = rascunhoMed(); if (!m.data) throw new Error('Informe a data');
  if (!MED_SECOES.some(s => Object.keys(m[s.id]).length) && !$('#m_nota').value.trim()) throw new Error('Preencha ao menos uma medida');
  m.hora = $('#m_hora').value; m.ctx = $('#m_ctx').value; m.nota = $('#m_nota').value; m.id = S.editMed || Date.now().toString(36);
  const i = S.medicoes.findIndex(x => x.id === m.id); if (i >= 0) S.medicoes[i] = m; else S.medicoes.push(m);
  await api('PUT', '/api/medicoes', S.medicoes); S.editMed = null; medicoes(); aviso('Medição salva'); }); }
function delMed(id) { if (!confirm('Excluir esta medição?')) return; acao(async () => { S.medicoes = S.medicoes.filter(x => x.id !== id); await api('PUT', '/api/medicoes', S.medicoes); medicoes(); }); }

// ---------- relatórios / plano ----------
async function verMd(pasta, nome, alvo) { const r = await api('GET', '/api/texto?p=' + encodeURIComponent(pasta + '/' + nome)); $(alvo).innerHTML = `<div class="card md">${md(r.texto)}</div>`; }
function relatorios() {
  const l = S.estado.relatorios;
  $('#tela').innerHTML = `<div class="grid2"><div class="lista"><div class="card-title">Relatórios (${l.length})</div>${l.map(x => `<div class="it ${S.relSel === x.nome ? 'sel' : ''}" onclick="S.relSel='${x.nome}';relatorios()">${esc(x.nome.replace('.md', ''))}</div>`).join('') || '<div class="muted">Nenhum relatório ainda. Use Reavaliar.</div>'}</div><div id="rel"><div class="card muted">Escolha um relatório.</div></div></div>`;
  if (S.relSel) { const x = l.find(y => y.nome === S.relSel); if (x) acao(() => verMd(x.pasta, x.nome, '#rel')); }
}
function plano() {
  const sm = S.estado.semaforo, av = S.estado.avaliacao;
  let h = sm.cor === 'vermelho' ? `<div class="sem vermelho"><div class="luz"></div><div><b>Treino e dieta bloqueados pelo semáforo vermelho</b><div style="margin-top:6px;font-size:13px">${esc(sm.motivo)}<br>Os planos só devem ser montados depois da liberação médica.</div></div></div>` : '';
  if (av) h += `<div class="grid3" style="margin-bottom:16px">${['leve', 'intenso', 'dieta'].map(k => `<div class="lib ${av.liberacao[k].cor}"><div class="t">${{ leve: 'Atividade leve', intenso: 'Treino moderado/intenso', dieta: 'Dieta para emagrecer' }[k]}</div><div class="c">${av.liberacao[k].cor.toUpperCase()}</div><p>${esc(av.liberacao[k].texto)}</p></div>`).join('')}</div>`;
  const li = (t, arr) => `<div class="card"><div class="card-title">${t}</div>${arr.map(x => `<div class="it" style="padding:8px 12px;border:1px solid var(--border);border-radius:10px;margin-bottom:6px;cursor:pointer" onclick="acao(()=>verMd('${x.pasta}','${x.nome}','#planoVer'))">${esc(x.nome)}</div>`).join('') || '<span class="muted">Nenhum plano ainda. O administrador monta os planos com os agentes medicina-esportiva e nutricionista depois da liberação.</span>'}</div>`;
  $('#tela').innerHTML = h + `<div class="grid2" style="grid-template-columns:1fr 1fr">${li('Treino', S.estado.treino)}${li('Alimentação', S.estado.alimentacao)}</div><div id="planoVer"></div>`;
}

carregar().then(render).catch(e => { $('#tela').innerHTML = '<div class="card">Erro ao carregar: ' + esc(e.message) + '</div>'; });
