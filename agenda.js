'use strict';
/* Aba Agenda: calendário de pilates/treinos/caminhadas, diário de sensações, evolução e exportação (.ics / Google Agenda). */
const AG_EMO = ['😫', '🙁', '😐', '🙂', '🤩'], AG_EMO_T = ['exausto', 'baixa', 'ok', 'boa', 'ótima'];
const AG_DOW = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'], AG_DOW_L = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const AG_MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const AG_ICON = { feita: '✓', planejada: '○', faltei: '×' };
const AG_CONQ = { primeira: '🌱', pil1: '🧘', pil4: '🔁', sem1: '✅', seq4: '🔥', ses10: '🏅', mes1: '📅', diario: '📝' };
const AG_RPE = (v) => v <= 0 ? 'repouso' : v <= 2 ? 'muito leve' : v <= 4 ? 'leve' : v <= 6 ? 'moderado' : v <= 8 ? 'intenso' : 'máximo';
const AG_CURTO = { pilates: 'Pilates', treino_a: 'Treino A', treino_b: 'Treino B', treino_c: 'Treino C', caminhada: 'Caminh.', outro: 'Outra' };
const agTipo = (t) => Regras.TIPOS_AGENDA[t] || Regras.TIPOS_AGENDA.outro;
const agDe = (d) => (S.agenda || []).filter(s => s.data === d).sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
function agIni() { S.agMes = S.agMes || hojeISO().slice(0, 7); S.agDia = S.agDia || hojeISO(); }

async function agSalvarTodos(msg) { await api('PUT', '/api/agenda', S.agenda); if (msg) aviso(msg); }

function agendaTela() {
  agIni(); const R = Regras.agendaResumo(S.agenda), nome = S.estado.pessoa.nome.split(' ')[0], h = new Date().getHours();
  const saud = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const frase = R.total === 0 ? 'Sua jornada começa na primeira sessão. Registre ou agende a semana.' : R.pilates === 1 && R.total === 1 ? 'Primeira aula registrada! 🎉 O começo é o passo mais importante.' : R.sequencia >= 2 ? `Você está há ${R.sequencia} semanas seguidas em movimento. Constância vence intensidade. 🔥` : 'Cada sessão conta. Escute o corpo e registre como se sentiu.';
  let t = `<div class="card hero"><div class="hero-top"><div><div class="hero-sa">${saud}, ${esc(nome)}</div><div class="hero-fr">${esc(frase)}</div></div>
    <div class="row" style="margin:0"><button class="primary" onclick="agNova(hojeISO(),'pilates','feita')">＋ Registrar aula de hoje</button><button onclick="agPainelSemana()">🗓 Agendar semana</button><button onclick="agIcs()" title="Abre no Google Agenda, Apple e Outlook">⬇ Exportar (.ics)</button></div></div>
    <div class="grid hero-stats"><div class="tile"><div class="l">Sessões feitas</div><div class="n">${R.total}</div></div><div class="tile"><div class="l">Aulas de pilates</div><div class="n">${R.pilates}</div></div>
    <div class="tile"><div class="l">Minutos em movimento</div><div class="n">${R.minutos}</div></div><div class="tile"><div class="l">Semanas seguidas</div><div class="n">${R.sequencia}</div><div class="d">2+ sessões por semana</div></div></div></div>
    <div class="agrid"><div id="agCal"></div><div id="agLado"></div></div><div id="agBaixo"></div>`;
  $('#tela').innerHTML = t; agCal(); agLado(); agBaixo(R);
}

