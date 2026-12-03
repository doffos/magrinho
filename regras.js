/* Regras do app Bora ficar Magrinho — roda no navegador e no servidor (UMD).
   Motor de REAVALIAÇÃO baseado em regras e diretrizes (não é IA e não diagnostica): cruza perfil, exames e medições,
   aponta alertas por especialidade, perguntas para a consulta e recomenda um semáforo para treino/dieta. */
(function (root, fac) { if (typeof module === 'object' && module.exports) module.exports = fac(); else root.Regras = fac(); })(this, function () {
'use strict';

// ---------------------------------------------------------------- utilidades
function numero(v) {
  if (v == null) return null;
  let s = String(v).trim().replace(/^[<>~≈]\s*/, '');
  const m = s.match(/^-?\d[\d.,]*/); if (!m) return null; s = m[0];
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
  s = s.replace(',', '.'); const n = parseFloat(s); return Number.isFinite(n) ? n : null;
}
const SINONIMOS = { 'creatinoquinase total (ck)': 'ck total', 'creatinofosfoquinase': 'ck total', 'ck': 'ck total', 'triglicerideos': 'triglicerides', 'hemoglobina glicada (a1c)': 'hemoglobina glicada', 'hba1c': 'hemoglobina glicada' };
function norm(s) {
  let t = String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  t = t.replace(/,\s*(soro|plasma|sangue total|sangue)$/, '').replace(/\s*\((martin\/hopkins|pela a1c|da a1c|a1c)\)$/, '').replace(/-colesterol/g, ' colesterol');
  return SINONIMOS[t] || t;
}
const dias = (a, b) => (new Date(b) - new Date(a)) / 864e5;
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
const isFora = (f) => /^(alto|baixo)/.test(f || '');

// ---------------------------------------------------------------- perfil (campos compartilhados app + servidor)
const OPC_SN = ['', 'sim', 'não', 'não sei'];
const CAMPOS = [
  { k: 'nascimento', t: 'Data de nascimento', tipo: 'date', g: 'Básicos' },
  { k: 'idade', t: 'Idade (só se não informar o nascimento)', g: 'Básicos' },
  { k: 'sexo', t: 'Sexo', tipo: 'select', op: ['', 'masculino', 'feminino'], g: 'Básicos' },
  { k: 'altura', t: 'Altura (cm)', g: 'Básicos' },
  { k: 'peso', t: 'Peso atual (kg)', g: 'Básicos' },
  { k: 'cintura', t: 'Cintura (cm)', g: 'Básicos' },
  { k: 'meta', t: 'Meta de peso (kg) e prazo', g: 'Básicos', larga: 1 },
  { k: 'peso_max', t: 'Peso máximo já atingido (kg)', g: 'Básicos' },
  { k: 'peso_min', t: 'Menor peso após cirurgia/dieta (kg)', g: 'Básicos' },
  { k: 'doencas', t: 'Doenças diagnosticadas', tipo: 'area', g: 'Clínico' },
  { k: 'familiar', t: 'Histórico familiar (coração, diabetes, câncer, tireoide)', tipo: 'area', g: 'Clínico' },
  { k: 'cirurgias', t: 'Cirurgias / lesões / limitações', tipo: 'area', g: 'Clínico' },
  { k: 'cirurgia_data', t: 'Data da cirurgia bariátrica (se houver)', g: 'Clínico' },
  { k: 'alergias', t: 'Alergias e intolerâncias', tipo: 'area', g: 'Clínico' },
  { k: 'medicacoes', t: 'Medicações e suplementos (nome e dose)', tipo: 'area', g: 'Clínico' },
  { k: 'ferro', t: 'Usou reposição de ferro nos últimos 12 meses?', tipo: 'select', op: OPC_SN, g: 'Clínico' },
  { k: 'tabagismo', t: 'Tabagismo', g: 'Hábitos' },
  { k: 'alcool', t: 'Álcool (quanto/frequência)', g: 'Hábitos' },
  { k: 'acompanhamento', t: 'Acompanhamento (médico, nutricionista, educador físico)', tipo: 'area', g: 'Hábitos' },
  { k: 'avaliacao_cardio', t: 'Avaliação cardiológica recente (ECG, eco, ergométrico, MAPA): quais e quando', tipo: 'area', g: 'Coração e sono' },
  { k: 'sintomas_alerta', t: 'Dor no peito, falta de ar desproporcional, desmaio ou palpitações? (não / descreva)', g: 'Coração e sono' },
  { k: 'ronco', t: 'Ronca?', tipo: 'select', op: OPC_SN, g: 'Coração e sono' },
  { k: 'apneia_observada', t: 'Alguém já viu você parar de respirar dormindo?', tipo: 'select', op: OPC_SN, g: 'Coração e sono' },
  { k: 'cansaco', t: 'Cansaço ou sonolência durante o dia?', tipo: 'select', op: OPC_SN, g: 'Coração e sono' },
  { k: 'sono', t: 'Sono (horas, qualidade)', g: 'Coração e sono' },
  { k: 'atividade', t: 'Atividade física atual', tipo: 'area', g: 'Rotina' },
  { k: 'treino_local', t: 'Onde e quantos dias/semana pode treinar', tipo: 'area', g: 'Rotina' },
  { k: 'trabalho', t: 'Horário de trabalho', g: 'Rotina' },
  { k: 'alimentar', t: 'Preferências e restrições alimentares', tipo: 'area', g: 'Rotina' },
  { k: 'colonoscopia_data', t: 'Última colonoscopia (data ou "nunca")', g: 'Rastreios' },
  { k: 'psa_data', t: 'Última avaliação de próstata / PSA (data ou "nunca")', sexo: 'M', g: 'Saúde do homem' },
  { k: 'sint_urinarios', t: 'Sintomas urinários (jato fraco, levantar à noite, ardência)?', tipo: 'select', op: OPC_SN, sexo: 'M', g: 'Saúde do homem' },
  { k: 'libido', t: 'Queixas de libido, energia ou ereção (opcional)', sexo: 'M', g: 'Saúde do homem' },
  { k: 'gestacao', t: 'Gestação', tipo: 'select', op: ['', 'não', 'sim', 'tentando engravidar', 'amamentando', 'não sei'], sexo: 'F', g: 'Saúde da mulher e gestação' },
  { k: 'dum', t: 'Data da última menstruação (DUM)', tipo: 'date', sexo: 'F', g: 'Saúde da mulher e gestação' },
  { k: 'peso_pregestacional', t: 'Peso antes de engravidar (kg)', sexo: 'F', g: 'Saúde da mulher e gestação' },
  { k: 'menopausa', t: 'Menopausa', tipo: 'select', op: ['', 'não', 'perimenopausa', 'sim'], sexo: 'F', g: 'Saúde da mulher e gestação' },
  { k: 'ciclo', t: 'Ciclo menstrual (regular? fluxo?)', sexo: 'F', g: 'Saúde da mulher e gestação' },
  { k: 'contraceptivo', t: 'Método contraceptivo / reposição hormonal', sexo: 'F', g: 'Saúde da mulher e gestação' },
  { k: 'sop', t: 'Síndrome dos ovários policísticos (SOP)?', tipo: 'select', op: OPC_SN, sexo: 'F', g: 'Saúde da mulher e gestação' },
  { k: 'mamografia_data', t: 'Última mamografia (data ou "nunca")', sexo: 'F', g: 'Saúde da mulher e gestação' },
  { k: 'papanicolau_data', t: 'Último Papanicolau / preventivo (data ou "nunca")', sexo: 'F', g: 'Saúde da mulher e gestação' },
];
const sexoDe = (p) => /^m/i.test(p.sexo || '') ? 'M' : /^f/i.test(p.sexo || '') ? 'F' : '';
const campoAplica = (c, p) => !c.sexo || c.sexo === sexoDe(p);
function idadeDe(p, hoje) {
  if (p.nascimento && /^\d{4}-\d{2}-\d{2}$/.test(p.nascimento)) {
    const h = new Date(hoje || Date.now()), n = new Date(p.nascimento); let i = h.getFullYear() - n.getFullYear();
    if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) i--; return i;
  }
  return numero(p.idade);
}
function alturaM(v) { let a = numero(v); if (a == null) return null; if (a > 3) a /= 100; return a >= 0.5 && a <= 2.5 ? a : null; }

// ---------------------------------------------------------------- medições: campos
const MED_SECOES = [
  { id: 'an', nome: 'Antropometria (fita métrica e balança)', campos: [
    ['peso', 'Peso', 'kg', 'Manhã, em jejum, após urinar, sem roupa pesada'], ['altura', 'Altura', 'cm', 'Descalço, encostado na parede'],
    ['pescoco', 'Pescoço', 'cm', 'Abaixo do pomo de adão'], ['ombros', 'Ombros', 'cm', 'Sobre a parte mais larga dos deltoides'],
    ['torax', 'Tórax', 'cm', 'Na altura dos mamilos, ao expirar'], ['cintura', 'Cintura', 'cm', 'Ponto médio entre última costela e crista do quadril, ao expirar'],
    ['abdomen', 'Abdômen', 'cm', 'Na altura do umbigo'], ['quadril', 'Quadril', 'cm', 'Maior circunferência dos glúteos'],
    ['braco_d', 'Braço direito (relaxado)', 'cm', 'Ponto médio entre ombro e cotovelo'], ['braco_e', 'Braço esquerdo (relaxado)', 'cm', ''],
    ['braco_d_contr', 'Braço direito (contraído)', 'cm', 'Bíceps contraído'], ['antebraco_d', 'Antebraço direito', 'cm', 'Maior diâmetro'],
    ['punho', 'Punho', 'cm', 'Acima do osso do punho'], ['coxa_d', 'Coxa direita (proximal)', 'cm', 'Logo abaixo da prega do glúteo'],
    ['coxa_e', 'Coxa esquerda (proximal)', 'cm', ''], ['coxa_medial_d', 'Coxa direita (medial)', 'cm', 'Ponto médio entre quadril e joelho'],
    ['panturrilha_d', 'Panturrilha direita', 'cm', 'Maior circunferência'], ['panturrilha_e', 'Panturrilha esquerda', 'cm', ''] ] },
  { id: 'dobras', nome: 'Dobras cutâneas (adipômetro, lado direito, em mm)', campos: [
    ['triceps', 'Tríceps', 'mm', 'Ponto médio posterior do braço'], ['subescapular', 'Subescapular', 'mm', 'Abaixo da ponta da escápula'],
    ['peitoral', 'Peitoral', 'mm', 'Homens: metade entre axila e mamilo; mulheres: um terço'], ['axilar', 'Axilar média', 'mm', 'Linha axilar média, altura do esterno'],
    ['suprailiaca', 'Supra-ilíaca', 'mm', 'Acima da crista ilíaca'], ['abdominal', 'Abdominal', 'mm', '2 cm ao lado do umbigo'], ['coxa', 'Coxa', 'mm', 'Ponto médio anterior da coxa'] ] },
  { id: 'vit', nome: 'Pressão e sinais vitais (em casa)', campos: [
    ['pas', 'Pressão sistólica', 'mmHg', 'Sentado, 5 min de repouso, braço no nível do coração'], ['pad', 'Pressão diastólica', 'mmHg', ''],
    ['fc', 'Frequência cardíaca de repouso', 'bpm', 'Ao acordar, deitado'], ['spo2', 'Saturação (oxímetro)', '%', ''], ['temp', 'Temperatura', '°C', ''],
    ['glic_jejum', 'Glicemia capilar em jejum', 'mg/dL', 'Mínimo 8 h sem comer'], ['glic_pos', 'Glicemia capilar 2 h após refeição', 'mg/dL', ''] ] },
  { id: 'bio', nome: 'Bioimpedância (balança/aparelho)', campos: [
    ['aparelho', 'Aparelho / modelo', '', 'Compare sempre no mesmo aparelho e nas mesmas condições', 'texto'],
    ['gordura_pct', 'Gordura corporal', '%', ''], ['massa_gorda', 'Massa gorda', 'kg', ''], ['massa_magra', 'Massa magra', 'kg', ''],
    ['musculo_esq', 'Massa muscular esquelética', 'kg', ''], ['agua_total', 'Água corporal total', 'L', ''], ['agua_pct', 'Água corporal', '%', ''],
    ['agua_ic', 'Água intracelular', 'L', ''], ['agua_ec', 'Água extracelular', 'L', ''], ['visceral', 'Gordura visceral (nível)', '', ''],
    ['tmb', 'Taxa metabólica basal', 'kcal', ''], ['idade_metab', 'Idade metabólica', 'anos', ''], ['angulo_fase', 'Ângulo de fase', '°', ''],
    ['osso', 'Massa óssea', 'kg', ''], ['mg_braco_d', 'Massa magra braço D', 'kg', ''], ['mg_braco_e', 'Massa magra braço E', 'kg', ''],
    ['mg_perna_d', 'Massa magra perna D', 'kg', ''], ['mg_perna_e', 'Massa magra perna E', 'kg', ''], ['mg_tronco', 'Massa magra tronco', 'kg', ''] ] },
  { id: 'teste', nome: 'Testes de aptidão (só com liberação médica)', campos: [
    ['rockport_min', 'Rockport: tempo para caminhar 1,6 km', 'min', 'Caminhada o mais rápida possível'], ['rockport_fc', 'Rockport: FC ao final', 'bpm', ''],
    ['cooper12_m', 'Cooper: distância em 12 min', 'm', ''], ['sentar30', 'Sentar e levantar da cadeira em 30 s', 'reps', ''],
    ['flexoes', 'Flexões (apoio de joelhos ou pés)', 'reps', ''], ['prancha_s', 'Prancha', 's', ''], ['preensao_d', 'Dinamometria (preensão) direita', 'kgf', ''],
    ['preensao_e', 'Dinamometria (preensão) esquerda', 'kgf', ''], ['sentar_alcancar', 'Sentar e alcançar', 'cm', ''], ['unipodal_s', 'Equilíbrio em um pé', 's', ''] ] },
  { id: 'bem', nome: 'Bem-estar e rotina', campos: [
    ['sono_h', 'Horas de sono', 'h', ''], ['sono_q', 'Qualidade do sono (0–10)', '', ''], ['energia', 'Energia (0–10)', '', ''], ['humor', 'Humor (0–10)', '', ''],
    ['dor_lombar', 'Dor lombar/articular (0–10)', '', ''], ['hidratacao_l', 'Água por dia', 'L', ''], ['passos', 'Passos', '', ''], ['treino_min', 'Treino do dia', 'min', ''] ] },
];

// ---------------------------------------------------------------- cálculos derivados de uma medição
function gorduraPollock(m, sexo, idade) {
  const d = m.dobras || {}; const v = (k) => numero(d[k]);
  if (!sexo || idade == null) return null;
  const f7 = ['peitoral', 'axilar', 'triceps', 'subescapular', 'abdominal', 'suprailiaca', 'coxa'].map(v);
  const f3 = sexo === 'M' ? ['peitoral', 'abdominal', 'coxa'].map(v) : ['triceps', 'suprailiaca', 'coxa'].map(v);
  let dc = null, met = '';
  if (f7.every(x => x != null)) { const s = f7.reduce((a, b) => a + b, 0); met = '7 dobras';
    dc = sexo === 'M' ? 1.112 - 0.00043499 * s + 0.00000055 * s * s - 0.00028826 * idade : 1.097 - 0.00046971 * s + 0.00000056 * s * s - 0.00012828 * idade; }
  else if (f3.every(x => x != null)) { const s = f3.reduce((a, b) => a + b, 0); met = '3 dobras';
    dc = sexo === 'M' ? 1.10938 - 0.0008267 * s + 0.0000016 * s * s - 0.0002574 * idade : 1.0994921 - 0.0009929 * s + 0.0000023 * s * s - 0.0001392 * idade; }
  if (dc == null) return null;
  return { pct: r1((4.95 / dc - 4.5) * 100), metodo: 'Jackson-Pollock ' + met + ' + Siri' };
}
function classeIMC(i) { return i < 18.5 ? 'abaixo do peso' : i < 25 ? 'peso normal' : i < 30 ? 'sobrepeso' : i < 35 ? 'obesidade grau I' : i < 40 ? 'obesidade grau II' : 'obesidade grau III'; }
function classePA(s, d) {
  if (s >= 180 || d >= 110) return 'hipertensão grau 3'; if (s >= 160 || d >= 100) return 'hipertensão grau 2'; if (s >= 140 || d >= 90) return 'hipertensão grau 1';
  if (s >= 130 || d >= 85) return 'pré-hipertensão'; if (s >= 120 || d >= 80) return 'normal'; return 'ótima';
}
function derivados(m, perfil, hoje) {
  const an = m.an || {}, vit = m.vit || {}, bio = m.bio || {}, te = m.teste || {}, o = {};
  const sexo = sexoDe(perfil), idade = idadeDe(perfil, m.data || hoje);
  const h = alturaM(an.altura) || alturaM(perfil.altura), peso = numero(an.peso) ?? numero(bio.peso);
  if (peso && h) { o.imc = r1(peso / (h * h)); o.imc_classe = classeIMC(o.imc); }
  const cin = numero(an.cintura), qua = numero(an.quadril);
  if (cin && qua) o.rcq = r2(cin / qua);
  if (cin && h) o.rce = r2(cin / (h * 100));
  const pas = numero(vit.pas), pad = numero(vit.pad);
  if (pas && pad) { o.pam = Math.round((pas + 2 * pad) / 3); o.pa_classe = classePA(pas, pad); }
  const g = gorduraPollock(m, sexo, idade); if (g) { o.gordura_dobras = g.pct; o.gordura_dobras_metodo = g.metodo; }
  const gp = numero(bio.gordura_pct) ?? (g ? g.pct : null);
  if (gp != null && peso) { o.gordura_pct = gp; o.massa_gorda = numero(bio.massa_gorda) ?? r1(peso * gp / 100); o.massa_magra = numero(bio.massa_magra) ?? r1(peso - o.massa_gorda); }
  else if (numero(bio.massa_magra) && peso) { o.massa_magra = numero(bio.massa_magra); }
  if (peso && h && idade != null && sexo) o.tmb_estimada = Math.round(10 * peso + 6.25 * h * 100 - 5 * idade + (sexo === 'M' ? 5 : -161));
  const rt = numero(te.rockport_min), rf = numero(te.rockport_fc);
  if (rt && rf && peso && idade != null && sexo) o.vo2_rockport = r1(132.853 - 0.0769 * peso * 2.2046 - 0.3877 * idade + 6.315 * (sexo === 'M' ? 1 : 0) - 3.2649 * rt - 0.1565 * rf);
  const cd = numero(te.cooper12_m); if (cd) o.vo2_cooper = r1((cd - 504.9) / 44.73);
  return o;
}

// ---------------------------------------------------------------- séries de exames
function montarSeries(coletas) {
  const m = new Map();
  for (const c of coletas || []) for (const k of c.marcadores || []) {
    const id = norm(k.nome); if (!m.has(id)) m.set(id, { nome: k.nome, un: k.unidade, pts: [] });
    m.get(id).pts.push({ data: c.data, tipo: c.tipo, n: numero(k.valor), valor: k.valor, flag: k.flag || '', ref: k.ref || '', coleta: c.id, nomeOrig: k.nome });
  }
  for (const e of m.values()) e.pts.sort((a, b) => a.data.localeCompare(b.data));
  return m;
}

// limites [mínimo, máximo] da referência escrita no laudo: vale a primeira faixa/limite do texto, ignorando
// parênteses e o rótulo inicial ("Masculino:"); texto sem número reconhecível devolve null (nunca estima)
function limites(ref) {
  const t = String(ref || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/^[^:;<>≤≥]{0,60}:/, ' ');
  const N = String.raw`(\d+(?:[.,]\d+)*)`, achar = (re) => new RegExp(re).exec(t);
  const faixa = achar(N + String.raw`\s+a\s+` + N), max = achar(String.raw`(?:<=|<|≤|menor que|inferior a|até|abaixo de)\s*` + N), min = achar(String.raw`(?:>=|>|≥|maior que|superior a|acima de)\s*` + N);
  const m = [faixa, max, min].filter(Boolean).sort((a, b) => a.index - b.index)[0];
  if (!m) return null;
  if (m === faixa) return [numero(m[1]), numero(m[2])];
  if (m === max || /agravado|relacionad/.test(t)) return [null, numero(m[1])]; // "risco agravado se ≥ x" é um teto
  return [numero(m[1]), null];
}

// ---------------------------------------------------------------- avaliação
const RE_ANTI_HAS = /olmesartana|losartana|valsartana|candesartana|telmisartana|irbesartana|azilsartana|enalapril|captopril|ramipril|lisinopril|benazepril|anlodipino|amlodipina|nifedipino|nifedipina|hidroclorotiazida|clortalidona|indapamida|atenolol|metoprolol|propranolol|bisoprolol|carvedilol|nebivolol|espironolactona|furosemida|clonidina|metildopa|hidralazina/i;
const RE_BRA_IECA = /sartana|sartan|pril\b|prils?\b|enalapril|captopril|ramipril|lisinopril|benazepril/i;
const RE_BARIATRICA = /bypass|by-pass|gastroplast|bari[aá]tric|sleeve|gastrectomia|derivaç[aã]o gástrica|y de roux/i;
const NIVEL_ORD = { verde: 0, info: 0, amarelo: 1, vermelho: 2 };
const COR_ORD = ['verde', 'amarelo', 'vermelho'];

// ---------------------------------------------------------------- dados do Apple Saúde (relógio/iPhone)
// leituras de pressão e de balança vindas do Saúde entram como medições (sem duplicar dias que já têm medição manual)
function medsComApple(medicoes, ap) {
  const base = (medicoes || []).slice(); if (!ap || !ap.dias) return base; const tem = new Set(base.map(m => m.data));
  for (const [d, x] of Object.entries(ap.dias)) { if (tem.has(d) || !(x.pas || x.peso || x.cintura || x.gordura_pct || x.massa_magra)) continue;
    const m = { id: 'ap' + d, data: d, origem: 'apple', an: {}, bio: {}, vit: {} };
    if (x.peso) m.an.peso = String(x.peso); if (x.cintura) m.an.cintura = String(x.cintura); if (x.gordura_pct) m.bio.gordura_pct = String(x.gordura_pct); if (x.massa_magra) m.bio.massa_magra = String(x.massa_magra); if (x.pas) { m.vit.pas = String(x.pas); m.vit.pad = String(x.pad); }
    base.push(m); }
  return base;
}
const apSerie = (ap, campo) => ap && ap.dias ? Object.entries(ap.dias).filter(([, x]) => x[campo] != null).map(([d, x]) => ({ x: d, y: x[campo] })).sort((a, b) => a.x.localeCompare(b.x)) : [];
const apMedia = (ap, campo, de, ate) => { const v = apSerie(ap, campo).filter(p => p.x >= de && p.x <= ate).map(p => p.y); return v.length ? { m: v.reduce((a, b) => a + b, 0) / v.length, n: v.length } : null; };
function zonaFC(fc, idade) { if (!fc || !idade) return null; const p = fc / (220 - idade) * 100; return { pct: Math.round(p), zona: p < 57 ? 'muito leve' : p < 64 ? 'leve' : p < 77 ? 'moderada' : p < 96 ? 'vigorosa' : 'máxima' }; } // ACSM, FCmáx = 220 − idade (estimativa)
function pearson(pares) { const n = pares.length; if (n < 6) return null; const mx = pares.reduce((a, p) => a + p[0], 0) / n, my = pares.reduce((a, p) => a + p[1], 0) / n; let sxy = 0, sxx = 0, syy = 0; for (const [x, y] of pares) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; } return sxx && syy ? { r: sxy / Math.sqrt(sxx * syy), n } : null; }
// cruzamentos entre relógio, agenda e medições: padrões observados nos SEUS dados (correlação não prova causa)
function cruzamentos(ctx) {
  const ap = ctx.apple, ag = (ctx.agenda || []).filter(s => s.status === 'feita'), out = []; if (!ap || !ap.dias) return out;
  const d = (campo, dia) => (ap.dias[dia] || {})[campo];
  const par = (fx, fy) => { const p = []; for (const s of ag) { const x = fx(s), y = fy(s); if (x != null && y != null && numero(y) != null) p.push([x, numero(y)]); } return pearson(p); };
  const add = (r, titulo, txtPos, txtNeg) => { if (r && Math.abs(r.r) >= 0.5) out.push({ titulo, texto: (r.r > 0 ? txtPos : txtNeg) + ' (correlação ' + (Math.round(r.r * 100) / 100) + ', ' + r.n + ' sessões; é uma tendência, não prova causa).', r: r.r, n: r.n }); };
  add(par(s => d('sono_h', s.data), s => s.dor_depois), 'Sono × dor após a atividade', 'Em dias com mais sono a dor pós-atividade foi maior.', 'Em dias com menos sono a dor pós-atividade tende a ser maior.');
  add(par(s => d('sono_h', s.data), s => s.energia_depois), 'Sono × energia ao sair', 'Quanto mais você dormiu, mais energia relatou ao sair.', 'Menos sono se associou a mais energia ao sair (confira os dados).');
  add(par(s => d('hrv', s.data), s => s.energia_antes), 'HRV × energia ao chegar', 'HRV mais alta se associou a mais energia ao chegar.', 'HRV mais baixa se associou a mais energia ao chegar (confira os dados).');
  add(par(s => d('passos', Regras_addDias(s.data, -1)), s => s.dor_antes), 'Passos no dia anterior × dor ao chegar', 'Mais passos no dia anterior se associaram a mais dor ao chegar.', 'Mais passos no dia anterior se associaram a menos dor ao chegar.');
  add(par(s => d('fc_repouso', s.data), s => s.dor_antes), 'FC de repouso × dor ao chegar', 'FC de repouso mais alta se associou a mais dor ao chegar.', 'FC de repouso mais baixa se associou a mais dor ao chegar.');
  // esforço percebido × FC média do treino do relógio (calibra a sua percepção)
  const tr = ap.treinos || [], p2 = []; for (const s of ag) { const t = tr.find(x => x.data === s.data && x.tipo === s.tipo && x.fc_media); if (t && numero(s.esforco) != null) p2.push([t.fc_media, numero(s.esforco)]); }
  const r = pearson(p2); if (r && r.r >= 0.4) out.push({ titulo: 'Esforço percebido × frequência cardíaca', texto: 'Seu esforço percebido acompanha a FC do relógio (correlação ' + Math.round(r.r * 100) / 100 + ', ' + r.n + ' sessões): você está calibrando bem a intensidade.', r: r.r, n: r.n });
  return out;
}
function Regras_addDias(s, n) { const x = new Date(s + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }

function avaliar(ctx) {
  const hoje = ctx.hoje || new Date().toISOString().slice(0, 10);
  const perfil = ctx.perfil || {}, coletas = ctx.coletas || [], meds = medsComApple(ctx.medicoes, ctx.apple).sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')));
  const sexo = sexoDe(perfil), idade = idadeDe(perfil, hoje);
  const txt = (k) => String(perfil[k] || '').trim();
  const S = montarSeries(coletas);
  const A = [], Q = [], P = [];
  const lib = { leve: 0, intenso: 0, dieta: 0 }, motivos = { leve: [], intenso: [], dieta: [] };
  const bloq = (qual, cor, motivo) => { const n = COR_ORD.indexOf(cor); for (const q of [].concat(qual)) { if (n > lib[q]) lib[q] = n; if (motivo && !motivos[q].includes(motivo)) motivos[q].push(motivo); } };
  const add = (area, nivel, titulo, texto, ref) => A.push({ area, nivel, titulo, texto, ref: ref || '' });
  const perg = (area, texto) => { if (!Q.some(x => x.texto === texto)) Q.push({ area, texto }); };
  const pend = (texto) => P.push(texto);
  const ser = (re) => { for (const [id, e] of S) if (re.test(id)) return e; return null; };
  const ult = (re) => { const e = typeof re === 'string' ? S.get(norm(re)) : ser(re); return e && e.pts.length ? e.pts[e.pts.length - 1] : null; };
  const ult2 = (re) => { const e = typeof re === 'string' ? S.get(norm(re)) : ser(re); return e && e.pts.length > 1 ? e.pts[e.pts.length - 2] : null; };
  const prim = (re) => { const e = typeof re === 'string' ? S.get(norm(re)) : ser(re); return e && e.pts.length ? e.pts[0] : null; };
  const f = (d) => d.split('-').reverse().join('/');
  const temExame = (re, meses) => { const e = ser(re); return !!(e && e.pts.some(p => dias(p.data, hoje) <= (meses || 12) * 30.4)); };

  const doencas = txt('doencas') + ' ' + txt('familiar'), meu = txt('doencas');
  const medic = txt('medicacoes');
  const tratadoHAS = RE_ANTI_HAS.test(medic), temHAS = /hipert|\bhas\b|press[aã]o alta/i.test(meu) || tratadoHAS;
  const temDM = /diabet|\bdm ?[12]\b/i.test(meu), bariatrica = RE_BARIATRICA.test(txt('cirurgias') + ' ' + txt('cirurgia_data'));
  const gest = (txt('gestacao') || '').toLowerCase();
  const gestante = sexo === 'F' && gest === 'sim';

  // medições
  const comPeso = meds.filter(m => numero((m.an || {}).peso) != null);
  const ultMed = meds[meds.length - 1];
  const ultComp = comPeso[comPeso.length - 1];
  const derU = ultMed ? derivados(ultMed, perfil, hoje) : {};
  const peso = ultComp ? numero(ultComp.an.peso) : numero(perfil.peso);
  const h = (ultMed && alturaM((ultMed.an || {}).altura)) || alturaM(perfil.altura);
  const imc = peso && h ? r1(peso / (h * h)) : null;
  const cintura = (() => { for (let i = meds.length - 1; i >= 0; i--) { const c = numero((meds[i].an || {}).cintura); if (c) return c; } return numero(perfil.cintura); })();

  // ---- dados faltantes
  const obrig = [['nascimento', 'data de nascimento (ou idade)'], ['sexo', 'sexo'], ['altura', 'altura'], ['peso', 'peso'], ['medicacoes', 'medicações'], ['doencas', 'doenças'], ['familiar', 'histórico familiar']];
  for (const [k, n] of obrig) if (!txt(k) && !(k === 'nascimento' && txt('idade'))) pend('Perfil sem ' + n + '.');
  if (!coletas.length) pend('Nenhum exame cadastrado.');
  const naoVal = coletas.filter(c => c.status !== 'validado').length;
  if (naoVal) pend(naoVal + ' coleta(s) de exame ainda não validada(s): as conclusões valem como provisórias até conferir com o PDF.');
  if (coletas.length) { const ultD = coletas.map(c => c.data).sort().pop(); if (dias(ultD, hoje) > 365) pend('O exame mais recente tem mais de 12 meses (' + f(ultD) + ').'); }
  if (!ultMed) pend('Nenhuma medição corporal registrada (aba Medições).'); else if (dias(ultMed.data, hoje) > 30) pend('Última medição há mais de 30 dias (' + f(ultMed.data) + ').');

  // ---- sintomas de alerta
  if (txt('sintomas_alerta') && !/^(n[aã]o|nenhum|nada|nega)/i.test(txt('sintomas_alerta'))) {
    add('Cardiologia', 'vermelho', 'Sintomas de alerta informados', 'Você relatou: "' + txt('sintomas_alerta') + '". Dor no peito, falta de ar desproporcional, desmaio ou palpitações exigem avaliação médica antes de qualquer exercício.', 'ACSM / SBC');
    bloq(['leve', 'intenso'], 'vermelho', 'sintomas de alerta relatados'); perg('Cardiologia', 'Tenho (descrever sintomas): preciso de avaliação antes de começar a me exercitar?');
  }

  // ---- PRESSÃO
  const recentes = meds.filter(m => m.vit && numero(m.vit.pas) && numero(m.vit.pad) && dias(m.data, hoje) <= 14);
  if (recentes.length) {
    const ps = Math.round(recentes.reduce((a, m) => a + numero(m.vit.pas), 0) / recentes.length), pd = Math.round(recentes.reduce((a, m) => a + numero(m.vit.pad), 0) / recentes.length);
    const cl = classePA(ps, pd), ult = recentes[recentes.length - 1].vit;
    if (numero(ult.pas) >= 180 || numero(ult.pad) >= 110) { add('Cardiologia', 'vermelho', 'Pressão muito alta na última medição (' + ult.pas + '/' + ult.pad + ')', 'Repita após 5 minutos de repouso. Se confirmar, procure atendimento médico no mesmo dia, principalmente com dor de cabeça forte, dor no peito, falta de ar ou alteração visual/neurológica.', 'Diretriz Brasileira de Hipertensão 2020'); bloq(['leve', 'intenso'], 'vermelho', 'pressão ≥ 180/110'); bloq('dieta', 'amarelo'); }
    else if (ps >= 160 || pd >= 100) { add('Cardiologia', 'vermelho', 'Pressão média de ' + ps + '/' + pd + ' (' + cl + ') nos últimos 14 dias', 'Fale com o médico em poucos dias; exercício intenso deve esperar o controle.', 'Diretriz Brasileira de Hipertensão 2020'); bloq('intenso', 'vermelho', 'pressão ≥ 160/100'); bloq('leve', 'amarelo'); }
    else if (ps >= 130 || pd >= 85 || (temHAS && pd >= 80)) { add('Cardiologia', 'amarelo', 'Pressão média de ' + ps + '/' + pd + ' (' + cl + ')' + (temHAS ? ', acima da meta (<130/80) em quem tem hipertensão' : ''), 'Leve os registros à consulta. Meça sempre nas mesmas condições (sentado, 5 min de repouso).', 'Diretriz Brasileira de Hipertensão 2020'); }
    else add('Cardiologia', 'verde', 'Pressão média de ' + ps + '/' + pd + ' (' + cl + ') nos últimos 14 dias', 'Dentro da meta.', 'Diretriz Brasileira de Hipertensão 2020');
    if (gestante && (ps >= 140 || pd >= 90)) { add('Obstetrícia', 'vermelho', 'Pressão ≥ 140/90 na gestação', 'Pode indicar pré-eclâmpsia. Procure o obstetra ou pronto-atendimento obstétrico hoje.', 'FEBRASGO / ACOG'); bloq(['leve', 'intenso', 'dieta'], 'vermelho', 'pressão alta na gestação'); }
  } else if (temHAS) {
    add('Cardiologia', 'amarelo', 'Sem medidas de pressão nos últimos 14 dias', 'Hipertensão tratada pede acompanhamento. Registre 2 medidas de manhã e 2 à noite por 7 dias (MRPA) e leve ao médico.', 'Diretriz Brasileira de Hipertensão 2020');
    perg('Cardiologia', 'Posso fazer MRPA/MAPA para saber se a pressão está controlada com o tratamento atual?');
  }
  const mapa = coletas.filter(c => /mapa/i.test(c.tipo)).pop();
  if (mapa) {
    const g = (re) => (mapa.marcadores.find(k => re.test(norm(k.nome))) || {}).valor;
    add('Cardiologia', 'info', 'MAPA de ' + f(mapa.data), 'Média 24 h ' + (g(/24 h/) || '—') + ' mmHg; descenso noturno sistólico ' + (g(/descenso noturno da pa sistolica/) || '—') + '%. ' + (tratadoHAS ? 'Confira se foi feita com ou sem medicação.' : ''), 'Diretrizes de MAPA 2018');
    const desc = numero(g(/descenso noturno da pa sistolica/)); if (desc != null && desc < 10) { add('Cardiologia', 'amarelo', 'Pressão sem queda adequada à noite', 'Descenso sistólico de ' + desc + '% (esperado acima de 10%). Associa-se a apneia do sono, obesidade e doença renal.', 'Diretrizes de MAPA 2018'); perg('Sono', 'O padrão de pressão sem descenso noturno pode ter relação com apneia? Devo fazer polissonografia?'); }
  }

  // fatores de risco e liberação para exercício
  const fatores = [];
  if (temHAS) fatores.push('hipertensão'); if (temDM || (ult(/hemoglobina glicada/) || {}).n >= 6.5) fatores.push('diabetes');
  if (imc >= 35) fatores.push('IMC ≥ 35'); if (/fum|tabag/i.test(txt('tabagismo')) && !/^(n[aã]o|nunca|ex)/i.test(txt('tabagismo'))) fatores.push('tabagismo');
  const tfgU = ult(/^tfg ckd-epi 2021/); if (tfgU && tfgU.n < 60) fatores.push('filtração renal reduzida');
  if (/infarto|avc|angina|stent|ponte de safena|insufici[eê]ncia card|arritmia|doen[cç]a coron/i.test(meu)) fatores.push('doença cardiovascular');
  const avCardio = txt('avaliacao_cardio');
  if (fatores.length) {
    bloq('leve', 'amarelo', 'fatores de risco: ' + fatores.join(', '));
    if (!avCardio) { bloq('intenso', 'vermelho', 'fatores de risco (' + fatores.join(', ') + ') sem avaliação cardiológica registrada'); perg('Cardiologia', 'Preciso de ECG, ecocardiograma e teste ergométrico antes de iniciar treino moderado a intenso? Qual limite de esforço e frequência cardíaca devo respeitar?'); }
    else if (/esfor[cç]o liberado:?\s*leve|libera[cç][aã]o (cobre|apenas|somente)[^.\n]{0,30}leve|apenas (atividade|esfor[cç]o) leve/i.test(avCardio)) bloq('intenso', 'vermelho', 'a liberação cardiológica registrada cobre apenas esforço LEVE');
    else bloq('intenso', 'amarelo', 'fatores de risco (' + fatores.join(', ') + '); confirme que a avaliação cardiológica registrada autoriza esforço intenso');
    add('Cardiologia', 'amarelo', 'Fatores de risco para exercício: ' + fatores.join(', '), 'Pessoas sedentárias com esses fatores devem ter liberação médica antes de exercício vigoroso; atividade leve (caminhada confortável) costuma ser aceita com cautela.', 'ACSM 2015 / Diretriz de Medicina do Esporte (SBMEE)');
  }
  // FC / SpO2 / glicemia capilar
  const mRec = meds.filter(m => dias(m.data, hoje) <= 30);
  const ultV = (campo) => { for (let i = mRec.length - 1; i >= 0; i--) { const v = numero((mRec[i].vit || {})[campo]); if (v != null) return v; } return null; };
  const fc = ultV('fc'); if (fc != null) { if (fc > 100) add('Cardiologia', 'amarelo', 'Frequência de repouso alta (' + fc + ' bpm)', 'Acima de 100 em repouso merece avaliação (febre, anemia, tireoide, cafeína, arritmia).', 'SBC'); else if (fc < 50) add('Cardiologia', 'amarelo', 'Frequência de repouso baixa (' + fc + ' bpm)', 'Abaixo de 50 sem ser atleta, ou com tontura, merece ECG.', 'SBC'); }
  const sp = ultV('spo2'); if (sp != null && sp < 92) { add('Pneumologia', 'vermelho', 'Saturação baixa (' + sp + '%)', 'Abaixo de 92% em repouso deve ser avaliada por médico; não se exercite até esclarecer.', 'OMS'); bloq(['leve', 'intenso'], 'vermelho', 'saturação < 92%'); }
  const gj = ultV('glic_jejum');
  if (gj != null) { if (gj < 70) { add('Endocrinologia', 'vermelho', 'Glicemia capilar baixa (' + gj + ' mg/dL)', 'Hipoglicemia: trate conforme orientação médica. Após cirurgia bariátrica, hipoglicemia pós-refeição é uma complicação conhecida e deve ser relatada.', 'ADA 2024 / ASMBS'); bloq('intenso', 'vermelho', 'hipoglicemia'); bloq('dieta', 'amarelo'); }
    else if (gj >= 126) add('Endocrinologia', 'amarelo', 'Glicemia capilar em jejum ' + gj + ' mg/dL', 'Repetir e confirmar com exame de laboratório.', 'ADA 2024 / SBD'); else if (gj >= 100) add('Endocrinologia', 'amarelo', 'Glicemia capilar em jejum ' + gj + ' mg/dL (alterada)', 'Faixa de pré-diabetes. Confirme com exame de laboratório.', 'ADA 2024 / SBD'); }

  // ---- LIPÍDIOS
  const ldl = ult(/^ldl/), nhdl = ult(/^nao-hdl|^nao hdl/), hdl = ult(/^hdl/), tg = ult(/^triglic/);
  if (ldl && ldl.n >= 190) add('Cardiologia', 'vermelho', 'LDL muito alto (' + ldl.valor + ')', 'LDL ≥ 190 mg/dL exige avaliação (hipercolesterolemia grave, possível causa genética).', 'Diretriz SBC de Dislipidemias');
  else if (ldl && ldl.n >= 160) add('Cardiologia', 'amarelo', 'LDL alto (' + ldl.valor + ')', 'A meta depende do risco cardiovascular individual, definido pelo médico.', 'Diretriz SBC de Dislipidemias');
  if (tg && tg.n >= 500) { add('Endocrinologia', 'vermelho', 'Triglicérides muito altos (' + tg.valor + ')', 'Acima de 500 mg/dL há risco de pancreatite; procure o médico.', 'Diretriz SBC de Dislipidemias'); bloq('dieta', 'amarelo'); }
  else if (tg && tg.n >= 150) add('Endocrinologia', 'amarelo', 'Triglicérides ' + tg.valor + ' (≥ 150)', 'Confirme se a coleta foi em jejum. Álcool, açúcar e resistência à insulina elevam o valor.', 'Diretriz SBC de Dislipidemias');
  const hdlBaixo = hdl && hdl.n < (sexo === 'F' ? 50 : 40);
  if (hdlBaixo) add('Cardiologia', 'amarelo', 'HDL baixo (' + hdl.valor + ')', 'Atividade física regular e controle de peso ajudam a elevar o HDL.', 'Diretriz SBC de Dislipidemias');
  if (tg && hdl && hdl.n) { const r = r1(tg.n / hdl.n); if (r >= 3) add('Endocrinologia', 'amarelo', 'Relação triglicérides/HDL = ' + r, 'Valores acima de 3 sugerem resistência à insulina (marcador indireto).', 'Literatura (McLaughlin 2003)'); }
  if (nhdl) { const e = ser(/^nao-hdl|^nao hdl/); if (e.pts.length >= 3 && e.pts[e.pts.length - 1].n - e.pts[0].n >= 10) add('Cardiologia', 'info', 'Colesterol não-HDL em alta ao longo das coletas', e.pts.map(p => p.valor).join(' → ') + ' mg/dL.', 'Diretriz SBC de Dislipidemias'); }
  const fam1 = /(pai|m[aã]e|irm[aã]o|irm[aã])\b[^.\n;,]*(infarto|avc|angina|stent|safena|morte s[uú]bita)/i.test(txt('familiar'));
  if (fam1) perg('Cardiologia', 'Tenho parente de primeiro grau com doença do coração: devo medir Lp(a) e ApoB e fazer escore de cálcio?');
  else if (/infarto|avc|morte s[uú]bita/i.test(txt('familiar'))) perg('Cardiologia', 'Há infarto/AVC na família; quem foi e com que idade? (parente de 1º grau antes dos 55 anos homem / 65 mulher conta como história precoce)');

  // ---- GLICOSE
  const a1c = ult(/^hemoglobina glicada/), gl = ult(/^glicose/), insu = ult(/^insulina/), homa = ult(/homa/);
  if (a1c) { if (a1c.n >= 6.5) add('Endocrinologia', 'vermelho', 'HbA1c ' + a1c.valor + '% (faixa de diabetes)', 'Valor ≥ 6,5% precisa de confirmação e conduta médica.', 'ADA 2024 / SBD 2023'); else if (a1c.n >= 5.7) add('Endocrinologia', 'amarelo', 'HbA1c ' + a1c.valor + '% (pré-diabetes)', 'Faixa 5,7–6,4%. Perda de peso e exercício reduzem o risco de progressão.', 'ADA 2024 / SBD 2023');
    else add('Endocrinologia', 'verde', 'HbA1c ' + a1c.valor + '% (' + f(a1c.data) + ')', (ult2(/^hemoglobina glicada/) ? 'Antes: ' + ult2(/^hemoglobina glicada/).valor + '%. ' : '') + 'Atenção: deficiência de ferro e cirurgia bariátrica podem distorcer a HbA1c.', 'ADA 2024'); }
  if (gl && gl.n >= 126) add('Endocrinologia', 'vermelho', 'Glicose ' + gl.valor + ' mg/dL', 'Valor ≥ 126 em jejum precisa de confirmação.', 'ADA 2024'); else if (gl && gl.n >= 100) add('Endocrinologia', 'amarelo', 'Glicose ' + gl.valor + ' mg/dL (100–125)', 'Faixa de pré-diabetes se em jejum.', 'ADA 2024');
  if (homa && homa.n > 2.71) add('Endocrinologia', 'amarelo', 'HOMA-IR ' + homa.valor + ' (resistência à insulina)', 'Valor acima de 2,71 (corte do laudo).', 'Laudo / SBD');
  if (!insu || dias(insu.data, hoje) > 365) { if (imc >= 30 || (a1c && a1c.n >= 5.7)) perg('Endocrinologia', 'Devo repetir insulina de jejum e HOMA-IR para acompanhar a resistência à insulina?'); }
  // síndrome metabólica
  let sm = 0; const smc = [];
  if (cintura && cintura >= (sexo === 'F' ? 88 : 102)) { sm++; smc.push('cintura ' + cintura + ' cm'); }
  if (tg && tg.n >= 150) { sm++; smc.push('triglicérides'); } if (hdlBaixo) { sm++; smc.push('HDL baixo'); }
  const ph = recentes.length ? recentes.reduce((a, m) => a + numero(m.vit.pas), 0) / recentes.length : null;
  if (tratadoHAS || (ph && ph >= 130)) { sm++; smc.push('pressão/tratamento'); } if ((gl && gl.n >= 100) || (a1c && a1c.n >= 5.7) || temDM) { sm++; smc.push('glicose'); }
  if (sm >= 3) add('Endocrinologia', 'amarelo', 'Critérios de síndrome metabólica: ' + sm + ' de 5', smc.join(', ') + '.', 'I Diretriz Brasileira de Síndrome Metabólica / NCEP-ATP III');
  const tsh = ult(/^tsh/); if (tsh && isFora(tsh.flag)) add('Endocrinologia', 'amarelo', 'TSH fora da referência (' + tsh.valor + ')', 'Alterações de tireoide afetam peso, energia e colesterol.', 'SBEM');
  const vd = ult(/vitamina d/); if (vd) { const alvo = bariatrica ? 30 : 20; if (vd.n < 20) add('Endocrinologia', 'amarelo', 'Vitamina D baixa (' + vd.valor + ' ng/mL)', 'Deficiência abaixo de 20.', 'SBEM/SBPC'); else if (vd.n < alvo + (bariatrica ? 0 : 0) || (bariatrica && vd.n < 30)) add('Endocrinologia', 'amarelo', 'Vitamina D ' + vd.valor + ' ng/mL abaixo da meta' + (bariatrica ? ' pós-bariátrica (≥ 30)' : ''), 'Converse sobre reposição; não use dose por conta própria.', 'ASMBS 2019 / SBEM'); }
  if (sexo === 'M') { const t = ult(/testosterona total/); if (t && isFora(t.flag) && /baixo/.test(t.flag)) { add('Urologia/Andrologia', 'amarelo', 'Testosterona total baixa (' + t.valor + ')', 'Repita pela manhã, em jejum, com SHBG/LH. Obesidade e apneia do sono reduzem a testosterona.', 'Endocrine Society 2018 / SBU'); perg('Urologia/Andrologia', 'A testosterona baixa tem relação com peso e sono? Preciso repetir ou investigar?'); } }

  // ---- RIM
  if (tfgU) { const e = ser(/^tfg ckd-epi 2021/), pr = e.pts[0], quedaT = pr && pr !== tfgU ? pr.n - tfgU.n : 0;
    if (tfgU.n < 60) { add('Nefrologia', 'vermelho', 'Filtração renal (TFG) ' + tfgU.valor + ' — abaixo de 60', 'Se persistir por mais de 3 meses, caracteriza doença renal crônica; precisa de avaliação nefrológica.', 'KDIGO 2024'); bloq('dieta', 'amarelo', 'filtração renal reduzida (cuidado com excesso de proteína)'); if (tfgU.n < 30) bloq('intenso', 'vermelho', 'TFG < 30'); }
    else if (tfgU.n < 90) add('Nefrologia', 'amarelo', 'TFG ' + tfgU.valor + ' (60–89)' + (quedaT >= 10 ? ', queda de ' + Math.round(quedaT) + ' pontos desde ' + f(pr.data) : ''), 'Valor ainda aceitável, mas acompanhe a tendência.', 'KDIGO 2024');
    if (quedaT >= 10 && tfgU.n >= 60) perg('Nefrologia', 'A filtração caiu ' + Math.round(quedaT) + ' pontos (' + e.pts.map(p => p.valor).join(' → ') + '). Pode ser medicação (diurético/BRA), hidratação ou proteína? Preciso de cistatina C e relação albumina/creatinina na urina?');
    if ((temHAS || temDM) && !temExame(/albumin.*creatinina|microalbumin|albuminuria/, 12)) perg('Nefrologia', 'Devo medir albuminúria (relação albumina/creatinina na urina) por causa da hipertensão/diabetes?'); }
  const ur = ult(/^ureia/), cr = ult(/^creatinina/); if (ur && cr && cr.n && ur.n / cr.n >= 40 && isFora(ur.flag)) add('Nefrologia', 'amarelo', 'Ureia alta com relação ureia/creatinina ≈ ' + Math.round(ur.n / cr.n), 'Relação > 40 sugere pouca hidratação, excesso de proteína ou uso de diurético.', 'KDIGO');
  const ua = ult(/^acido urico/); if (ua && ua.n >= (sexo === 'F' ? 5.7 : 7.0) - 0.0 && isFora(ua.flag)) add('Reumatologia', 'amarelo', 'Ácido úrico alto (' + ua.valor + ')', 'Diuréticos tiazídicos, álcool e perda rápida de peso podem elevá-lo.', 'SBR');

  // ---- FÍGADO
  const ast = ult(/^tgo|^ast\b|aspartato/), alt = ult(/^tgp|^alt\b|alanina/), plq = ult(/^plaquetas$/);
  if (ast && alt && plq && idade && alt.n > 0 && plq.n) { const pl = plq.n > 1000 ? plq.n / 1000 : plq.n, fib4 = r2(idade * ast.n / (pl * Math.sqrt(alt.n)));
    if (fib4 >= 2.67) add('Hepatologia', 'vermelho', 'FIB-4 = ' + fib4 + ' (risco alto de fibrose)', 'Procure o hepatologista; elastografia indicada.', 'AASLD 2023 / EASL'); else if (fib4 >= 1.3) add('Hepatologia', 'amarelo', 'FIB-4 = ' + fib4 + ' (indeterminado)', 'Considere elastografia, principalmente com esteatose.', 'AASLD 2023 / EASL'); else add('Hepatologia', 'verde', 'FIB-4 = ' + fib4 + ' (baixo risco de fibrose)', 'Calculado com idade, TGO, TGP e plaquetas (' + f(alt.data) + ').', 'AASLD 2023 / EASL'); }
  if (alt && isFora(alt.flag)) add('Hepatologia', 'amarelo', 'TGP/ALT alterada (' + alt.valor + ')', 'Gordura no fígado é a causa mais comum em quem tem excesso de peso.', 'AASLD 2023');
  const imgEst = coletas.some(c => c.marcadores.some(k => /esteatose|hepatomegalia/i.test(k.nome + ' ' + k.valor)));
  if (imgEst) add('Hepatologia', 'amarelo', 'Imagem com esteatose/hepatomegalia', 'Perda de peso de 7–10% melhora a gordura no fígado.', 'AASLD 2023');

  // ---- HEMATOLOGIA / FERRO
  const ferr = ult(/^ferritina/), hb = ult(/^hemoglobina$/);
  if (ferr) { if (ferr.n < 30) add('Hematologia', 'amarelo', 'Ferritina baixa (' + ferr.valor + ')', 'Abaixo de 30 µg/L indica deficiência de ferro. Investigue a causa (perda de sangue, dieta, má absorção, menstruação).', 'OMS / SBHH'); else if (ferr.n > (sexo === 'F' ? 200 : 300)) add('Hematologia', 'amarelo', 'Ferritina alta (' + ferr.valor + ')', 'Pode refletir reposição, inflamação ou gordura no fígado. Não mantenha ferro sem orientação.', 'SBHH');
    const e = ser(/^ferritina/); if (e.pts.length >= 2 && e.pts[0].n < 30 && ferr.n > 100) perg('Hematologia', 'A ferritina saiu de ' + e.pts[0].valor + ' para ' + ferr.valor + '. Devo manter, reduzir ou parar o ferro? A causa da deficiência original foi investigada?'); }
  if (hb && ((sexo === 'M' && hb.n < 13) || (sexo === 'F' && hb.n < 12))) add('Hematologia', 'amarelo', 'Anemia (hemoglobina ' + hb.valor + ')', 'Investigue deficiência de ferro, B12 e folato.', 'OMS');
  if (hb && ((sexo === 'M' && hb.n > 16.5) || (sexo === 'F' && hb.n > 16))) { add('Hematologia', 'amarelo', 'Hemoglobina alta (' + hb.valor + ')', 'Pode se relacionar com apneia do sono, tabagismo, desidratação ou testosterona.', 'SBHH'); }

  // ---- BARIÁTRICA
  if (bariatrica) {
    const lista = [['B12', /vitamina b12|^b12|cobalamina/], ['folato', /folato|acido folico/], ['ferritina', /^ferritina/], ['vitamina D', /vitamina d/], ['cálcio', /^calcio/], ['PTH', /^pth|paratorm/], ['zinco', /^zinco/], ['cobre', /^cobre/], ['albumina', /^albumina/], ['tiamina (B1)', /tiamina|vitamina b1/], ['vitamina A', /vitamina a$/], ['magnésio', /^magnesio/]];
    const falta = lista.filter(([, re]) => !temExame(re, 12)).map(x => x[0]);
    if (falta.length) { add('Bariatria/Nutrologia', 'amarelo', 'Micronutrientes sem dosagem nos últimos 12 meses: ' + falta.join(', '), 'Após bypass/sleeve, o acompanhamento anual de vitaminas e minerais é recomendado.', 'ASMBS/AACE/TOS 2019 / SBCBM'); perg('Bariatria/Nutrologia', 'Posso fazer o painel anual pós-bariátrico completo (' + falta.join(', ') + ')? Estou usando os suplementos certos?'); }
    const b12 = ult(/vitamina b12|^b12|cobalamina/); if (b12 && b12.n < 300) add('Bariatria/Nutrologia', 'amarelo', 'B12 ' + b12.valor + ' (< 300)', 'Após bariátrica, valores abaixo de 300 pg/mL merecem investigação (ácido metilmalônico).', 'ASMBS 2019');
    const zn = ult(/^zinco/); if (zn && zn.n < 0.7) add('Bariatria/Nutrologia', 'amarelo', 'Zinco baixo (' + zn.valor + ')', 'Deficiência de zinco é comum após derivações.', 'ASMBS 2019');
    const pmin = numero(txt('peso_min')); if (pmin && peso && peso - pmin >= 0.1 * pmin) add('Bariatria/Nutrologia', 'amarelo', 'Reganho de peso de ' + r1(peso - pmin) + ' kg desde o menor peso', 'Reganho acima de 10% do menor peso deve ser avaliado pela equipe bariátrica.', 'SBCBM');
    bloq('dieta', 'amarelo', 'cirurgia bariátrica: plano alimentar deve seguir a equipe (proteína 60–80 g/dia, vitaminas)');
    add('Bariatria/Nutrologia', 'info', 'Cuidados após cirurgia bariátrica', 'Evite anti-inflamatórios (AINEs), mantenha hidratação e proteína adequadas, cuide do álcool (absorção mais rápida) e relate hipoglicemia após refeições.', 'ASMBS 2019');
    perg('Bariatria/Nutrologia', 'Qual meta de proteína diária e de suplementos? Posso usar anti-inflamatórios para a coluna?');
    if (txt('alcool') && !/^(n[aã]o|nunca)/i.test(txt('alcool'))) add('Bariatria/Nutrologia', 'info', 'Álcool após bariátrica', 'Após bypass o pico de álcool no sangue é maior e mais rápido; vale reduzir ou evitar.', 'ASMBS 2019');
  }

  // ---- SONO
  const peso35 = imc >= 35, pescoco = (() => { for (let i = meds.length - 1; i >= 0; i--) { const c = numero((meds[i].an || {}).pescoco); if (c) return c; } return null; })();
  const sn = (k) => /^s/i.test(txt(k)), txtSono = txt('sono');
  const sb = { ronco: sn('ronco') || /ronc/i.test(txtSono) && !/sem ronc/i.test(txtSono), cansaco: sn('cansaco') || /cansa[cç]o|sonol[eê]ncia/i.test(txtSono) && !/sem (cansa|sonol)/i.test(txtSono), obs: sn('apneia_observada'), pa: temHAS, imc: peso35, idade: idade > 50, pescoco: pescoco > 40, homem: sexo === 'M' };
  const sbn = Object.values(sb).filter(Boolean).length;
  if (sbn >= 3) { add('Sono', sbn >= 5 ? 'amarelo' : 'amarelo', 'STOP-Bang ≥ ' + sbn + ' (risco ' + (sbn >= 5 ? 'alto' : 'intermediário') + ' de apneia do sono)', 'Pontos: ' + Object.entries(sb).filter(([, v]) => v).map(([k]) => ({ ronco: 'ronco', cansaco: 'cansaço', obs: 'apneia observada', pa: 'hipertensão', imc: 'IMC>35', idade: 'idade>50', pescoco: 'pescoço>40 cm', homem: 'sexo masculino' }[k])).join(', ') + '. Itens não informados contam como zero.', 'STOP-Bang (Chung 2016) / AASM'); perg('Sono', 'Devo fazer polissonografia? (STOP-Bang ≥ ' + sbn + ')'); }
  const horas = (() => { const v = meds.slice(-7).map(m => numero((m.bem || {}).sono_h)).filter(x => x != null); return v.length >= 3 ? r1(v.reduce((a, b) => a + b, 0) / v.length) : null; })();
  if (horas != null && horas < 6) add('Sono', 'amarelo', 'Média de sono de ' + horas + ' h nas últimas medições', 'Dormir pouco aumenta fome, resistência à insulina e pressão.', 'AASM/SBMS');

  // ---- COMPOSIÇÃO CORPORAL (medições)
  if (imc) {
    const cl = classeIMC(imc);
    add('Medicina do esporte', imc >= 35 ? 'amarelo' : 'info', 'IMC ' + imc + ' (' + cl + ')', 'Peso ' + peso + ' kg' + (h ? ', altura ' + r2(h) + ' m' : '') + '. O IMC não distingue gordura de músculo; use cintura e composição corporal.', 'OMS');
    if (imc < 18.5) { add('Nutrição', 'vermelho', 'IMC abaixo de 18,5', 'Emagrecimento não é indicado. Procure avaliação nutricional.', 'OMS'); bloq('dieta', 'vermelho', 'IMC < 18,5'); }
  }
  if (cintura) { const lim = sexo === 'F' ? [80, 88] : [94, 102]; add('Medicina do esporte', cintura >= lim[1] ? 'amarelo' : 'info', 'Cintura ' + cintura + ' cm' + (cintura >= lim[1] ? ' (risco muito aumentado)' : cintura >= lim[0] ? ' (risco aumentado)' : ''), 'Referência: risco aumentado a partir de ' + lim[0] + ' cm e muito aumentado a partir de ' + lim[1] + ' cm (' + (sexo === 'F' ? 'mulheres' : 'homens') + ').', 'OMS / ABESO'); }
  if (derU.rce && derU.rce >= 0.5) add('Medicina do esporte', 'amarelo', 'Relação cintura/altura ' + derU.rce, 'Acima de 0,5 indica excesso de gordura abdominal.', 'Ashwell 2012 / NICE');
  if (derU.rcq && derU.rcq > (sexo === 'F' ? 0.85 : 0.90)) add('Medicina do esporte', 'amarelo', 'Relação cintura/quadril ' + derU.rcq, 'Acima de ' + (sexo === 'F' ? '0,85' : '0,90') + ' indica risco cardiometabólico.', 'OMS');
  const comBio = meds.filter(m => m.bio && (numero(m.bio.gordura_pct) != null || numero(m.bio.massa_magra) != null));
  const ultBio = comBio[comBio.length - 1];
  if (ultBio) { const b = ultBio.bio, g = numero(b.gordura_pct);
    if (g != null) add('Medicina do esporte', g > (sexo === 'F' ? 32 : 25) ? 'amarelo' : 'info', 'Gordura corporal ' + g + '% (bioimpedância, ' + f(ultBio.data) + ')', 'Faixa de saúde aproximada: ' + (sexo === 'F' ? 'até 32%' : 'até 25%') + '. A bioimpedância varia com hidratação, refeição e exercício: compare sempre nas mesmas condições.', 'ACE / OMS');
    const v = numero(b.visceral); if (v != null && v >= 13) add('Medicina do esporte', 'amarelo', 'Gordura visceral nível ' + v, 'Nível ≥ 13 (escala de bioimpedância) indica excesso de gordura visceral; confirme com o manual do seu aparelho.', 'Fabricantes (escala 1–59)');
    const ec = numero(b.agua_ec), tt = numero(b.agua_total); if (ec && tt && ec / tt > 0.40) add('Medicina do esporte', 'amarelo', 'Água extracelular/total = ' + r2(ec / tt), 'Acima de 0,40 sugere retenção de líquido ou inflamação; repita em jejum e hidratado.', 'Literatura de BIA');
    const af = numero(b.angulo_fase); if (af != null && af < 5) add('Medicina do esporte', 'amarelo', 'Ângulo de fase ' + af + '° (baixo)', 'Valores baixos se associam a menor massa e qualidade celular muscular.', 'Literatura de BIA');
    if (comBio.length >= 2) { const a = comBio[0], z = ultBio, pa = numero(a.an.peso) ?? numero(a.bio.peso), pz = numero(z.an.peso) ?? numero(z.bio.peso), ma = numero(a.bio.massa_magra), mz = numero(z.bio.massa_magra);
      if (pa && pz && ma && mz && pa - pz >= 2 && dias(a.data, z.data) >= 14) { const prop = r1((ma - mz) / (pa - pz) * 100); if (prop >= 30) add('Medicina do esporte', 'amarelo', 'Perda de massa magra: ' + prop + '% do peso perdido', 'De ' + r1(pa - pz) + ' kg perdidos, ' + r1(ma - mz) + ' kg foram massa magra. O ideal é abaixo de 25–30%: reforce proteína e treino de força.', 'ESPEN 2019 / ASMBS'); else add('Medicina do esporte', 'verde', 'Composição na perda de peso', 'Massa magra representa ' + prop + '% do peso perdido, dentro do esperado.', 'ESPEN 2019'); } }
  }
  if (comPeso.length >= 2) { const a = comPeso[comPeso.length - 2], z = ultComp, d = dias(a.data, z.data), pa = numero(a.an.peso), pz = numero(z.an.peso);
    if (d >= 7 && pa && pz) { const sem = r2((pz - pa) / pa * 100 / (d / 7)); if (sem <= -1.5) { add('Nutrição', 'vermelho', 'Perda de peso muito rápida (' + sem + '% por semana)', 'Acima de 1,5% por semana aumenta o risco de perda de músculo, cálculo biliar e desidratação. Reduza o déficit e procure o nutricionista.', 'ABESO / ESPEN'); bloq('dieta', 'amarelo', 'perda de peso muito rápida'); } else if (sem <= -1) add('Nutrição', 'amarelo', 'Perda de peso rápida (' + sem + '% por semana)', 'O ritmo seguro é de 0,5 a 1% por semana.', 'ABESO / ESPEN'); else if (sem < 0) add('Nutrição', 'verde', 'Ritmo de perda de peso ' + sem + '% por semana', sem > -0.5 ? 'Perda gradual (abaixo de 0,5% por semana): segura, porém lenta.' : 'Dentro do ritmo seguro (0,5–1% por semana).', 'ABESO'); }
    const meta = numero(txt('meta')); if (meta && pz) add('Nutrição', 'info', 'Progresso até a meta', 'Peso atual ' + pz + ' kg; meta ' + meta + ' kg; faltam ' + r1(pz - meta) + ' kg.', ''); }
  // aptidão
  if (ultMed) { const t = ultMed.teste || {}, pd = numero(t.preensao_d), pe = numero(t.preensao_e), mx = Math.max(pd || 0, pe || 0);
    if (mx && mx < (sexo === 'F' ? 16 : 27)) add('Medicina do esporte', 'amarelo', 'Força de preensão baixa (' + mx + ' kgf)', 'Abaixo de ' + (sexo === 'F' ? 16 : 27) + ' kgf sugere baixa força muscular.', 'EWGSOP2 2019');
    if (derU.vo2_rockport) add('Medicina do esporte', 'info', 'VO₂máx estimado (Rockport) ' + derU.vo2_rockport + ' mL/kg/min', 'Estimativa; use para comparar com você mesmo ao longo do tempo.', 'Kline 1987');
    if (derU.vo2_cooper) add('Medicina do esporte', 'info', 'VO₂máx estimado (Cooper) ' + derU.vo2_cooper + ' mL/kg/min', 'Estimativa; use para comparar com você mesmo.', 'Cooper 1968');
    const dl = numero((ultMed.bem || {}).dor_lombar); if (dl != null && dl >= 7) { add('Ortopedia/Fisiatria', 'amarelo', 'Dor intensa (' + dl + '/10)', 'Dor forte limita o exercício; evite impacto e procure o ortopedista/fisiatra.', 'SBOT'); bloq('intenso', 'vermelho', 'dor intensa'); bloq('leve', 'amarelo'); } }
  if (/lombar|coluna|h[eé]rnia|artrose|joelho|quadril|ombro/i.test(txt('cirurgias') + ' ' + meu)) { add('Ortopedia/Fisiatria', 'info', 'Limitação articular/coluna informada', 'Prefira atividade de baixo impacto (caminhada, bicicleta, hidroginástica) e fortalecimento do core com orientação profissional.', 'SBOT / SBMEE'); perg('Ortopedia/Fisiatria', 'Quais movimentos devo evitar e quais exercícios de fortalecimento são liberados para minha coluna/articulação?'); }
  if (/anti.?inflamat|ibuprofeno|diclofenaco|naproxeno|cetoprofeno|nimesulida/i.test(medic) && (bariatrica || (tfgU && tfgU.n < 90))) add('Nefrologia', 'amarelo', 'Anti-inflamatório em uso', 'AINEs são desaconselhados após bariátrica (úlcera) e podem reduzir a filtração renal; discuta alternativas.', 'ASMBS / KDIGO');

  // ---- SAÚDE DO HOMEM
  if (sexo === 'M') {
    if (idade >= 50 && !txt('psa_data')) perg('Urologia/Andrologia', 'Já devo fazer avaliação de próstata (PSA e conversa sobre riscos e benefícios)? Início aos 50 anos, ou 45 com história familiar/ascendência africana.');
    else if (idade >= 45 && /pr[oó]stata/i.test(txt('familiar')) && !txt('psa_data')) perg('Urologia/Andrologia', 'Tenho caso de câncer de próstata na família: devo iniciar o PSA aos 45?');
    if (sn('sint_urinarios')) add('Urologia/Andrologia', 'amarelo', 'Sintomas urinários relatados', 'Jato fraco, noctúria e ardência merecem avaliação urológica.', 'SBU');
    if (txt('libido')) perg('Urologia/Andrologia', 'Tenho queixas (' + txt('libido') + '). Podem se relacionar com pressão, remédios, sono, peso ou testosterona?');
    if (temHAS && /hidroclorotiazida|clortalidona|atenolol|metoprolol|propranolol/i.test(medic) && txt('libido')) perg('Urologia/Andrologia', 'Algum dos meus remédios pode afetar a função sexual? Há alternativa?');
  }
  // ---- SAÚDE DA MULHER E GESTAÇÃO
  if (sexo === 'F') {
    if (idade >= 40 && idade <= 74 && !txt('mamografia_data')) perg('Ginecologia', 'Preciso fazer mamografia? (recomendação anual a partir dos 40 anos pela SBM/CBR/FEBRASGO)');
    if (idade >= 25 && idade <= 64 && !txt('papanicolau_data')) perg('Ginecologia', 'Estou em dia com o Papanicolau? (a cada 3 anos após dois normais anuais, de 25 a 64 anos)');
    if (/sim|peri/i.test(txt('menopausa'))) { add('Ginecologia', 'info', 'Menopausa/perimenopausa', 'Aumentam perda de massa magra e óssea e risco cardiovascular: priorize treino de força, proteína, cálcio e vitamina D.', 'NAMS 2022 / SOBRAC'); perg('Ginecologia', 'Preciso de densitometria óssea e avaliação de terapia hormonal?'); if (idade >= 65) perg('Ginecologia', 'Densitometria óssea está em dia?'); }
    if (/sim/i.test(txt('sop'))) add('Ginecologia', 'info', 'SOP informada', 'A SOP se associa a resistência à insulina; a perda de 5–10% do peso melhora ciclos e metabolismo.', 'Diretriz internacional de SOP 2023');
    if (/estr[oó]gen|combinad|anticoncepcional|p[ií]lula|adesivo|anel/i.test(txt('contraceptivo')) && temHAS) { add('Ginecologia', 'amarelo', 'Contraceptivo com estrogênio e hipertensão', 'Métodos combinados são restritos em hipertensas; confirme se o seu método é seguro.', 'OMS Critérios de Elegibilidade 2015'); perg('Ginecologia', 'Meu método contraceptivo é seguro com hipertensão?'); }
    if (sexo === 'F' && !menopausaSim(txt) && ferr && ferr.n < 30) perg('Ginecologia', 'Meu fluxo menstrual pode explicar a ferritina baixa?');
    const tent = /tentando/.test(gest);
    if (tent || gestante) {
      if (RE_BRA_IECA.test(medic) || /estatina|sinvastatina|atorvastatina|rosuvastatina/i.test(medic)) { add('Obstetrícia', 'vermelho', tent ? 'Medicamento incompatível com gestação em uso' : 'Medicamento contraindicado na gestação em uso', 'BRA/IECA (final em "-sartana"/"-pril") e estatinas não devem ser usados na gestação. Fale com o médico ou obstetra imediatamente, sem suspender por conta própria.', 'FEBRASGO / ACOG'); perg('Obstetrícia', 'Meu remédio (' + medic.slice(0, 60) + ') é seguro na gestação? Qual alternativa?'); }
      if (bariatrica) { const tc = txt('cirurgia_data'); add('Obstetrícia', 'amarelo', 'Gestação após cirurgia bariátrica', 'Recomenda-se aguardar 12 a 18 meses após a cirurgia para engravidar, com acompanhamento nutricional e suplementação. Evite o teste de sobrecarga com glicose (risco de dumping): use alternativa.', 'ASMBS / ACOG / SBCBM'); perg('Obstetrícia', 'Como será o rastreio de diabetes gestacional após bariátrica, sem o teste de sobrecarga?'); }
      if (tent) { add('Obstetrícia', 'amarelo', 'Planejando engravidar', 'Consulta pré-concepcional, ácido fólico (dose definida pelo médico; em obesidade costuma ser maior), controle de pressão e glicemia e revisão de medicamentos.', 'FEBRASGO / OMS'); bloq('dieta', 'amarelo', 'pré-concepção'); }
    }
    if (gestante) {
      bloq(['intenso', 'dieta'], 'vermelho', 'gestação'); bloq('leve', 'amarelo', 'gestação');
      let ig = ''; if (txt('dum') && /^\d{4}-\d{2}-\d{2}$/.test(txt('dum'))) { const sem = Math.floor(dias(txt('dum'), hoje) / 7); ig = sem >= 0 && sem <= 45 ? sem + ' semanas (' + (sem < 14 ? '1º' : sem < 28 ? '2º' : '3º') + ' trimestre)' : ''; if (sem >= 24 && sem <= 28) perg('Obstetrícia', 'Estou na janela do rastreio de diabetes gestacional (24–28 semanas)?'); }
      add('Obstetrícia', 'vermelho', 'Gestante: emagrecimento ativo não é indicado' + (ig ? ' · idade gestacional ' + ig : ''), 'O foco passa a ser o pré-natal e o ganho de peso adequado. Dieta para emagrecer e treino intenso devem ser suspensos; exercício leve a moderado costuma ser recomendado, se o obstetra liberar.', 'FEBRASGO / ACOG / IOM');
      const pp = numero(txt('peso_pregestacional')), imcPre = pp && h ? r1(pp / (h * h)) : null;
      if (imcPre) { const faixa = imcPre < 18.5 ? '12,5–18 kg' : imcPre < 25 ? '11,5–16 kg' : imcPre < 30 ? '7–11,5 kg' : '5–9 kg'; add('Obstetrícia', 'info', 'Ganho de peso recomendado: ' + faixa, 'Com IMC pré-gestacional de ' + imcPre + ' (' + classeIMC(imcPre) + '), conforme a tabela do IOM; o obstetra individualiza.', 'IOM 2009 / Ministério da Saúde'); }
      add('Obstetrícia', 'info', 'Sinais de alerta na gestação', 'Sangramento, perda de líquido, dor abdominal forte, dor de cabeça intensa, inchaço súbito, alteração visual ou redução dos movimentos do bebê: procure atendimento obstétrico.', 'Ministério da Saúde');
      perg('Obstetrícia', 'Quais atividades físicas estão liberadas para mim e quais sinais devem me fazer parar?');
    }
    if (/amamentando/.test(gest)) { bloq('dieta', 'amarelo', 'amamentação: déficit calórico só moderado e após acompanhamento'); add('Nutrição', 'amarelo', 'Amamentação', 'Evite dietas restritivas; perda de até 0,5 kg/semana costuma ser segura após o 2º mês, mantendo hidratação e ingestão calórica adequada.', 'ACOG / Ministério da Saúde'); }
  }
  if (idade != null && idade < 18) { add('Pediatria', 'vermelho', 'Menor de 18 anos', 'Planos de emagrecimento devem ser conduzidos por pediatra/endocrinologista pediátrico.', 'SBP'); bloq('dieta', 'vermelho', 'menor de 18 anos'); }
  // ---- Rastreio colorretal
  const cr1 = /intestin|c[oó]lon|reto\b|retal|p[oó]lipo/i.test(txt('familiar'));
  if (cr1) { add('Gastroenterologia', 'amarelo', 'Histórico familiar de câncer colorretal/pólipos', 'A colonoscopia costuma ser indicada a partir dos 40 anos ou 10 anos antes da idade do diagnóstico do familiar, e repetida em intervalos menores.', 'USMSTF 2020 / SBCP'); if (!txt('colonoscopia_data') || /nunca/i.test(txt('colonoscopia_data'))) perg('Gastroenterologia', 'Devo fazer colonoscopia agora, dado o histórico familiar (câncer de intestino/pólipos)?'); }
  else if (idade >= 45 && (!txt('colonoscopia_data') || /nunca/i.test(txt('colonoscopia_data')))) perg('Gastroenterologia', 'Devo iniciar o rastreio de câncer colorretal (a partir dos 45 anos)?');
  if (ferr && ferr.n < 30 && sexo === 'M' && !bariatrica) perg('Gastroenterologia', 'Ferritina baixa em homem sem causa clara: preciso investigar perda de sangue digestiva (endoscopia/colonoscopia)?');
  if (ferr && ser(/^ferritina/).pts[0].n < 30 && bariatrica && cr1) perg('Gastroenterologia', 'A ferropenia pode ser só pela cirurgia bariátrica, mas com histórico familiar vale investigar o intestino?');

  // ---- generic: fora da referência na última coleta de laboratório
  const labs = coletas.filter(c => /lab/i.test(c.tipo)).sort((a, b) => a.data.localeCompare(b.data)), ul = labs[labs.length - 1];
  if (ul) { const fora = ul.marcadores.filter(k => isFora(k.flag)); if (fora.length) add('Geral', 'info', 'Fora da referência do laudo em ' + f(ul.data) + ' (' + fora.length + ')', fora.map(k => k.nome + ' ' + k.valor + ' ' + (k.unidade || '') + ' (' + k.flag + ')').join('; ') + '.', 'Laudo'); }
  const ck = ult(/^ck total/); if (ck && isFora(ck.flag)) { add('Medicina do esporte', 'amarelo', 'CK elevada (' + ck.valor + ' U/L)', (ser(/^ck total/).pts.length > 1 ? 'Alta em mais de uma coleta (' + ser(/^ck total/).pts.map(p => p.valor).join(' → ') + '). ' : '') + 'Exercício intenso nos 3–7 dias anteriores, estatinas, álcool e hipotireoidismo podem explicar; repita em repouso.', 'SBPC'); perg('Medicina do esporte', 'Devo repetir a CK após 7 dias sem exercício intenso e investigar outras causas?'); }

  // ---- sensações registradas na agenda (pilates e treinos)
  const agF = (ctx.agenda || []).filter(s => s.status === 'feita');
  const recAg = agF.filter(s => dias(s.data, hoje) <= 30 && dias(s.data, hoje) >= 0);
  const alar = recAg.filter(s => (s.sensacoes || []).some(t => TAGS_ALARME.includes(t)));
  if (alar.length) { add('Cardiologia', 'vermelho', 'Sintoma de alerta durante/após atividade (' + alar.map(s => f(s.data)).join(', ') + ')', 'Dor no peito, falta de ar desproporcional, palpitação ou mal-estar durante o exercício exigem avaliação médica antes de continuar. Avise a cardiologista.', 'ACSM / SBC');
    bloq(['leve', 'intenso'], 'vermelho', 'sintoma de alerta registrado na agenda'); perg('Cardiologia', 'Tive sintoma durante a atividade (' + [...new Set(alar.flatMap(s => s.sensacoes.filter(t => TAGS_ALARME.includes(t))))].join(', ') + '). Preciso rever o limite de esforço antes de continuar?'); }
  const tont = recAg.filter(s => (s.sensacoes || []).includes('tontura'));
  if (tont.length >= 2) { add('Cardiologia', 'amarelo', 'Tontura em ' + tont.length + ' atividades no último mês', 'Em quem usa anti-hipertensivo/diurético pode indicar pressão baixa, desidratação ou hipoglicemia após bypass. Meça a pressão antes e depois e leve os registros à consulta.', 'SBC'); perg('Cardiologia', 'Tenho tido tontura ao me exercitar. Meu remédio de pressão ou a hidratação podem ser a causa?'); }
  const dorF = recAg.filter(s => numero(s.dor_depois) >= 7 && dias(s.data, hoje) <= 14);
  if (dorF.length) { add('Ortopedia/Fisiatria', 'amarelo', 'Dor forte após atividade (' + dorF.length + ' vez' + (dorF.length > 1 ? 'es' : '') + ' em 14 dias)', 'Dor de 7/10 ou mais após exercício pede ajuste de carga e avaliação do ortopedista/fisiatra.', 'SBOT'); bloq('intenso', 'vermelho', 'dor forte após atividade'); }

  // ---- Apple Saúde (relógio/iPhone): frequência cardíaca, HRV, oxigênio, sono, atividade, treinos e alertas do relógio
  const ap = ctx.apple;
  if (ap && ap.dias && Object.keys(ap.dias).length) {
    const dd = (n) => Regras_addDias(hoje, -n), r1b = (x) => Math.round(x * 10) / 10;
    const rh14 = apMedia(ap, 'fc_repouso', dd(14), hoje), rhBase = apMedia(ap, 'fc_repouso', dd(60), dd(15));
    if (rh14 && rh14.n >= 4) {
      if (rh14.m > 100) add('Cardiologia', 'amarelo', 'FC de repouso do relógio alta (' + Math.round(rh14.m) + ' bpm nos últimos 14 dias)', 'Acima de 100 em repouso merece avaliação (febre, anemia, tireoide, cafeína, desidratação, arritmia).', 'SBC');
      else if (rhBase && rhBase.n >= 8 && rh14.m - rhBase.m >= 7) add('Cardiologia', 'amarelo', 'FC de repouso subiu ' + Math.round(rh14.m - rhBase.m) + ' bpm em relação ao mês anterior', 'Média de ' + Math.round(rhBase.m) + ' para ' + Math.round(rh14.m) + ' bpm. Pode refletir doença, pouco sono, desidratação, excesso de treino, estresse ou mudança de medicação. Reduza a carga se persistir e leve à consulta.', 'Literatura de monitoramento de treino');
      else if (rhBase && rhBase.n >= 8 && rhBase.m - rh14.m >= 3) add('Cardiologia', 'verde', 'FC de repouso em queda (' + Math.round(rhBase.m) + ' → ' + Math.round(rh14.m) + ' bpm)', 'Sinal de melhor condicionamento cardiovascular.', 'Literatura de condicionamento');
      if (rh14.m < 50) add('Cardiologia', 'amarelo', 'FC de repouso do relógio baixa (' + Math.round(rh14.m) + ' bpm)', 'Abaixo de 50 sem ser atleta, ou com tontura, merece ECG.', 'SBC');
    }
    const hv14 = apMedia(ap, 'hrv', dd(14), hoje), hvBase = apMedia(ap, 'hrv', dd(60), dd(15));
    if (hv14 && hvBase && hv14.n >= 4 && hvBase.n >= 8 && hv14.m <= hvBase.m * 0.8) add('Medicina do esporte', 'amarelo', 'HRV caiu ' + Math.round((1 - hv14.m / hvBase.m) * 100) + '% em relação ao mês anterior', 'Queda de HRV (' + Math.round(hvBase.m) + ' → ' + Math.round(hv14.m) + ' ms) costuma indicar estresse, sono ruim, doença ou recuperação insuficiente. Priorize descanso.', 'Literatura de HRV');
    const sp = apSerie(ap, 'spo2_min').filter(p => p.x >= dd(14));
    if (sp.length && Math.min(...sp.map(p => p.y)) < 90) add('Sono', 'amarelo', 'Saturação de oxigênio do relógio chegou a ' + Math.min(...sp.map(p => p.y)) + '% nos últimos 14 dias', 'Leituras do relógio têm margem de erro (movimento, tatuagem, ajuste). Se repetir, confirme com oxímetro de dedo e pergunte ao médico, principalmente com ronco/apneia.', 'OMS / AASM');
    const sn = apMedia(ap, 'sono_h', dd(14), hoje);
    if (sn && sn.n >= 5) { if (sn.m < 6) add('Sono', 'amarelo', 'Sono médio do relógio: ' + r1b(sn.m) + ' h nos últimos 14 dias', 'Dormir menos de 6 h aumenta fome, resistência à insulina e pressão.', 'AASM/SBMS'); else if (sn.m >= 7) add('Sono', 'verde', 'Sono médio do relógio: ' + r1b(sn.m) + ' h', 'Dentro da faixa recomendada (7–9 h).', 'AASM/SBMS'); }
    const pa14 = apMedia(ap, 'passos', dd(14), hoje); if (pa14 && pa14.n >= 5) add('Medicina do esporte', pa14.m < 4000 ? 'amarelo' : pa14.m >= 7000 ? 'verde' : 'info', 'Passos: média de ' + Math.round(pa14.m) + ' por dia (14 dias)', pa14.m < 4000 ? 'Abaixo de 4.000 passos é considerado sedentário; aumente aos poucos, dentro do esforço leve liberado.' : pa14.m >= 7000 ? 'Bom nível de movimento diário.' : 'Meta gradual: 7.000 passos por dia.', 'Paluch 2022 / OMS');
    const ex7 = apSerie(ap, 'exercicio_min').filter(p => p.x > dd(7)).reduce((a, p) => a + p.y, 0); if (ex7) add('Medicina do esporte', 'info', 'Exercício na última semana: ' + Math.round(ex7) + ' min', 'Meta da OMS: 150 min por semana de atividade moderada (alcance gradualmente, dentro do esforço liberado).', 'OMS 2020');
    // treinos do relógio × zona de frequência cardíaca (esforço leve ≈ até 63% da FC máxima estimada)
    const recT = (ap.treinos || []).filter(t => t.data >= dd(14) && t.fc_media);
    if (recT.length && idade) { const fcMax = 220 - idade, vig = recT.filter(t => t.fc_media / fcMax >= 0.77), pico = recT.filter(t => t.fc_max && t.fc_max / fcMax >= 0.95);
      const z = recT.map(t => zonaFC(t.fc_media, idade).pct), mz = Math.round(z.reduce((a, b) => a + b, 0) / z.length);
      add('Medicina do esporte', vig.length || pico.length ? 'amarelo' : 'verde', 'Treinos do relógio: FC média ≈ ' + mz + '% da máxima estimada (' + fcMax + ' bpm)', vig.length ? 'Em ' + vig.length + ' treino(s) a FC média ficou em zona vigorosa (≥ 77%), acima do esforço leve liberado. Reduza a intensidade ou confirme o limite com a cardiologista.' : pico.length ? 'Houve pico de FC acima de 95% da máxima estimada em ' + pico.length + ' treino(s). Confirme o limite com a cardiologista.' : 'Dentro do esforço leve a moderado (estimativa pela fórmula 220 − idade; é uma aproximação).', 'ACSM 2021');
      if (vig.length || pico.length) { bloq('intenso', 'vermelho', 'treino do relógio com FC em zona vigorosa'); perg('Cardiologia', 'Meu relógio mostrou FC média/pico alto em alguns treinos (' + recT.map(t => t.fc_media + '/' + (t.fc_max || '?')).slice(0, 3).join(', ') + ' bpm). Qual é o meu limite de FC no exercício?'); } }
    // alertas gerados pelo próprio relógio
    const evs = (ap.eventos || []).filter(e => e.data >= dd(30)), irr = evs.filter(e => /irregular/i.test(e.tipo));
    if (evs.length) { add('Cardiologia', irr.length >= 2 ? 'vermelho' : 'amarelo', 'O relógio emitiu ' + evs.length + ' alerta(s) cardíaco(s) em 30 dias', [...new Set(evs.map(e => e.tipo))].join(', ') + ' (' + evs.map(e => f(e.data)).slice(0, 4).join(', ') + '). São avisos do relógio, não diagnóstico: leve à cardiologista.', 'Apple Watch / SBC');
      perg('Cardiologia', 'O relógio avisou "' + [...new Set(evs.map(e => e.tipo))].join('; ') + '" em ' + evs.map(e => f(e.data)).slice(0, 3).join(', ') + '. Preciso de Holter/ECG?'); if (irr.length >= 2) bloq('intenso', 'vermelho', 'alertas repetidos de ritmo irregular no relógio'); }
    for (const c of cruzamentos(ctx)) add('Cruzamentos', 'info', c.titulo, c.texto, 'Dados do relógio × agenda');
  }

  // ---- exame novo/limite: nada mais. Bandeiras gerais de dieta
  if (bariatrica && !motivos.dieta.length) bloq('dieta', 'amarelo');

  // ---- semáforo
  const cor = (n) => COR_ORD[n];
  const geral = lib.leve === 2 ? 'vermelho' : (lib.intenso === 2 || lib.dieta === 2 || lib.leve === 1 || lib.intenso === 1 || lib.dieta === 1) ? 'amarelo' : 'verde';
  const ordemNivel = { vermelho: 0, amarelo: 1, info: 2, verde: 3 };
  A.sort((x, y) => ordemNivel[x.nivel] - ordemNivel[y.nivel]);
  const resumo = [];
  if (lib.leve === 2) resumo.push('Atividade leve: aguardar avaliação médica (' + motivos.leve.join('; ') + ').');
  const liberacao = {
    leve: { cor: cor(lib.leve), motivos: motivos.leve, texto: lib.leve === 2 ? 'Não iniciar atividade antes de avaliação médica.' : lib.leve === 1 ? 'Caminhada leve (consegue conversar), mobilidade e bicicleta/hidroginástica sem impacto, sem sintomas e com liberação do médico.' : 'Atividade leve liberada, com progressão gradual.' },
    intenso: { cor: cor(lib.intenso), motivos: motivos.intenso, texto: lib.intenso === 2 ? 'Treino moderado a intenso, HIIT, impacto e força pesada só após liberação médica.' : lib.intenso === 1 ? 'Treino moderado só com progressão gradual e supervisão; confirme a liberação médica.' : 'Treino moderado a intenso liberado, com progressão gradual.' },
    dieta: { cor: cor(lib.dieta), motivos: motivos.dieta, texto: lib.dieta === 2 ? 'Não fazer dieta para emagrecer agora.' : lib.dieta === 1 ? 'Reeducação alimentar com acompanhamento profissional; sem jejum prolongado, dieta restritiva ou suplemento por conta própria.' : 'Déficit calórico moderado e sustentável liberado (0,5–1% do peso por semana).' },
  };
  return { data: hoje, versao: 1, semaforo: { cor: geral, motivo: [].concat(motivos.leve, motivos.intenso, motivos.dieta).filter((v, i, a) => a.indexOf(v) === i).join('; ') || 'Sem restrições identificadas pelas regras.' },
    liberacao, achados: A, perguntas: Q, pendencias: P, calculos: { imc, imc_classe: imc ? classeIMC(imc) : null, peso, altura_m: h, cintura, idade, stop_bang: sbn, ...(Object.keys(derU).length ? { ultima_medicao: derU } : {}) },
    base: { coletas: coletas.length, coletas_validadas: coletas.length - naoVal, medicoes: meds.length } };
}
function menopausaSim(txt) { return /sim|peri/i.test(txt('menopausa')); }

// ---------------------------------------------------------------- tendências e insights (aba Evolução)
// pol: 'menor' (menor é melhor), 'maior' (maior é melhor), 'faixa' (melhor dentro da referência)
const TRACK_EX = [
  ['Glicose e insulina', [['hba1c', 'HbA1c', /^hemoglobina glicada/, 'menor'], ['glicose', 'Glicose', /^glicose/, 'menor'], ['insulina', 'Insulina', /^insulina/, 'menor'], ['homa', 'HOMA-IR', /homa/, 'menor']]],
  ['Lipídios', [['ldl', 'LDL', /^ldl/, 'menor'], ['naohdl', 'Não-HDL', /^nao.hdl/, 'menor'], ['hdl', 'HDL', /^hdl/, 'maior'], ['tg', 'Triglicérides', /^triglic/, 'menor']]],
  ['Rim', [['creat', 'Creatinina', /^creatinina/, 'menor'], ['tfg', 'TFG (CKD-EPI 2021)', /^tfg ckd-epi 2021/, 'maior'], ['ureia', 'Ureia', /^ureia/, 'menor'], ['urico', 'Ácido úrico', /^acido urico/, 'menor']]],
  ['Fígado e músculo', [['tgp', 'TGP (ALT)', /^tgp|^alt\b/, 'menor'], ['tgo', 'TGO (AST)', /^tgo|^ast\b/, 'menor'], ['ck', 'CK', /^ck total/, 'menor']]],
  ['Ferro, sangue e vitaminas', [['ferritina', 'Ferritina', /^ferritina/, 'faixa'], ['hb', 'Hemoglobina', /^hemoglobina$/, 'faixa'], ['vitd', 'Vitamina D', /vitamina d/, 'maior'], ['b12', 'Vitamina B12', /vitamina b12|^b12/, 'maior'], ['zinco', 'Zinco', /^zinco/, 'maior'], ['homoc', 'Homocisteína', /^homocisteina/, 'menor']]],
  ['Tireoide e inflamação', [['tsh', 'TSH', /^tsh/, 'faixa'], ['pcr', 'PCR ultrassensível', /^pcr/, 'menor']]],
];
const TRACK_MED = [['peso', 'Peso', 'kg', 'menor', (m) => numero((m.an || {}).peso)], ['cintura', 'Cintura', 'cm', 'menor', (m) => numero((m.an || {}).cintura)], ['imc', 'IMC', '', 'menor', (m, d) => d.imc],
  ['gordura', 'Gordura corporal', '%', 'menor', (m, d) => d.gordura_pct], ['mm', 'Massa magra', 'kg', 'maior', (m, d) => d.massa_magra], ['visc', 'Gordura visceral', 'nível', 'menor', (m) => numero((m.bio || {}).visceral)],
  ['pas', 'Pressão sistólica', 'mmHg', 'menor', (m) => numero((m.vit || {}).pas)], ['pad', 'Pressão diastólica', 'mmHg', 'menor', (m) => numero((m.vit || {}).pad)], ['fc', 'FC de repouso', 'bpm', 'menor', (m) => numero((m.vit || {}).fc)],
  ['sono', 'Sono', 'h', 'maior', (m) => numero((m.bem || {}).sono_h)]];
const COMENT = {
  tfg: { piorou: 'Queda contínua da filtração: leve ao médico (medicação, hidratação e proteína podem influenciar; cistatina C e albuminúria ajudam).' },
  creat: { piorou: 'Subiu mesmo com perda de peso, o que pesa mais; confirme com o médico.' },
  ferritina: { melhorou: 'Saiu da deficiência; confirme com o médico se deve manter a reposição.', piorou: 'Aumento acentuado: pode ser reposição, inflamação ou gordura no fígado.' },
  hba1c: { melhorou: 'Controle glicêmico melhorou (ferro baixo e bariátrica podem distorcer a HbA1c).' },
  tg: { piorou: 'Triglicérides subindo: veja jejum, álcool, açúcar e diuréticos.' }, hdl: { piorou: 'HDL em queda: atividade física regular ajuda a elevar.' },
  ck: { piorou: 'CK acima da referência: repetir após 7 dias sem esforço intenso.' }, homa: { melhorou: 'Resistência à insulina diminuiu.' },
  peso: { melhorou: 'Peso em queda.' }, mm: { piorou: 'Massa magra caindo: reforce proteína e treino de força.' }, cintura: { melhorou: 'Cintura diminuindo: gordura abdominal em queda.' },
};
const TRACK_AP = [['passos', 'Passos por dia', 'passos', 'maior', 'media'], ['fc_repouso', 'FC de repouso', 'bpm', 'menor', 'media'], ['hrv', 'HRV (SDNN)', 'ms', 'maior', 'media'], ['sono_h', 'Sono', 'h', 'maior', 'media'],
  ['sono_profundo_h', 'Sono profundo', 'h', 'maior', 'media'], ['spo2_med', 'Oxigênio (SpO₂)', '%', 'maior', 'media'], ['vo2', 'VO₂máx (relógio)', 'mL/kg/min', 'maior', 'media'], ['exercicio_min', 'Exercício (min/sem.)', 'min', 'maior', 'soma'],
  ['kcal_ativa', 'Energia ativa por dia', 'kcal', 'maior', 'media'], ['vel_marcha_kmh', 'Velocidade de marcha', 'km/h', 'maior', 'media'], ['assimetria_pct', 'Assimetria da marcha', '%', 'menor', 'media'], ['estabilidade_pct', 'Estabilidade da marcha', '%', 'maior', 'media'],
  ['fc_recuperacao', 'Recuperação da FC (1 min)', 'bpm', 'maior', 'media']];
function tendencias(coletas, medicoes, perfil, hoje, apple) {
  hoje = hoje || new Date().toISOString().slice(0, 10);
  const S = montarSeries(coletas || []), meds = (medicoes || []).slice().sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')));
  const faixaDe = limites;
  const meses = (a, b) => Math.max(1, Math.round(dias(a, b) / 30.4));
  const fmt = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
  const cartoes = [];
  function cartao(grupo, id, rot, un, pol, pts, faixa, chave, ref) {
    pts = pts.filter(p => p.y != null); if (!pts.length) return;
    const a = pts[0], z = pts[pts.length - 1], c = { grupo, id, chave, ref, rot, un, pol, pts, faixa, ultimo: z, anterior: pts.length > 1 ? pts[pts.length - 2] : null, primeiro: a, status: 'unico', delta: 0, pct: 0, texto: '', fora: !!z.fora };
    if (pts.length > 1) {
      c.delta = z.y - a.y; c.pct = a.y ? (z.y - a.y) / Math.abs(a.y) : 0;
      if (pol === 'faixa' && faixa) { const d = (v) => faixa[0] != null && v < faixa[0] ? faixa[0] - v : faixa[1] != null && v > faixa[1] ? v - faixa[1] : 0, da = d(a.y), dz = d(z.y);
        c.status = da === dz ? (dz === 0 ? 'estavel' : 'estavel') : dz < da ? 'melhorou' : 'piorou'; if (da > 0 && dz === 0) c.status = 'melhorou'; if (da === 0 && dz > 0) c.status = 'piorou'; }
      else if (Math.abs(c.pct) < 0.03 || (grupo !== 'Medições corporais' && !a.fora && !z.fora && Math.abs(c.pct) < 0.2)) c.status = 'estavel'; // variação pequena e sempre dentro da referência não é tendência
      else c.status = (c.delta < 0) === (pol === 'menor') ? 'melhorou' : 'piorou';
      const verbo = { melhorou: 'melhorou', piorou: 'piorou', estavel: 'ficou estável' }[c.status];
      c.texto = rot + ' ' + verbo + ': ' + pts.map(p => fmt(p.y)).join(' → ') + (un ? ' ' + un : '') + ' (' + (c.delta >= 0 ? '+' : '−') + fmt(Math.abs(c.delta)) + ', ' + (c.pct >= 0 ? '+' : '−') + Math.round(Math.abs(c.pct) * 100) + '% em ' + meses(a.x, z.x) + ' mes' + (meses(a.x, z.x) > 1 ? 'es' : '') + ').';
      const k = COMENT[id] && COMENT[id][c.status]; if (k) c.texto += ' ' + k;
    } else c.texto = rot + ': ' + fmt(z.y) + (un ? ' ' + un : '') + ' em ' + z.x.split('-').reverse().join('/') + ' (um único registro).';
    if (z.fora) c.texto += ' Último valor fora da referência.';
    cartoes.push(c);
  }
  for (const [grupo, lista] of TRACK_EX) for (const [id, rot, re, pol] of lista) {
    let e = null, chave = null; for (const [nome, s] of S) if (re.test(nome)) { e = s; chave = nome; break; } if (!e) continue;
    const pts = e.pts.filter(p => p.n != null).map(p => ({ x: p.data, y: p.n, valor: p.valor, fora: isFora(p.flag) }));
    cartao(grupo, id, rot, e.un, pol, pts, faixaDe(e.pts[e.pts.length - 1].ref), chave, e.pts[e.pts.length - 1].ref);
  }
  const dm = meds.map(m => ({ m, d: derivados(m, perfil || {}, m.data) }));
  for (const [id, rot, un, pol, fn] of TRACK_MED) cartao('Medições corporais', id, rot, un, pol, dm.map(({ m, d }) => ({ x: m.data, y: fn(m, d), valor: fn(m, d) })), null);

  if (apple && apple.dias) for (const [campo, rot, un, pol, modo] of TRACK_AP) { // médias (ou somas) semanais do relógio
    const sem = {}; for (const p of apSerie(apple, campo)) { const k = inicioSemana(p.x); (sem[k] = sem[k] || []).push(p.y); }
    const pts = Object.entries(sem).sort().map(([k, v]) => { const y = modo === 'soma' ? v.reduce((a, b) => a + b, 0) : v.reduce((a, b) => a + b, 0) / v.length; return { x: k, y: Math.round(y * 10) / 10, valor: y }; });
    if (pts.length) cartao('Apple Saúde (relógio)', 'ap_' + campo, rot, un, pol, pts, null);
  }
  // ---- insights cruzados e de leitura
  const I = []; const add = (tipo, titulo, texto, peso, g) => I.push({ tipo, titulo, texto, peso: peso || 0, g: g || null }); // g = série para o mini gráfico do insight
  for (const c of cartoes) {
    if (c.status === 'piorou') add(c.fora ? 'piora' : 'atencao', c.rot + ' piorou', c.texto, c.fora ? 90 : 60 + Math.min(30, Math.abs(c.pct) * 100), c);
    else if (c.status === 'melhorou') add('melhora', c.rot + ' melhorou', c.texto, 40 + Math.min(30, Math.abs(c.pct) * 100), c);
    else if (c.fora && c.pts.length > 1) add('atencao', c.rot + ' segue fora da referência', c.texto, 70, c);
    else if (c.fora) add('atencao', c.rot + ' fora da referência', c.texto, 65, c);
  }
  const tg = S.get(norm('Triglicérides')), hdl = [...S].find(([n]) => /^hdl/.test(n));
  if (tg && hdl) { const rat = []; for (const p of tg.pts) { const h = hdl[1].pts.find(q => q.data === p.data); if (h && h.n && p.n != null) rat.push({ x: p.data, r: Math.round(p.n / h.n * 100) / 100 }); }
    if (rat.length >= 2) { const a = rat[0], z = rat[rat.length - 1], g = { rot: 'Relação triglicérides/HDL', un: '', pts: rat.map(p => ({ x: p.x, y: p.r, fora: p.r >= 3 })), faixa: null }; if (z.r - a.r >= 0.5) add('atencao', 'Relação triglicérides/HDL subiu', 'De ' + fmt(a.r) + ' para ' + fmt(z.r) + (z.r >= 3 ? '. Acima de 3 sugere resistência à insulina, mesmo com glicose normal.' : '.'), 75, g); else if (a.r - z.r >= 0.5) add('melhora', 'Relação triglicérides/HDL caiu', 'De ' + fmt(a.r) + ' para ' + fmt(z.r) + '.', 45, g); } }
  const labs = (coletas || []).filter(c => /lab/i.test(c.tipo)).sort((a, b) => a.data.localeCompare(b.data));
  if (labs.length >= 2) { const nf = (c) => c.marcadores.filter(k => isFora(k.flag)).length, a = labs[0], z = labs[labs.length - 1];
    add(nf(z) < nf(a) ? 'melhora' : nf(z) > nf(a) ? 'atencao' : 'info', 'Itens fora da referência nos laboratórios', labs.map(c => nf(c) + ' em ' + c.data.split('-').reverse().join('/')).join(' → ') + '.', 35, { rot: 'Itens fora da referência', un: '', pts: labs.map(c => ({ x: c.data, y: nf(c) })), faixa: null }); }
  const cp = dm.filter(x => numero((x.m.an || {}).peso) != null);
  if (cp.length >= 2) { const a = cp[0], z = cp[cp.length - 1], pa = numero(a.m.an.peso), pz = numero(z.m.an.peso), d = dias(a.m.data, z.m.data);
    if (d >= 7) { const sem = Math.round((pz - pa) / pa * 100 / (d / 7) * 100) / 100; add(pz < pa ? 'melhora' : 'atencao', pz < pa ? 'Perda de peso acumulada' : 'Ganho de peso no período', fmt(Math.abs(pz - pa)) + ' kg (' + fmt(Math.abs((pz - pa) / pa * 100)) + '%) em ' + Math.round(d / 7) + ' semanas — ritmo de ' + fmt(Math.abs(sem)) + '% por semana' + (pz < pa ? (Math.abs(sem) > 1 ? ' (acima do ritmo seguro de 0,5–1%).' : Math.abs(sem) < 0.5 ? ' (perda gradual, abaixo de 0,5% por semana; seguro, mas lento).' : ' (dentro do ritmo seguro de 0,5–1%).') : '.'), 80, { rot: 'Peso', un: 'kg', pts: cp.map(x => ({ x: x.m.data, y: numero(x.m.an.peso) })), faixa: null }); } }
  const ultM = meds[meds.length - 1];
  if (!ultM) add('info', 'Sem medições corporais', 'Registre peso, cintura e pressão na aba Medições para acompanhar a evolução.', 20); else if (dias(ultM.data, hoje) > 30) add('atencao', 'Medições desatualizadas', 'A última medição foi há ' + Math.round(dias(ultM.data, hoje)) + ' dias. Meça ao menos uma vez por mês.', 50);
  const ultEx = (coletas || []).map(c => c.data).sort().pop(); if (ultEx && dias(ultEx, hoje) > 180) add('atencao', 'Exames desatualizados', 'O último exame foi há ' + Math.round(dias(ultEx, hoje) / 30.4) + ' meses; converse sobre repetir.', 55);
  I.sort((x, y) => y.peso - x.peso);
  return { cartoes, insights: I };
}

// ---------------------------------------------------------------- agenda de atividades (pilates, treinos, caminhadas)
const TIPOS_AGENDA = { pilates: { rot: 'Pilates', cor: '#7B5EA7' }, treino_a: { rot: 'Treino A', cor: '#1F6F4A' }, treino_b: { rot: 'Treino B', cor: '#2E8B57' }, treino_c: { rot: 'Treino C', cor: '#3C9A6B' }, caminhada: { rot: 'Caminhada', cor: '#1565C0' }, outro: { rot: 'Outra atividade', cor: '#8F5E23' } };
// grupo: pos (bom), neu (neutro), neg (incômodo), alerta (atenção), alarme (parar e procurar atendimento)
const SENSACOES = [['bem', 'Bem-estar', 'pos'], ['disposicao', 'Mais disposição', 'pos'], ['alongado', 'Corpo alongado', 'pos'], ['lombar_aliviada', 'Lombar aliviada', 'pos'], ['sono_melhor', 'Dormi melhor', 'pos'],
  ['cansaco', 'Cansaço', 'neu'], ['dor_muscular', 'Dor muscular tardia', 'neu'], ['lombar_dolorida', 'Lombar dolorida', 'neg'], ['joelho', 'Dor no joelho', 'neg'], ['ombro', 'Dor no ombro', 'neg'], ['pescoco', 'Tensão no pescoço', 'neg'],
  ['tontura', 'Tontura', 'alerta'], ['falta_ar', 'Falta de ar desproporcional', 'alarme'], ['dor_peito', 'Dor ou aperto no peito', 'alarme'], ['palpitacao', 'Palpitação', 'alarme'], ['mal_estar', 'Suor frio / mal-estar', 'alarme']];
const TAGS_ALARME = SENSACOES.filter(s => s[2] === 'alarme').map(s => s[0]);
const iso = (d) => d.toISOString().slice(0, 10);
const addDias = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const inicioSemana = (s) => { const d = new Date(s + 'T12:00:00'); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return iso(d); }; // segunda-feira
const media = (v) => v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
function agendaResumo(agenda, hoje) {
  hoje = hoje || iso(new Date()); const ag = (agenda || []).slice().sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')));
  const feitas = ag.filter(s => s.status === 'feita'), pil = feitas.filter(s => s.tipo === 'pilates');
  const minutos = feitas.reduce((a, s) => a + (numero(s.duracao) || 0), 0);
  // semanas (segunda a domingo) das últimas 8
  const semAtual = inicioSemana(hoje), semanas = [];
  for (let i = 7; i >= 0; i--) { const ini = addDias(semAtual, -7 * i), fim = addDias(ini, 6), doSem = ag.filter(s => s.data >= ini && s.data <= fim);
    semanas.push({ inicio: ini, planejadas: doSem.filter(s => s.status !== 'faltei').length, feitas: doSem.filter(s => s.status === 'feita').length, minutos: doSem.filter(s => s.status === 'feita').reduce((a, s) => a + (numero(s.duracao) || 0), 0) }); }
  // sequência: semanas consecutivas com pelo menos 2 sessões feitas (a semana atual só conta se já bateu; senão parte da anterior)
  let seq = 0; for (let i = semanas.length - 1; i >= 0; i--) { if (semanas[i].feitas >= 2) seq++; else if (i === semanas.length - 1) continue; else break; }
  const ev = (campo) => feitas.filter(s => numero(s[campo]) != null).map(s => ({ x: s.data, y: numero(s[campo]) }));
  const dorDepois = ev('dor_depois'), energiaDepois = ev('energia_depois'), esforco = ev('esforco');
  const freq = {}; feitas.forEach(s => (s.sensacoes || []).forEach(t => freq[t] = (freq[t] || 0) + 1));
  const topSens = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => ({ tag: k, rot: (SENSACOES.find(x => x[0] === k) || [k, k])[1], n }));
  const primeira = feitas[0], dias1 = primeira ? Math.floor(dias(primeira.data, hoje)) : 0;
  const conquistas = [
    { id: 'primeira', titulo: 'Primeiro passo', desc: 'Registrou a 1ª atividade', ok: feitas.length >= 1 },
    { id: 'pil1', titulo: 'Bem-vindo ao Pilates', desc: '1ª aula de pilates', ok: pil.length >= 1 },
    { id: 'pil4', titulo: 'Pilates pegando ritmo', desc: '4 aulas de pilates', ok: pil.length >= 4 },
    { id: 'sem1', titulo: 'Semana completa', desc: '2 ou mais sessões em uma semana', ok: semanas.some(w => w.feitas >= 2) },
    { id: 'seq4', titulo: 'Constância', desc: '4 semanas seguidas com 2+ sessões', ok: seq >= 4 },
    { id: 'ses10', titulo: '10 sessões', desc: '10 sessões feitas', ok: feitas.length >= 10 },
    { id: 'mes1', titulo: 'Um mês de jornada', desc: '30 dias desde a 1ª sessão', ok: dias1 >= 30 },
    { id: 'diario', titulo: 'Diário em dia', desc: '5 sessões com sensações registradas', ok: feitas.filter(s => (s.sensacoes || []).length || s.notas).length >= 5 },
  ];
  const I = []; const add = (tipo, titulo, texto) => I.push({ tipo, titulo, texto });
  const prox = ag.find(s => s.status === 'planejada' && s.data >= hoje);
  if (prox) { const d = Math.round(dias(hoje, prox.data)); add('info', 'Próxima atividade', (TIPOS_AGENDA[prox.tipo] || TIPOS_AGENDA.outro).rot + ' ' + (d === 0 ? 'hoje' : d === 1 ? 'amanhã' : 'em ' + d + ' dias (' + prox.data.split('-').reverse().join('/') + ')') + (prox.hora ? ' às ' + prox.hora : '') + '.'); }
  const alarme = feitas.filter(s => dias(s.data, hoje) <= 14 && (s.sensacoes || []).some(t => TAGS_ALARME.includes(t)));
  if (alarme.length) add('alarme', 'Sensação de alerta registrada', 'Você marcou sintoma de alerta em ' + alarme.map(s => s.data.split('-').reverse().join('/')).join(', ') + '. Avise a cardiologista antes da próxima atividade; se acontecer de novo, pare e procure atendimento.');
  if (dorDepois.length >= 4) { const a = media(dorDepois.slice(0, 2).map(p => p.y)), z = media(dorDepois.slice(-2).map(p => p.y));
    if (a - z >= 1) add('melhora', 'Dor após a atividade diminuindo', 'Média das primeiras sessões: ' + a.toFixed(1) + '/10; das últimas: ' + z.toFixed(1) + '/10.'); else if (z - a >= 1) add('atencao', 'Dor após a atividade aumentando', 'Das primeiras para as últimas sessões a dor subiu de ' + a.toFixed(1) + ' para ' + z.toFixed(1) + '/10. Converse com o instrutor e com o ortopedista.'); }
  if (energiaDepois.length >= 4) { const a = media(energiaDepois.slice(0, 2).map(p => p.y)), z = media(energiaDepois.slice(-2).map(p => p.y)); if (z - a >= 0.5) add('melhora', 'Energia pós-atividade melhorando', 'De ' + a.toFixed(1) + ' para ' + z.toFixed(1) + ' (escala de 1 a 5).'); }
  const sw = semanas[semanas.length - 1]; if (sw.planejadas) add(sw.feitas >= sw.planejadas ? 'melhora' : 'info', 'Semana atual', sw.feitas + ' de ' + sw.planejadas + ' atividades feitas' + (sw.feitas >= sw.planejadas ? ': semana cumprida!' : '.'));
  if (seq >= 2) add('melhora', 'Sequência de ' + seq + ' semanas', 'Constância é o que mais conta nesta fase.');
  if (topSens.length) add('info', 'Sensações mais frequentes', topSens.map(t => t.rot + ' (' + t.n + 'x)').join(', ') + '.');
  if (!feitas.length) add('info', 'Comece pela 1ª sessão', 'Registre a primeira aula ou agende a semana para ver sua evolução aqui.');
  return { total: feitas.length, pilates: pil.length, minutos, sequencia: seq, semanas, conquistas, insights: I, evolucao: { dor: dorDepois, energia: energiaDepois, esforco }, topSens };
}
function gerarSemana(modelo, inicio, semanas, hora, existentes) { // modelo: {0..6: tipo} (0 = domingo); cria sessões planejadas sem duplicar
  const out = [], tem = new Set((existentes || []).map(s => s.data + '|' + s.tipo));
  for (let i = 0; i < semanas * 7; i++) { const d = addDias(inicio, i), w = new Date(d + 'T12:00:00').getDay(), tipo = modelo[w];
    if (tipo && !tem.has(d + '|' + tipo)) out.push({ id: 'p' + d.replace(/-/g, '') + tipo, data: d, hora: hora || '', duracao: tipo === 'caminhada' ? '30' : '50', tipo, status: 'planejada', sensacoes: [] }); }
  return out;
}

