'use strict';
/* Aba Apple Saúde: importa o export do app Saúde (iPhone + Apple Watch), mostra o painel, cruza com a agenda e leva treinos/medidas para o app. */
const AP_COLS = [['passos', 'Passos'], ['fc_repouso', 'FC repouso'], ['hrv', 'HRV'], ['sono_h', 'Sono (h)'], ['spo2_min', 'SpO₂ mín'], ['kcal_ativa', 'Kcal ativa'], ['exercicio_min', 'Exerc. min'], ['vel_marcha_kmh', 'Marcha km/h'], ['peso', 'Peso'], ['pas', 'PA']];

function apple() {
  const a = S.apple, el = $('#tela');
  let h = `<div class="card"><div class="card-title">Apple Saúde (iPhone + Apple Watch)<span class="muted">${a ? 'dados importados em ' + new Date(a.importado_em).toLocaleDateString('pt-BR') : 'nenhum dado importado ainda'}</span></div>`;
  h += `<div class="aviso">🔒 <b>Privacidade:</b> o arquivo é lido <b>somente neste computador</b>. O app guarda apenas resumos diários, treinos e alertas do relógio; o arquivo original é descartado logo após a leitura.</div>`;
  if (!a || S.apFormulario) h += apForm(!!a);
  else h += `<div class="row" style="margin-top:0"><button onclick="S.apFormulario=true;apple()">⬆ Importar novo arquivo</button><button class="primary" onclick="reavaliarAgora()">Reavaliar com estes dados</button><button class="danger" onclick="apRemover()">Remover dados do Apple Saúde</button></div>`;
  h += '</div>';
  if (a) h += apPainel(a);
  el.innerHTML = h;
}
function apForm(tem) {
  return `<div class="grid2" style="grid-template-columns:1.1fr 1fr"><div><b>Como exportar no iPhone</b><ol style="margin:8px 0 0 18px;font-size:13px;line-height:1.7">
    <li>Abra o app <b>Saúde</b> e toque na sua <b>foto/inicial</b> (canto superior direito).</li><li>Role até o fim e toque em <b>Exportar todos os dados de saúde</b> → <b>Exportar</b>. Pode levar alguns minutos.</li>
    <li>Escolha <b>Salvar em Arquivos</b> (iCloud Drive) ou envie para você por e-mail / Google Drive.</li><li>No computador, baixe o arquivo <b>export.zip</b> e escolha-o aqui ao lado.</li></ol>
    <p class="muted" style="margin-top:8px">Dica: para o Apple Watch registrar suas aulas, inicie o treino "Pilates" no relógio ao começar. Assim a duração e a frequência cardíaca entram na Agenda automaticamente.</p></div>
    <div><div class="field"><label>Arquivo export.zip (ou export.xml)</label><input type="file" id="apArq" accept=".zip,.xml"></div>
    <div class="field" style="margin-top:10px"><label>Período a importar</label><select id="apDias"><option value="90">últimos 90 dias</option><option value="180" selected>últimos 180 dias</option><option value="365">último ano</option><option value="730">últimos 2 anos</option></select></div>
    <div class="row"><button class="primary" id="apBtn" onclick="apImportar()">Importar</button>${tem ? '<button onclick="S.apFormulario=false;apple()">Cancelar</button>' : ''}</div>
    <div class="muted" id="apMsg" style="margin-top:8px">Arquivos grandes (centenas de MB) podem levar alguns minutos.</div></div></div>`;
}
function apImportar() {
  const f = $('#apArq').files[0]; if (!f) { aviso('Escolha o arquivo export.zip', true); return; }
  const btn = $('#apBtn'), msg = $('#apMsg'); btn.disabled = true; msg.innerHTML = '⏳ Enviando e lendo o arquivo (' + (f.size / 1048576).toFixed(0) + ' MB)… não feche esta página.';
  acao(async () => { try { const r = await api('POST', '/api/apple/importar?dias=' + $('#apDias').value, f, true); await carregar(); S.apFormulario = false; apple();
      aviso(`Importado: ${r.resumo.dias_com_dados} dias com dados, ${r.treinos} treinos, ${r.campos} tipos de medida${r.eventos ? ', ' + r.eventos + ' alerta(s) do relógio' : ''}.`); }
    finally { btn.disabled = false; } });
}
function apRemover() { if (!confirm('Remover os dados do Apple Saúde deste app? (sem cópia de segurança: exporte a base antes se quiser guardar)')) return; acao(async () => { await api('DELETE', '/api/apple'); await carregar(); apple(); aviso('Dados removidos'); }); }