function agCal() {
  const [ano, mes] = S.agMes.split('-').map(Number), ini = S.agMes + '-01', dow = new Date(ini + 'T12:00:00').getDay(), dm = new Date(ano, mes, 0).getDate(), n = Math.ceil((dow + dm) / 7) * 7, hoje = hojeISO();
  let g = `<div class="card"><div class="cal-top"><button class="sm" onclick="agMesMais(-1)">‹</button><b class="cal-mes">${AG_MESES[mes - 1]} de ${ano}</b><button class="sm" onclick="agMesMais(1)">›</button><button class="sm" onclick="agHoje()">hoje</button></div>
    <div class="cal">${AG_DOW.map(d => `<div class="cal-dow">${d}</div>`).join('')}`;
  for (let i = 0; i < n; i++) { const d = Regras.addDias(ini, i - dow), fora = d.slice(0, 7) !== S.agMes, ss = agDe(d);
    g += `<div class="dia ${fora ? 'fora' : ''} ${d === hoje ? 'hoje' : ''} ${d === S.agDia ? 'sel' : ''}" onclick="agDia('${d}')"><div class="num">${+d.slice(8)}</div>${ss.slice(0, 3).map(s => `<span class="chip ${s.status}" style="--c:${agTipo(s.tipo).cor}" title="${esc(agTipo(s.tipo).rot)}${s.hora ? ' · ' + esc(s.hora) : ''}">${AG_ICON[s.status]}${esc(AG_CURTO[s.tipo] || 'Outra')}</span>`).join('')}${ss.length > 3 ? `<span class="muted">+${ss.length - 3}</span>` : ''}</div>`; }
  $('#agCal').innerHTML = g + `</div><div class="leg"><span class="chip feita" style="--c:#7B5EA7">✓ feita</span><span class="chip planejada" style="--c:#7B5EA7">○ planejada</span><span class="chip faltei" style="--c:#7B5EA7">× não fui</span>${Object.entries(Regras.TIPOS_AGENDA).map(([k, v]) => `<span class="muted"><i class="bol" style="background:${v.cor}"></i>${v.rot}</span>`).join(' ')}</div></div>`;
}
function agMesMais(n) { const [a, m] = S.agMes.split('-').map(Number), d = new Date(a, m - 1 + n, 1); S.agMes = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); agCal(); }
function agHoje() { S.agMes = hojeISO().slice(0, 7); S.agDia = hojeISO(); S.agEdit = null; agCal(); agLado(); }
function agDia(d) { S.agDia = d; S.agEdit = null; S.agPainel = null; if (d.slice(0, 7) !== S.agMes) S.agMes = d.slice(0, 7); agCal(); agLado(); }

// ---------- painel lateral: dia selecionado, formulário ou agendar semana ----------
function agLado() {
  const el = $('#agLado'); if (!el) return;
  if (S.agEdit) { el.innerHTML = `<div class="card" id="agForm"></div>`; agRenderForm(); return; }
  if (S.agPainel === 'semana') { el.innerHTML = agHtmlSemana(); return; }
  const d = S.agDia, ss = agDe(d), dd = new Date(d + 'T12:00:00');
  let h = `<div class="card"><div class="card-title">${AG_DOW_L[dd.getDay()]}, ${d.split('-').reverse().join('/')}${d === hojeISO() ? ' · hoje' : ''}</div>`;
  h += ss.map(s => { const T = agTipo(s.tipo), sens = (s.sensacoes || []).map(k => (Regras.SENSACOES.find(x => x[0] === k) || [k, k])[1]);
    return `<div class="sess" style="--c:${T.cor}"><div class="sess-h"><b>${esc(T.rot)}</b> <span class="badge ${s.status === 'feita' ? 'ok' : s.status === 'faltei' ? 'baixo' : 'pend'}">${s.status === 'faltei' ? 'não fui' : s.status}</span><span class="muted">${s.hora ? esc(s.hora) : ''}${s.duracao ? ' · ' + esc(s.duracao) + ' min' : ''}</span></div>
    ${s.status === 'feita' ? `<div class="sess-d">${s.energia_antes ? `Energia antes ${AG_EMO[s.energia_antes - 1]} → depois ${s.energia_depois ? AG_EMO[s.energia_depois - 1] : '—'}<br>` : ''}${s.dor_antes !== undefined && s.dor_antes !== '' ? `Dor lombar ${esc(s.dor_antes)} → ${esc(s.dor_depois ?? '—')}/10 · ` : ''}${s.esforco !== undefined && s.esforco !== '' ? `esforço ${esc(s.esforco)}/10 (${AG_RPE(+s.esforco)})` : ''}
      ${sens.length ? `<div class="tags-mini">${sens.map(x => `<span class="badge">${esc(x)}</span>`).join(' ')}</div>` : ''}${s.notas ? `<p>📝 ${esc(s.notas)}</p>` : ''}${s.aprendizados ? `<p>💡 ${esc(s.aprendizados)}</p>` : ''}${s.instrutor ? `<p>🧑‍🏫 ${esc(s.instrutor)}</p>` : ''}</div>` : ''}
    <div class="row" style="margin-top:8px">${s.status !== 'feita' ? `<button class="sm primary" onclick="agEditar('${s.id}','feita')">✓ Fiz</button>` : ''}${s.status === 'planejada' ? `<button class="sm" onclick="agMarcar('${s.id}','faltei')">× Não fui</button>` : ''}<button class="sm" onclick="agEditar('${s.id}')">Editar</button>${s.status === 'planejada' ? `<a class="sm" target="_blank" rel="noopener" href="${agGoogle(s)}" style="text-decoration:none"><button class="sm">Google Agenda ↗</button></a>` : ''}<button class="sm" onclick="agExcluir('${s.id}')">✕</button></div></div>`; }).join('');
  if (!ss.length) h += `<div class="muted" style="margin:8px 0">Nada neste dia.</div>`;
  h += `<div class="row"><button class="primary sm" onclick="agNova('${d}','pilates','${d <= hojeISO() ? 'feita' : 'planejada'}')">＋ ${d <= hojeISO() ? 'Registrar' : 'Agendar'} atividade</button></div></div>`;
  el.innerHTML = h;
}
function agMarcar(id, st) { const s = S.agenda.find(x => x.id === id); s.status = st; acao(async () => { await agSalvarTodos(); agendaTela(); }); }
function agExcluir(id) { if (!confirm('Excluir esta sessão?')) return; S.agenda = S.agenda.filter(x => x.id !== id); acao(async () => { await agSalvarTodos('Sessão excluída'); agendaTela(); }); }