// ---------------------------------------------------------------- relatório em markdown
function paraMd(av, pessoa) {
  const L = []; const ic = { vermelho: '🔴', amarelo: '🟡', verde: '🟢', info: 'ℹ️' };
  L.push('# Reavaliação automática — ' + (pessoa || '') + ' — ' + av.data.split('-').reverse().join('/'), '');
  L.push('> Gerada pelo app com regras e diretrizes (não é inteligência artificial, não diagnostica e não substitui consulta). Leve as perguntas ao seu médico.', '');
  L.push('## Semáforo recomendado: ' + av.semaforo.cor.toUpperCase(), '', av.semaforo.motivo, '');
  L.push('| | Cor | Orientação |', '|---|---|---|');
  for (const [k, n] of [['leve', 'Atividade leve'], ['intenso', 'Treino moderado/intenso'], ['dieta', 'Dieta para emagrecer']]) L.push('| ' + n + ' | ' + ic[av.liberacao[k].cor] + ' ' + av.liberacao[k].cor + ' | ' + av.liberacao[k].texto + (av.liberacao[k].motivos.length ? ' (' + av.liberacao[k].motivos.join('; ') + ')' : '') + ' |');
  L.push('', '## Achados por especialidade', '');
  const por = {}; av.achados.forEach(a => (por[a.area] = por[a.area] || []).push(a));
  for (const area of Object.keys(por)) { L.push('### ' + area, ''); por[area].forEach(a => L.push('- ' + ic[a.nivel] + ' **' + a.titulo + '** — ' + a.texto + (a.ref ? ' _(' + a.ref + ')_' : ''))); L.push(''); }
  L.push('## Perguntas para levar às consultas', ''); const pq = {}; av.perguntas.forEach(q => (pq[q.area] = pq[q.area] || []).push(q.texto));
  for (const area of Object.keys(pq)) { L.push('**' + area + '**'); pq[area].forEach(t => L.push('- ' + t)); L.push(''); }
  if (av.pendencias.length) { L.push('## Dados que faltam', ''); av.pendencias.forEach(p => L.push('- ' + p)); L.push(''); }
  return L.join('\n');
}

return { numero, norm, CAMPOS, MED_SECOES, sexoDe, campoAplica, idadeDe, alturaM, derivados, limites, montarSeries, avaliar, paraMd, classeIMC, classePA, isFora, tendencias, cruzamentos, zonaFC, TIPOS_AGENDA, SENSACOES, TAGS_ALARME, agendaResumo, gerarSemana, inicioSemana, addDias };
});