function apPainel(a) {
  const idade = Regras.idadeDe(S.estado.perfil || {}, hojeISO()), dias = Object.keys(a.dias).sort();
  const t = Regras.tendencias(S.exames.coletas, S.medicoes, S.estado.perfil || {}, hojeISO(), a), cards = t.cartoes.filter(c => c.grupo === 'Apple Saúde (relógio)');
  let h = `<div class="card"><div class="card-title">Resumo<span class="muted">${fmtData(a.periodo.ini)} a ${fmtData(a.periodo.fim)} · ${a.resumo.dias_com_dados} dias com dados · ${a.treinos.length} treinos · ${a.campos.length} tipos de medida</span></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(210px,1fr))">${cards.map(cartaoMini).join('') || '<span class="muted">Sem séries suficientes.</span>'}</div><div class="muted" style="margin-top:8px">Médias semanais (exercício em soma semanal). Clique para ver no gráfico completo em Evolução.</div></div>`;
  // alertas do relógio
  if (a.eventos.length) h += `<div class="card"><div class="card-title">Alertas emitidos pelo relógio</div>${a.eventos.slice(-12).reverse().map(e => `<div class="achado amarelo"><b>⚠ ${esc(e.tipo)}</b><p>${fmtData(e.data)} ${esc(e.hora)}. É um aviso do relógio, não um diagnóstico: leve à cardiologista.</p></div>`).join('')}</div>`;
  // cruzamentos
  const cz = Regras.cruzamentos({ apple: a, agenda: S.agenda, medicoes: S.medicoes });
  h += `<div class="card"><div class="card-title">Cruzamentos: relógio × agenda × exames<span class="muted">padrões nos seus dados</span></div>${cz.map(c => `<div class="achado ${c.r < 0 ? 'amarelo' : 'info'}"><b>${esc(c.titulo)}</b><p>${esc(c.texto)}</p></div>`).join('') || '<div class="muted">Ainda não há sessões suficientes na Agenda com dados do relógio para cruzar (a partir de ~6 sessões com sensações registradas). Quanto mais você registra, mais conexões aparecem.</div>'}</div>`;
  // treinos
  const ult = a.treinos.slice(-40).reverse();
  h += `<div class="card"><div class="card-title">Treinos registrados no relógio<span class="muted">${a.treinos.length} no período</span></div>
    <div style="overflow-x:auto"><table><tr><th></th><th>Data</th><th>Atividade</th><th>Min</th><th>FC média</th><th>FC máx</th><th>Kcal</th><th>Na Agenda</th></tr>${ult.map(w => { const z = idade && w.fc_media ? Regras.zonaFC(w.fc_media, idade) : null, na = (S.agenda || []).find(s => s.apple_id === w.id || (s.data === w.data && s.tipo === w.tipo && s.status !== 'faltei'));
      return `<tr><td><input type="checkbox" class="apw" value="${esc(w.id)}" ${!na && (w.tipo === 'pilates' || w.tipo === 'caminhada') ? 'checked' : ''}></td><td>${fmtData(w.data)} ${esc(w.hora)}</td><td>${esc(w.rotulo)}</td><td>${w.duracao ?? ''}</td><td>${w.fc_media ?? ''}${z ? ` <span class="badge ${z.pct >= 77 ? 'alto' : ''}" title="% da FC máxima estimada (220 − idade)">${z.pct}% · ${z.zona}</span>` : ''}</td><td>${w.fc_max ?? ''}</td><td>${w.kcal ?? ''}</td><td>${na ? '✓' : ''}</td></tr>`; }).join('') || '<tr><td colspan="8" class="muted">Nenhum treino no período. Inicie o treino "Pilates" no relógio para registrar.</td></tr>'}</table></div>
    <div class="row"><button class="primary" onclick="apParaAgenda()">Adicionar marcados à Agenda (sem duplicar)</button><span class="muted">Se já existir sessão do mesmo dia e tipo, ela é completada (duração, FC, calorias) em vez de duplicada.</span></div></div>`;
  // medidas para Medições
  const meds = dias.filter(d => ['peso', 'gordura_pct', 'massa_magra', 'cintura', 'pas'].some(c => a.dias[d][c] != null));
  h += `<div class="card"><div class="card-title">Peso, gordura corporal, cintura e pressão</div>${meds.length ? `<p style="font-size:13px">${meds.length} dia(s) com medidas (balança/aparelho conectado ao Saúde). <button class="sm primary" onclick="apParaMedicoes()">Importar para a aba Medições</button></p>` : '<p class="muted">Nenhuma medida de peso, gordura, cintura ou pressão veio do Saúde neste período. Registre manualmente na aba Medições ou conecte uma balança/aparelho de pressão ao app Saúde.</p>'}</div>`;
  // tabela diária
  const ultd = dias.slice(-14).reverse();
  h += `<details class="card"><summary>Dia a dia (últimos 14 dias com dados)</summary><div style="overflow-x:auto"><table><tr><th>Dia</th>${AP_COLS.map(c => `<th>${c[1]}</th>`).join('')}</tr>${ultd.map(d => { const x = a.dias[d]; return `<tr><td>${fmtData(d)}</td>${AP_COLS.map(([k]) => `<td>${k === 'pas' ? (x.pas ? x.pas + '/' + x.pad : '') : (x[k] ?? '')}</td>`).join('')}</tr>`; }).join('')}</table></div>
    <div class="muted" style="margin-top:8px">Campos importados: ${a.campos.map(esc).join(', ')}.</div></details>`;
  return h;
}