// ---------- formulário de sessão ----------
function agNova(data, tipo, status) { agIni(); S.agEdit = 'novo'; S.agPainel = null; S.agDia = data; S.agMes = data.slice(0, 7); S.agDraft = { id: '', data, hora: '', duracao: tipo === 'caminhada' ? '30' : '50', tipo, status, energia_antes: '', energia_depois: '', dor_antes: '', dor_depois: '', esforco: '', sensacoes: [], notas: '', aprendizados: '', instrutor: '' }; agCal(); agLado(); document.getElementById('agForm').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
function agEditar(id, status) { const s = S.agenda.find(x => x.id === id); S.agEdit = id; S.agPainel = null; S.agDraft = JSON.parse(JSON.stringify({ energia_antes: '', energia_depois: '', dor_antes: '', dor_depois: '', esforco: '', sensacoes: [], notas: '', aprendizados: '', instrutor: '', ...s })); if (status) S.agDraft.status = status; S.agDia = s.data; agLado(); document.getElementById('agForm').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
function agSet(k, v) { S.agDraft[k] = v; }
function agEmo(campo, n) { S.agDraft[campo] = S.agDraft[campo] === n ? '' : n; agRenderForm(); }
function agTag(t) { const a = S.agDraft.sensacoes, i = a.indexOf(t); if (i >= 0) a.splice(i, 1); else a.push(t); agRenderForm(); }
function agStatus(st) { S.agDraft.status = st; agRenderForm(); }
function agSlider(campo, el, lblId) { S.agDraft[campo] = el.value; el.classList.remove('vazio'); const l = document.getElementById(lblId); if (l) l.textContent = campo === 'esforco' ? el.value + '/10 · ' + AG_RPE(+el.value) : el.value + '/10'; if (campo === 'esforco') { const a = document.getElementById('agRpeAviso'); if (a) a.style.display = +el.value > 5 ? 'block' : 'none'; } }
function agRenderForm() {
  const d = S.agDraft, el = document.getElementById('agForm'); if (!el) return; const feita = d.status === 'feita';
  const emo = (campo) => `<div class="emos">${AG_EMO.map((e, i) => `<button class="emo ${+d[campo] === i + 1 ? 'on' : ''}" title="${AG_EMO_T[i]}" onclick="agEmo('${campo}',${i + 1})">${e}</button>`).join('')}</div>`;
  const sli = (campo, lbl, max) => `<div class="field"><label>${lbl} <b id="v_${campo}" class="vv">${d[campo] === '' ? '—' : campo === 'esforco' ? d[campo] + '/10 · ' + AG_RPE(+d[campo]) : d[campo] + '/10'}</b></label><input type="range" min="0" max="${max || 10}" value="${d[campo] === '' ? 0 : d[campo]}" class="${d[campo] === '' ? 'vazio' : ''}" oninput="agSlider('${campo}',this,'v_${campo}')"></div>`;
  const alarme = d.sensacoes.some(t => Regras.TAGS_ALARME.includes(t));
  el.innerHTML = `<div class="card-title">${S.agEdit === 'novo' ? 'Nova atividade' : 'Editar atividade'}<button class="sm" onclick="S.agEdit=null;agLado()">fechar</button></div>
    <div class="grid" style="grid-template-columns:1fr 1fr"><div class="field"><label>Atividade</label><select onchange="agSet('tipo',this.value);agRenderForm()">${Object.entries(Regras.TIPOS_AGENDA).map(([k, v]) => `<option value="${k}" ${d.tipo === k ? 'selected' : ''}>${v.rot}</option>`).join('')}</select></div>
    <div class="field"><label>Data</label><input type="date" value="${d.data}" onchange="agSet('data',this.value)"></div><div class="field"><label>Hora</label><input type="time" value="${esc(d.hora)}" onchange="agSet('hora',this.value)"></div>
    <div class="field"><label>Duração (min)</label><input inputmode="numeric" value="${esc(d.duracao)}" oninput="agSet('duracao',this.value)"></div></div>
    <div class="seg">${[['planejada', '○ Planejada'], ['feita', '✓ Fiz'], ['faltei', '× Não fui']].map(([k, t]) => `<button class="${d.status === k ? 'on' : ''}" onclick="agStatus('${k}')">${t}</button>`).join('')}</div>
    ${feita ? `<div class="bloco"><div class="bloco-t">Como eu cheguei</div><div class="muted">Energia</div>${emo('energia_antes')}${sli('dor_antes', 'Dor lombar')}</div>
    <div class="bloco"><div class="bloco-t">Como eu saí</div><div class="muted">Energia</div>${emo('energia_depois')}${sli('dor_depois', 'Dor lombar')}${sli('esforco', 'Esforço percebido')}
      <div id="agRpeAviso" class="aviso" style="display:${+d.esforco > 5 ? 'block' : 'none'};margin-top:8px">Acima do teto do seu plano leve (5/10). Reduza a intensidade na próxima.</div></div>
    <div class="bloco"><div class="bloco-t">Sensações do corpo</div><div class="tags">${Regras.SENSACOES.map(([k, t, g]) => `<button class="tg ${g} ${d.sensacoes.includes(k) ? 'on' : ''}" onclick="agTag('${k}')">${t}</button>`).join('')}</div>
      ${alarme ? `<div class="alarme">⚠ <b>Sintoma de alerta.</b> Pare a atividade. Se não passar em poucos minutos, procure atendimento. Avise a cardiologista antes de voltar a se exercitar.</div>` : ''}</div>
    <div class="field"><label>Como foi (diário)</label><textarea oninput="agSet('notas',this.value)" placeholder="Ex.: senti a lombar mais solta, tive dificuldade no abdominal...">${esc(d.notas)}</textarea></div>
    <div class="field"><label>Exercícios feitos / o que aprendi</label><textarea oninput="agSet('aprendizados',this.value)" placeholder="Ex.: Hundred, Roll up adaptado, respiração lateral">${esc(d.aprendizados)}</textarea></div>
    <div class="field"><label>Orientação do instrutor</label><input value="${esc(d.instrutor)}" oninput="agSet('instrutor',this.value)" placeholder="Ex.: evitar flexão de coluna carregada"></div>` : ''}
    <div class="row"><button class="primary" onclick="agSalvar()">Salvar</button><button onclick="S.agEdit=null;agLado()">Cancelar</button></div>`;
}
function agSalvar() {
  const d = JSON.parse(JSON.stringify(S.agDraft)); if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data)) { aviso('Informe a data', true); return; }
  const antes = Regras.agendaResumo(S.agenda).conquistas.filter(c => c.ok).map(c => c.id);
  if (!d.id) d.id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const i = S.agenda.findIndex(x => x.id === d.id); if (i >= 0) S.agenda[i] = d; else S.agenda.push(d);
  acao(async () => { await agSalvarTodos(); const R = Regras.agendaResumo(S.agenda), nova = R.conquistas.filter(c => c.ok && !antes.includes(c.id));
    S.agEdit = null; S.agDia = d.data; S.agMes = d.data.slice(0, 7); agendaTela();
    aviso(nova.length ? '🏅 Nova conquista: ' + nova.map(c => c.titulo).join(', ') : d.status === 'feita' ? 'Sessão registrada ✓ Bom trabalho!' : 'Salvo'); if (d.sensacoes.some(t => Regras.TAGS_ALARME.includes(t))) aviso('⚠ Sintoma de alerta registrado. Avise a cardiologista antes da próxima atividade.', true); });
}

