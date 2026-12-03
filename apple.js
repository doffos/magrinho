(function () {

/* Leitor do export do app Saúde da Apple (export.zip ou export.xml), 100% local, por streaming (o arquivo pode ter centenas de MB).
   Guarda só resumos diários, treinos e eventos do relógio; nunca o arquivo bruto. */

// ---------- zip no navegador: lê só as fatias necessárias do arquivo ----------
const fatia = async (arq, pos, tam) => new DataView(await arq.slice(pos, pos + tam).arrayBuffer());
async function abrirFluxo(arq) {
  const cab = await fatia(arq, 0, 2);
  if (cab.byteLength < 2 || cab.getUint16(0, true) !== 0x4b50) return { nome: 'xml', stream: arq.stream() };
  const tam = arq.size, cauda = await fatia(arq, Math.max(0, tam - 65557), Math.min(tam, 65557)); let e = -1;
  for (let i = cauda.byteLength - 22; i >= 0; i--) if (cauda.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Arquivo ZIP inválido (fim do diretório não encontrado).');
  const total = cauda.getUint16(e + 10, true), cdTam = cauda.getUint32(e + 12, true), cdOff = cauda.getUint32(e + 16, true);
  if (total === 0xFFFF || cdTam === 0xFFFFFFFF || cdOff === 0xFFFFFFFF) throw new Error('ZIP muito grande (formato ZIP64). Extraia o ZIP e envie o arquivo export.xml (ou exportar.xml) direto.');
  const cd = await fatia(arq, cdOff, cdTam), dec = new TextDecoder(); let achou = null, p = 0;
  while (p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50) {
    const metodo = cd.getUint16(p + 10, true), comp = cd.getUint32(p + 20, true), nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true), off = cd.getUint32(p + 42, true);
    const nome = dec.decode(new Uint8Array(cd.buffer, p + 46, nl));
    if (/(^|[\\/])(export|exportar)\.xml$/i.test(nome) && !/cda/i.test(nome)) achou = { nome, metodo, comp, off };
    p += 46 + nl + xl + cl;
  }
  if (!achou) throw new Error('Não encontrei export.xml/exportar.xml dentro do ZIP.');
  const lh = await fatia(arq, achou.off, 30); if (lh.getUint32(0, true) !== 0x04034b50) throw new Error('Cabeçalho local do ZIP inválido.');
  const ini = achou.off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true), bruto = arq.slice(ini, ini + achou.comp).stream();
  if (achou.metodo !== 8 && achou.metodo !== 0) throw new Error('Método de compressão do ZIP não suportado.');
  return { nome: achou.nome, stream: achou.metodo === 8 ? bruto.pipeThrough(new DecompressionStream('deflate-raw')) : bruto };
}
async function* linhas(stream) {
  const leitor = stream.pipeThrough(new TextDecoderStream()).getReader(); let resto = '';
  for (;;) {
    const { value, done } = await leitor.read(); if (done) break;
    const partes = (resto + value).split('\n'); resto = partes.pop();
    for (const l of partes) yield l;
  }
  if (resto) yield resto;
}

// ---------- XML por linha ----------
const decod = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#10;/g, ' ').replace(/&amp;/g, '&');
function attrs(s) { const o = {}, re = /([A-Za-z_:][\w:.-]*)="([^"]*)"/g; let m; while ((m = re.exec(s))) o[m[1]] = decod(m[2]); return o; }
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const tms = (a) => new Date(String(a).replace(' ', 'T').replace(' ', '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2')).getTime();
const Q = 'HKQuantityTypeIdentifier', C = 'HKCategoryTypeIdentifier';
const pct = (v) => v <= 1 ? v * 100 : v; // algumas métricas vêm como fração (0,97) e outras como porcentagem
const km = (v, a) => /mi/i.test(a.unit || '') ? v * 1.609344 : /^m$/i.test(a.unit || '') ? v / 1000 : v;
const kg = (v, a) => /lb/i.test(a.unit || '') ? v * 0.45359237 : v;
// tipo -> [campo, modo, conversão]; modos: somaf (soma por fonte, usa a maior), soma, media, estat (média/mín/máx), ultimo
const SPEC = {
  StepCount: ['passos', 'somaf'], DistanceWalkingRunning: ['dist_km', 'somaf', km], FlightsClimbed: ['andares', 'somaf'], ActiveEnergyBurned: ['kcal_ativa', 'somaf'], BasalEnergyBurned: ['kcal_basal', 'somaf'],
  AppleExerciseTime: ['exercicio_min', 'soma'], AppleStandTime: ['em_pe_min', 'soma'], TimeInDaylight: ['luz_dia_min', 'soma'],
  HeartRate: ['fc', 'estat'], RestingHeartRate: ['fc_repouso', 'media'], WalkingHeartRateAverage: ['fc_caminhada', 'media'], HeartRateVariabilitySDNN: ['hrv', 'media'], HeartRateRecoveryOneMinute: ['fc_recuperacao', 'media'],
  OxygenSaturation: ['spo2', 'estat', pct], RespiratoryRate: ['respiracao', 'media'], VO2Max: ['vo2', 'ultimo'],
  BodyMass: ['peso', 'ultimo', kg], BodyFatPercentage: ['gordura_pct', 'ultimo', pct], LeanBodyMass: ['massa_magra', 'ultimo', kg], BodyMassIndex: ['imc', 'ultimo'], WaistCircumference: ['cintura', 'ultimo', (v, a) => /^m$/i.test(a.unit || '') ? v * 100 : /in/i.test(a.unit || '') ? v * 2.54 : v],
  WalkingSpeed: ['vel_marcha_kmh', 'media', (v, a) => /m\/s/i.test(a.unit || '') ? v * 3.6 : /mi\/hr/i.test(a.unit || '') ? v * 1.609344 : v], WalkingStepLength: ['passada_cm', 'media', (v, a) => /^m$/i.test(a.unit || '') ? v * 100 : /in/i.test(a.unit || '') ? v * 2.54 : v],
  WalkingAsymmetryPercentage: ['assimetria_pct', 'media', pct], WalkingDoubleSupportPercentage: ['duplo_apoio_pct', 'media', pct], AppleWalkingSteadiness: ['estabilidade_pct', 'media', pct],
  SixMinuteWalkTestDistance: ['teste6min_m', 'ultimo'], AppleSleepingWristTemperature: ['temp_punho', 'media'], BodyTemperature: ['temperatura', 'media'],
  BloodGlucose: ['glicemia', 'estat', (v, a) => /mmol/i.test(a.unit || '') ? v * 18.016 : v],
};
const PA_TIPOS = new Set([Q + 'BloodPressureSystolic', Q + 'BloodPressureDiastolic']);
const EV_RE = /(IrregularRhythm|HeartRateEvent|AtrialFibrillation|Hypertension|LowCardioFitness)/i;
const EV_ROT = (ty) => /Irregular|AtrialFib/i.test(ty) ? 'Ritmo cardíaco irregular' : /HighHeartRate/i.test(ty) ? 'Frequência cardíaca alta' : /LowHeartRate/i.test(ty) ? 'Frequência cardíaca baixa' : /Hypertension/i.test(ty) ? 'Possível hipertensão' : 'Aptidão cardio baixa';
const TREINO = { Pilates: 'pilates', Walking: 'caminhada', Hiking: 'caminhada' };
const ROT_TREINO = { Pilates: 'Pilates', Walking: 'Caminhada', Hiking: 'Trilha', Yoga: 'Yoga', Cycling: 'Bicicleta', Elliptical: 'Elíptico', Swimming: 'Natação', FunctionalStrengthTraining: 'Treino funcional', TraditionalStrengthTraining: 'Musculação', CoreTraining: 'Core', Flexibility: 'Flexibilidade', MindAndBody: 'Corpo e mente', Running: 'Corrida', Rowing: 'Remo', MixedCardio: 'Cardio misto', HighIntensityIntervalTraining: 'HIIT', Cooldown: 'Desaquecimento', Other: 'Outro' };
const r1 = (x) => x == null ? null : Math.round(x * 10) / 10, r2 = (x) => x == null ? null : Math.round(x * 100) / 100;