// ---------- pontes para a Agenda e as Medições (idempotentes) ----------
function apParaAgenda() {
  const ids = [...document.querySelectorAll('.apw:checked')].map(x => x.value), sel = S.apple.treinos.filter(w => ids.includes(w.id)); if (!sel.length) { aviso('Marque os treinos que deseja adicionar', true); return; }
  let novos = 0, comp = 0;
  for (const w of sel) { const nota = '⌚ Apple Watch' + (w.fc_media ? ': FC média ' + w.fc_media + (w.fc_max ? ', máx ' + w.fc_max : '') + ' bpm' : '') + (w.kcal ? ', ' + w.kcal + ' kcal' : '') + (w.dist_km ? ', ' + w.dist_km + ' km' : '') + '.';
    const ex = S.agenda.find(s => s.apple_id === w.id) || S.agenda.find(s => s.data === w.data && s.tipo === w.tipo && s.status !== 'faltei' && !s.apple_id);
    if (ex) { if (ex.apple_id === w.id) continue; ex.apple_id = w.id; ex.status = 'feita'; ex.hora = ex.hora || w.hora; ex.duracao = ex.duracao || (w.duracao != null ? String(w.duracao) : ''); ex.fc_media = w.fc_media; ex.fc_max = w.fc_max; ex.kcal = w.kcal; ex.notas = (ex.notas ? ex.notas + '\n' : '') + nota; comp++; }
    else { S.agenda.push({ id: w.id, apple_id: w.id, data: w.data, hora: w.hora, duracao: w.duracao != null ? String(w.duracao) : '', tipo: w.tipo, status: 'feita', energia_antes: '', energia_depois: '', dor_antes: '', dor_depois: '', esforco: '', sensacoes: [], notas: (w.tipo === 'outro' ? w.rotulo + '. ' : '') + nota, aprendizados: '', instrutor: '', fc_media: w.fc_media, fc_max: w.fc_max, kcal: w.kcal }); novos++; } }
  acao(async () => { await api('PUT', '/api/agenda', S.agenda); apple(); aviso(`Agenda: ${novos} nova(s) e ${comp} completada(s). Abra a Agenda para registrar como se sentiu.`); });
}
function apParaMedicoes() {
  let n = 0; for (const [d, x] of Object.entries(S.apple.dias)) { if (!['peso', 'gordura_pct', 'massa_magra', 'cintura', 'pas'].some(c => x[c] != null)) continue; const id = 'apple-' + d; let m = S.medicoes.find(y => y.id === id);
    const novo = !m; m = m || { id, data: d, hora: '', ctx: '', an: {}, dobras: {}, vit: {}, bio: {}, teste: {}, bem: {}, nota: 'Importado do Apple Saúde' };
    if (x.peso != null) m.an.peso = String(x.peso); if (x.cintura != null) m.an.cintura = String(x.cintura); if (x.gordura_pct != null) m.bio.gordura_pct = String(x.gordura_pct); if (x.massa_magra != null) m.bio.massa_magra = String(x.massa_magra);
    if (x.pas != null) { m.vit.pas = String(x.pas); m.vit.pad = String(x.pad); } if (x.fc_repouso != null) m.vit.fc = String(x.fc_repouso); if (x.sono_h != null) m.bem.sono_h = String(x.sono_h); if (x.passos != null) m.bem.passos = String(x.passos);
    if (novo) { S.medicoes.push(m); n++; } }
  if (!n) { aviso('Nada novo para importar (já está nas Medições)', true); return; }
  acao(async () => { await api('PUT', '/api/medicoes', S.medicoes); apple(); aviso(n + ' dia(s) importado(s) para Medições'); });
}