// ---------- agendar a semana ----------
function agPainelSemana() { S.agEdit = null; S.agPainel = 'semana'; agLado(); }
function agHtmlSemana() {
  const modelo = S.agModelo || { 1: 'treino_a', 2: 'pilates', 4: 'treino_b', 5: 'pilates', 6: 'caminhada' };
  return `<div class="card"><div class="card-title">Agendar semanas<button class="sm" onclick="S.agPainel=null;agLado()">fechar</button></div><div class="muted" style="margin-bottom:8px">Escolha o que fazer em cada dia da semana. O modelo vem do seu plano (treinos A/B, pilates, caminhada). Ajuste aos seus dias reais de pilates.</div>
    ${AG_DOW_L.map((n, i) => `<div class="field" style="display:grid;grid-template-columns:90px 1fr;gap:8px;align-items:center;margin-bottom:6px"><label style="margin:0">${n}</label><select id="mod_${i}"><option value="">— descanso —</option>${Object.entries(Regras.TIPOS_AGENDA).map(([k, v]) => `<option value="${k}" ${modelo[i] === k ? 'selected' : ''}>${v.rot}</option>`).join('')}</select></div>`).join('')}
    <div class="grid" style="grid-template-columns:1fr 1fr"><div class="field"><label>Horário padrão</label><input type="time" id="mod_hora" value="07:00"></div><div class="field"><label>Quantas semanas</label><input id="mod_n" inputmode="numeric" value="4"></div></div>
    <div class="row"><button class="primary" onclick="agGerar()">Gerar agenda</button></div><div class="muted" style="margin-top:8px">Começa a partir de hoje e não duplica o que já existe. Depois é só marcar "✓ Fiz" ao concluir.</div></div>`;
}
function agGerar() {
  const modelo = {}; for (let i = 0; i < 7; i++) { const v = document.getElementById('mod_' + i).value; if (v) modelo[i] = v; }
  const n = Math.max(1, Math.min(12, parseInt(document.getElementById('mod_n').value) || 4)), novas = Regras.gerarSemana(modelo, hojeISO(), n, document.getElementById('mod_hora').value, S.agenda);
  if (!novas.length) { aviso('Nada novo para agendar (já existe ou nenhum dia escolhido)', true); return; }
  S.agModelo = modelo; S.agenda = S.agenda.concat(novas); acao(async () => { await agSalvarTodos(novas.length + ' atividades agendadas'); S.agPainel = null; agendaTela(); });
}