async function importar(arquivo, { dias = 180, hoje } = {}) {
  hoje = hoje || new Date().toISOString().slice(0, 10);
  const corte = new Date(new Date(hoje + 'T12:00:00').getTime() - dias * 864e5).toISOString().slice(0, 10);
  const { stream, nome } = await abrirFluxo(arquivo), rl = linhas(stream);
  const D = new Map(), treinos = [], eventos = [], bp = new Map(); let wk = null, lidos = 0, exportadoEm = null, locale = null;
  const dia = (k) => { if (!D.has(k)) D.set(k, { m: {}, sono: {}, mind: 0 }); return D.get(k); };
  function acum(d, campo, modo, v, ts, fonte) {
    const x = dia(d).m, o = x[campo] || (x[campo] = { f: {}, s: 0, n: 0, mn: Infinity, mx: -Infinity, u: null });
    if (modo === 'somaf') o.f[fonte] = (o.f[fonte] || 0) + v; else { o.s += v; o.n++; if (v < o.mn) o.mn = v; if (v > o.mx) o.mx = v; if (!o.u || ts >= o.u.ts) o.u = { v, ts }; }
  }
  function fechaTreino() {
    const a = wk.a, w = wk.w; wk = null; if (!a) return;
    const tipo = String(a.workoutActivityType || '').replace('HKWorkoutActivityType', ''), ini = a.startDate;
    let dur = num(a.duration); if (dur != null && /sec/i.test(a.durationUnit || '')) dur /= 60; else if (dur != null && /hr|hour/i.test(a.durationUnit || '')) dur *= 60;
    treinos.push({ id: 'apple-' + ini.replace(/\D/g, '').slice(0, 14), data: ini.slice(0, 10), hora: ini.slice(11, 16), tipo: TREINO[tipo] || 'outro', atividade: tipo, rotulo: ROT_TREINO[tipo] || tipo, duracao: dur != null ? Math.round(dur) : null,
      kcal: num(a.totalEnergyBurned) != null ? Math.round(num(a.totalEnergyBurned)) : w.kcal, fc_media: w.fcMedia != null ? Math.round(w.fcMedia) : null, fc_min: w.fcMin != null ? Math.round(w.fcMin) : null, fc_max: w.fcMax != null ? Math.round(w.fcMax) : null,
      dist_km: w.dist != null ? r2(w.dist) : (num(a.totalDistance) != null ? r2(km(num(a.totalDistance), { unit: a.totalDistanceUnit })) : null), fonte: a.sourceName || '' });
  }
  for await (const linha of rl) {
    const s = linha.trim(); if (!s) continue;
    if (wk) {
      if (s.startsWith('<WorkoutStatistics')) { const a = attrs(s), ty = a.type || '';
        if (/HeartRate$/.test(ty)) { wk.w.fcMedia = num(a.average); wk.w.fcMin = num(a.minimum); wk.w.fcMax = num(a.maximum); }
        else if (/ActiveEnergyBurned$/.test(ty) && num(a.sum) != null) wk.w.kcal = Math.round(num(a.sum));
        else if (/DistanceWalkingRunning$/.test(ty) && num(a.sum) != null) wk.w.dist = km(num(a.sum), a); }
      else if (s.startsWith('</Workout>')) fechaTreino();
      continue;
    }
    if (s.startsWith('<Record ')) {
      const ty = (s.match(/ type="([^"]+)"/) || [])[1]; if (!ty) continue;
      const curto = ty.replace(Q, '').replace(C, ''), sp = ty.startsWith(Q) ? SPEC[curto] : null, ehPa = PA_TIPOS.has(ty), ehSono = ty === C + 'SleepAnalysis', ehMind = ty === C + 'MindfulSession';
      if (!sp && !ehPa && !ehSono && !ehMind) { if (EV_RE.test(ty)) { const a = attrs(s), d = (a.startDate || '').slice(0, 10); if (d >= corte) eventos.push({ data: d, hora: (a.startDate || '').slice(11, 16), tipo: EV_ROT(ty) }); } continue; }
      const a = attrs(s), d0 = (a.startDate || '').slice(0, 10); if (!d0 || d0 < corte) continue; lidos++;
      const ts = tms(a.startDate), v = num(a.value);
      if (sp) { if (v == null) continue; acum(d0, sp[0], sp[1], sp[2] ? sp[2](v, a) : v, ts, a.sourceName || '?'); }
      else if (ehPa) { const o = bp.get(a.startDate) || { dia: d0 }; o[/Systolic/.test(ty) ? 's' : 'd'] = v; bp.set(a.startDate, o); }
      else if (ehMind) { const mi = (tms(a.endDate) - ts) / 60000; if (mi > 0) dia(d0).mind += mi; }
      else { // sono: classifica por estágio; a "noite" é o dia em que o sono termina
        const val = String(a.value || ''), fim = (a.endDate || '').slice(0, 10) || d0, min = (tms(a.endDate) - ts) / 60000; if (!(min > 0) || fim < corte || /InBed/.test(val)) continue;
        const est = /Awake/.test(val) ? 'acordado' : /Deep/.test(val) ? 'profundo' : /REM/.test(val) ? 'rem' : /Core/.test(val) ? 'core' : 'indef', f = a.sourceName || '?', x = dia(fim).sono; (x[f] = x[f] || {})[est] = ((x[f] || {})[est] || 0) + min;
      }
    } else if (s.startsWith('<Workout ')) {
      const a = attrs(s); wk = { a: (a.startDate || '').slice(0, 10) >= corte ? a : null, w: { fcMedia: null, fcMin: null, fcMax: null, kcal: null, dist: null } }; if (s.endsWith('/>')) fechaTreino();
    } else if (s.startsWith('<ExportDate')) exportadoEm = (attrs(s).value || '').slice(0, 10);
    else if (s.startsWith('<HealthData')) locale = attrs(s).locale || null;
  }
  for (const o of bp.values()) if (o.s != null && o.d != null) { const x = dia(o.dia); (x.pa = x.pa || []).push(o); }
  const dias_ = {};
  for (const [k, x] of [...D.entries()].sort()) {
    const o = {}, g = (c) => x.m[c];
    for (const [tipo, sp] of Object.entries(SPEC)) { const [campo, modo] = sp, a = g(campo); if (!a || o[campo] != null || (modo === 'estat' && o[campo + '_med'] != null)) continue;
      if (modo === 'somaf') { const v = Object.values(a.f); if (v.length) o[campo] = campo === 'dist_km' ? r2(Math.max(...v)) : Math.round(Math.max(...v)); }
      else if (modo === 'soma') o[campo] = Math.round(a.s);
      else if (modo === 'media') o[campo] = ['vel_marcha_kmh', 'temp_punho', 'temperatura', 'respiracao'].includes(campo) ? r2(a.s / a.n) : r1(a.s / a.n);
      else if (modo === 'estat') { o[campo + '_med'] = r1(a.s / a.n); o[campo + '_min'] = r1(a.mn); o[campo + '_max'] = r1(a.mx); }
      else if (modo === 'ultimo') o[campo] = r1(a.u.v); }
    for (const c of ['hrv', 'fc_repouso', 'fc_caminhada', 'fc_recuperacao']) if (o[c] != null) o[c] = Math.round(o[c]);
    if (o.spo2_med != null) { o.spo2_med = r1(o.spo2_med); }
    // sono: usa a fonte com mais minutos dormindo
    const fontes = Object.values(x.sono).map(e => ({ e, t: (e.core || 0) + (e.profundo || 0) + (e.rem || 0) + (e.indef || 0) })).sort((a, b) => b.t - a.t);
    if (fontes.length && fontes[0].t >= 60) { const e = fontes[0].e; o.sono_h = r1(fontes[0].t / 60); if (e.profundo) o.sono_profundo_h = r2(e.profundo / 60); if (e.rem) o.sono_rem_h = r2(e.rem / 60); if (e.core) o.sono_core_h = r2(e.core / 60); if (e.acordado) o.acordado_min = Math.round(e.acordado); }
    if (x.mind) o.mindful_min = Math.round(x.mind);
    if (x.pa && x.pa.length) { o.pas = Math.round(x.pa.reduce((s, p) => s + p.s, 0) / x.pa.length); o.pad = Math.round(x.pa.reduce((s, p) => s + p.d, 0) / x.pa.length); }
    if (Object.keys(o).length) dias_[k] = o;
  }
  const ks = Object.keys(dias_), campos = new Set(); for (const o of Object.values(dias_)) Object.keys(o).forEach(c => campos.add(c));
  return { importado_em: new Date().toISOString(), exportado_em: exportadoEm, locale, arquivo_interno: nome, periodo: { ini: corte, fim: hoje, dias }, registros_lidos: lidos, dias: dias_,
    treinos: treinos.filter(t => t.data >= corte).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)), eventos, campos: [...campos].sort(), resumo: { dias_com_dados: ks.length, primeiro: ks[0] || null, ultimo: ks[ks.length - 1] || null } };
}
window.Apple = { importar };
})();