// ---------- exportar ----------
const agDt = (d, h) => d.replace(/-/g, '') + (h ? 'T' + h.replace(':', '') + '00' : '');
function agFim(s) { if (!s.hora) return agDt(Regras.addDias(s.data, 1)); const m = (parseInt(s.duracao) || 50), [hh, mm] = s.hora.split(':').map(Number), t = hh * 60 + mm + m; const dd = t >= 1440 ? Regras.addDias(s.data, 1) : s.data; return agDt(dd, String(Math.floor(t % 1440 / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0')); }
function agGoogle(s) { const T = agTipo(s.tipo), q = new URLSearchParams({ action: 'TEMPLATE', text: T.rot + ' — Bora ficar Magrinho', dates: agDt(s.data, s.hora) + '/' + agFim(s), details: 'Lembrete: confira a pressão antes, hidrate-se e respeite o esforço leve do plano.' }); return 'https://calendar.google.com/calendar/render?' + q.toString(); }
function agIcs() {
  const fut = (S.agenda || []).filter(s => s.status === 'planejada' && s.data >= hojeISO()); if (!fut.length) { aviso('Não há atividades planejadas a partir de hoje. Use "Agendar semana".', true); return; }
  const esc2 = (x) => String(x).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'), now = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bora ficar Magrinho//PT-BR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Bora ficar Magrinho'];
  for (const s of fut) { const T = agTipo(s.tipo); L.push('BEGIN:VEVENT', 'UID:' + s.id + '@bora-ficar-magrinho', 'DTSTAMP:' + now, s.hora ? 'DTSTART:' + agDt(s.data, s.hora) : 'DTSTART;VALUE=DATE:' + agDt(s.data), s.hora ? 'DTEND:' + agFim(s) : 'DTEND;VALUE=DATE:' + agFim(s),
    'SUMMARY:' + esc2(T.rot + ' — Bora ficar Magrinho'), 'DESCRIPTION:' + esc2('Confira a pressão antes, hidrate-se e respeite o esforço leve do plano.'), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc2(T.rot), 'TRIGGER:-PT60M', 'END:VALARM', 'END:VEVENT'); }
  L.push('END:VCALENDAR'); const blob = new Blob([L.join('\r\n')], { type: 'text/calendar;charset=utf-8' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'bora-ficar-magrinho.ics'; document.body.appendChild(a); a.click(); a.remove();
  aviso(fut.length + ' atividades exportadas. No Google Agenda: Configurações → Importar e exportar → Importar.');
}

// ---------- evolução, semanas, conquistas ----------
function agBaixo(R) {
  const el = $('#agBaixo'); if (!el) return; const mx = Math.max(3, ...R.semanas.map(w => w.planejadas)), ico = { melhora: '▲', atencao: '●', info: 'ℹ', alarme: '⚠' }, cl = { melhora: 'verde', atencao: 'amarelo', info: 'info', alarme: 'vermelho' };
  let h = `<div class="card"><div class="card-title">Insights da sua jornada</div>${R.insights.map(i => `<div class="achado ${cl[i.tipo] || 'info'}"><b>${ico[i.tipo] || 'ℹ'} ${esc(i.titulo)}</b><p>${esc(i.texto)}</p></div>`).join('')}</div>`;
  h += `<div class="card"><div class="card-title">Semanas (planejadas × feitas)<span class="muted">últimas 8 semanas</span></div><div class="barras">${R.semanas.map(w => `<div class="bar"><div class="bar-c"><div class="bar-p" style="height:${w.planejadas / mx * 100}%"></div><div class="bar-f" style="height:${w.feitas / mx * 100}%"></div></div><div class="bar-n">${w.feitas}/${w.planejadas}</div><div class="bar-l">${w.inicio.slice(8)}/${w.inicio.slice(5, 7)}</div></div>`).join('')}</div></div>`;
  const ch = (t, pts) => `<div class="card" style="margin:0"><div class="card-title">${t}</div>${grafico(pts)}</div>`;
  h += `<div class="grid3">${ch('Dor lombar após a atividade (0–10)', R.evolucao.dor)}${ch('Energia ao sair (1–5)', R.evolucao.energia)}${ch('Esforço percebido (0–10)', R.evolucao.esforco)}</div><div style="height:16px"></div>`;
  h += `<div class="card"><div class="card-title">Conquistas<span class="muted">${R.conquistas.filter(c => c.ok).length}/${R.conquistas.length}</span></div><div class="conq">${R.conquistas.map(c => `<div class="cq ${c.ok ? 'ok' : ''}"><div class="cq-i">${c.ok ? AG_CONQ[c.id] : '🔒'}</div><b>${esc(c.titulo)}</b><div class="muted">${esc(c.desc)}</div></div>`).join('')}</div></div>`;
  el.innerHTML = h;
}
