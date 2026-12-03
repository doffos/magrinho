(function () {
const module = {};

// Transcrição automática de laudo em PDF com texto (sem OCR). Entrada: saída de `pdftotext -raw -enc UTF-8`.
// Feito para o layout do laboratório dos laudos do projeto (bloco por exame, terminado em "RECEBIDO/COLETADO EM").
// Regra: nunca estimar valor. O que não for reconhecido vai para `naoLidos`, para conferência.

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const num = (s) => { let t = String(s).trim().replace(/\s/g, ''); if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, ''); return parseFloat(t.replace(',', '.')); };
const N = '\\d[\\d.]*(?:,\\d+)?';
const VALOR = new RegExp(`^((?:inferior a |superior a )?${N})(?![\\d/]| a \\d| - \\d)\\s*(.*)$`, 'i');

// [padrão do título, nome, grupo, referência especial]
const SIMPLES = [
  [/^25 HIDROXI/, '25-hidroxi-vitamina D', 'Metabolismo ósseo e vitaminas', 'vitd'],
  [/^CALCIO, SORO/, 'Cálcio', 'Metabolismo ósseo e vitaminas'],
  [/^FOSFORO/, 'Fósforo', 'Metabolismo ósseo e vitaminas'],
  [/^PARATORMONIO/, 'PTH (molécula intacta)', 'Metabolismo ósseo e vitaminas', 'pth'],
  [/^VITAMINA B-?12/, 'Vitamina B12', 'Metabolismo ósseo e vitaminas', 'b12'],
  [/^ACIDO FOLICO/, 'Ácido fólico', 'Metabolismo ósseo e vitaminas'],
  [/^ZINCO/, 'Zinco, plasma', 'Metabolismo ósseo e vitaminas'],
  [/^FERRO, SORO/, 'Ferro sérico', 'Ferro'],
  [/^FERRITINA/, 'Ferritina', 'Ferro'],
  [/^CREATINOQUINASE/, 'Creatinoquinase total (CK)', 'Rim, músculo e fígado'],
  [/^UREIA/, 'Ureia', 'Rim, músculo e fígado'],
  [/^ACIDO URICO/, 'Ácido úrico', 'Rim, músculo e fígado'],
  [/TRANSAMINASE.*OXAL|\(AST\)/, 'AST (TGO)', 'Rim, músculo e fígado'],
  [/TRANSAMINASE.*PIRUV|\(ALT\)/, 'ALT (TGP)', 'Rim, músculo e fígado'],
  [/^GAMA GLUTAMIL/, 'Gama-GT', 'Rim, músculo e fígado'],
  [/^FOSFATASE ALCALINA/, 'Fosfatase alcalina', 'Rim, músculo e fígado'],
  [/^SODIO/, 'Sódio', 'Eletrólitos'],
  [/^POTASSIO/, 'Potássio', 'Eletrólitos'],
  [/^MAGNESIO/, 'Magnésio', 'Eletrólitos'],
  [/^GLICOSE, (PLASMA|SORO)/, 'Glicose, plasma', 'Glicemia e insulina'],
  [/^COLESTEROL TOTAL/, 'Colesterol total', 'Lipídios', 'desejavel'],
  [/^HDL/, 'HDL-colesterol', 'Lipídios', 'desejavel'],
  [/^VLDL/, 'VLDL-colesterol (Martin/Hopkins)', 'Lipídios', 'desejavel'],
  [/^LDL/, 'LDL-colesterol (Martin/Hopkins)', 'Lipídios', 'otimo'],
  [/^NAO.?HDL/, 'Não-HDL-colesterol', 'Lipídios', 'otimo'],
  [/^TRIGLICERIDE/, 'Triglicérides', 'Lipídios', 'desejavel'],
  [/^TESTOSTERONA LIVRE/, 'Testosterona livre', 'Hormônios', 'sexo'],
  [/^TESTOSTERONA, /, 'Testosterona total', 'Hormônios', 'sexo'],
  [/^GLOBULINA LIGADORA/, 'SHBG', 'Hormônios', 'shbg'],
  [/^HORMONIO LUTEINIZANTE/, 'LH', 'Hormônios', 'sexo'],
  [/^HORMONIO FOLICULO/, 'FSH', 'Hormônios', 'sexo'],
  [/^ESTRADIOL/, 'Estradiol', 'Hormônios', 'sexo'],
  [/^PROGESTERONA/, 'Progesterona', 'Hormônios', 'sexo'],
  [/^HORMONIO TIROESTIMULANTE/, 'TSH', 'Hormônios'],
  [/^TIROXINA \(T4\) LIVRE/, 'T4 livre', 'Hormônios'],
  [/^TRIIODOTIRONINA \(T3\) LIVRE/, 'T3 livre', 'Hormônios'],
  [/^TIROGLOBULINA/, 'Tireoglobulina', 'Hormônios'],
  [/^CORTISOL/, 'Cortisol, soro', 'Hormônios', 'cortisol'],
  [/^HOMOCISTEINA/, 'Homocisteína, plasma', 'Inflamação e autoimunidade'],
  [/^PROTEINA C.REATIVA/, 'PCR ultrassensível', 'Inflamação e autoimunidade', 'pcr'],
  [/^ANTISTREPTOLISINA/, 'ASLO', 'Inflamação e autoimunidade'],
  [/^ALBUMINA, SORO/, 'Albumina', 'Proteínas'],
  [/^PROTEINA TOTAL, SORO/, 'Proteína total', 'Proteínas'],
  [/^INSULINA/, 'Insulina', 'Glicemia e insulina'],
];

// referência -> faixa utilizável
function limpaRef(r) {
  return String(r || '').replace(/^.*?:\s*/, '').replace(/\s*\((negativa)\)\s*$/i, '').replace(/\.$/, '').trim();
}
function flagDe(valor, ref) {
  const v = String(valor).toLowerCase(), r = String(ref).toLowerCase();
  const x = num(v.replace(/^(inferior a|superior a)\s*/, '')); if (!isFinite(x)) return '';
  const abaixo = v.startsWith('inferior'), acima = v.startsWith('superior');
  let m = r.match(new RegExp(`(${N})\\s*(?:a|-|–)\\s*(${N})`));
  if (m) { if (acima) return x >= num(m[2]) ? 'alto' : ''; if (abaixo) return x <= num(m[1]) ? 'baixo' : ''; return x < num(m[1]) ? 'baixo' : x > num(m[2]) ? 'alto' : 'normal'; }
  m = r.match(new RegExp(`(?:menor que|até|inferior a)\\s*(${N})`)); if (m) return abaixo ? (x <= num(m[1]) ? 'normal' : '') : x > num(m[1]) ? 'alto' : 'normal';
  m = r.match(new RegExp(`(?:maior que|acima de|superior a)\\s*(${N})`)); if (m) return acima ? (x >= num(m[1]) ? 'normal' : '') : x < num(m[1]) ? 'baixo' : 'normal';
  return '';
}
const M = (grupo, nome, valor, unidade, ref, flag) => ({ grupo, nome, valor, unidade, ref, flag: flag !== undefined ? flag : flagDe(valor, ref) });

// "valor unidade referência" -> partes
function parte(valor, resto) {
  const m = String(resto).match(/^(\S*[A-Za-zµ%\/³²]\S*)\s*(.*)$/);
  const unidade = m && !/^(até|de|maior|menor|inferior|superior|vide|negativa)$/i.test(m[1]) && !/:$/.test(m[1]) ? m[1] : '';
  const ref = unidade ? m[2] : resto;
  return { valor, unidade: unidade.replace(/mm3$/, 'mm³').replace(/1,73 ?m2/, '1,73m²'), ref };
}

function refEspecial(tipo, linhas, p, perfil) {
  const todo = linhas.join('\n'), homem = perfil.sexo !== 'F';
  const achar = (re) => { const m = todo.match(re); return m ? m[1].trim().replace(/\.$/, '') : ''; };
  if (tipo === 'desejavel') return achar(/Desej[áa]vel:\s*(.*?)(?: mg\/dL.*)?$/im);
  if (tipo === 'otimo') return achar(/[ÓO]timo\s*:\s*(.*?)(?: mg\/dL.*)?$/im);
  if (tipo === 'vitd') return 'maior que 20';
  if (tipo === 'b12') return 'maior que 300';
  if (tipo === 'pcr') return ''; // o laudo dá faixas por situação: sem flag automática
  if (tipo === 'cortisol') return ''; // depende do horário da coleta
  if (tipo === 'sexo') {
    if (!homem) return ''; // faixas femininas dependem da fase do ciclo: conferir no laudo
    const a = achar(/Homens\s*:\s*(.*)$/im); return a.replace(/\s*(ng\/dL|pmol\/L|UI\/L)\s*$/i, '');
  }
  if (tipo === 'pth') {
    const i = perfil.idade; if (!i) return '';
    for (const m of todo.matchAll(/(\d+) a (\d+) anos:\s*(\d+) - (\d+)/g)) if (i >= +m[1] && i <= +m[2]) return `${m[3]} a ${m[4]}`;
    const m = todo.match(/Acima de (\d+) anos:\s*(\d+) - (\d+)/); return m && i > +m[1] ? `${m[2]} a ${m[3]}` : '';
  }
  if (tipo === 'shbg') {
    const i = perfil.idade, faixas = [...todo.matchAll(/(\d+)(?: ?- ?| )(\d+)/g)].map(m => `${m[1]} a ${m[2]}`); // pares: [F, M] até 49; [F, M] 50+ (o pdf.js, na versão web, perde o hífen suave)
    return homem && i && faixas.length >= 4 ? faixas[i <= 49 ? 1 : 3] : '';
  }
  return limpaRef(p.ref);
}

function bloco(linhas, perfil) {
  const titulo = norm(linhas.slice(0, 2).join(' ')), t1 = norm(linhas[0]), out = [];
  const iRes = linhas.findIndex(l => /^RESULTADO/i.test(l));
  const corpo = linhas.slice(iRes >= 0 ? iRes : 0);
  const rotulo = (re, nome, grupo, extra) => {
    for (const l of linhas) { const m = l.match(re); if (!m) continue; const v = l.slice(m[0].length).match(VALOR); if (!v) continue; const p = parte(v[1], v[2]), ref = limpaRef(p.ref); out.push(M(grupo, nome, p.valor, extra || p.unidade, ref)); return; }
  };

  if (/^HEMOGRAMA/.test(t1) || !linhas.some(l => /^URINA TIPO|PESQUISA DE ELEMENTOS/i.test(l)) && linhas.some(l => /^(ERITR[ÓO]CITOS|LEUC[ÓO]CITOS \d|TOTAL DE PLAQUETAS)/i.test(l))) {
    const g = 'Hemograma';
    rotulo(/^ERITR[ÓO]CITOS\s*:\s*/i, 'Eritrócitos', g);
    rotulo(/^HEMOGLOBINA\s*:\s*/i, 'Hemoglobina', g);
    rotulo(/^HEMAT[ÓO]CRITO\s*:\s*/i, 'Hematócrito', g);
    rotulo(/^HEMOGLOBINA CORPUSCULAR M[ÉE]DIA\s*:\s*/i, 'HCM', g);
    rotulo(/^VOLUME CORPUSCULAR M[ÉE]DIO\s*:\s*/i, 'VCM', g);
    rotulo(/^CORPUSCULAR M[ÉE]DIA\s*:\s*/i, 'CHCM', g);
    rotulo(/^.*\(RDW\)\s*:\s*/i, 'RDW', g);
    for (const l of linhas) {
      let m = l.match(new RegExp(`^LEUC[ÓO]CITOS (${N}) (.*)$`, 'i')); if (m) out.push(M(g, 'Leucócitos', m[1], '/mm³', m[2]));
      m = l.match(new RegExp(`^(Neutr[óo]filos|Eosin[óo]filos|Bas[óo]filos|Linf[óo]citos|Mon[óo]citos)\\s*:\\s*${N} (${N}) (.*)$`, 'i')); if (m) out.push(M(g, m[1], m[2], '/mm³', m[3]));
      m = l.match(new RegExp(`^TOTAL DE PLAQUETAS\\s*:\\s*(${N})\\s*/mm3\\s*(.*?)(?:/mm3)?$`, 'i')); if (m) out.push(M(g, 'Plaquetas', m[1], '/mm³', m[2]));
    }
    rotulo(/^VOLUME PLAQUET[ÁA]RIO M[ÉE]DIO\s*:\s*/i, 'Volume plaquetário médio', g);
    out.forEach(k => { k.ref = k.ref.replace(/\s*(milhões\/mm3|\/mm3|g\/dL|%|pg|fL)$/i, ''); });
    return out;
  }
  if (/^URINA TIPO I|^URINA I\b/.test(t1) || linhas.some(l => /PESQUISA DE ELEMENTOS/i.test(l))) {
    const g = 'Urina tipo I';
    for (const [re, nome] of [[/^DENSIDADE/, 'Urina - densidade'], [/^PH/, 'Urina - pH'], [/^PROTEINAS/, 'Urina - proteínas'], [/^GLICOSE/, 'Urina - glicose'], [/^NITRITO/, 'Urina - nitrito'], [/^LEUCOCITOS/, 'Urina - leucócitos'], [/^ERITROCITOS/, 'Urina - eritrócitos'], [/^OUTROS/, 'Urina - outros achados']]) {
      const l = linhas.find(x => re.test(norm(x)) && x.includes(':')); if (!l) continue;
      const txt = l.slice(l.indexOf(':') + 1).trim(), v = txt.match(new RegExp(`^((?:inferior a |superior a )?${N}|negativa|positiva)\\s*(g/L|/mL)?\\s*(.*)$`, 'i'));
      if (!v) { out.push(M(g, nome, txt, '', '', /crist|bact[ée]ri|numeros|muit/i.test(txt) ? 'alto' : '')); continue; }
      const ref = limpaRef(v[3]).replace(/^de /, '').replace(/\s*(g\/L|\/mL)$/, '');
      out.push(M(g, nome, v[1], v[2] || '', ref, /^negativa$/i.test(v[1]) ? 'normal' : /^positiva$/i.test(v[1]) ? 'alto' : undefined));
    }
    return out;
  }
  if (/^BILIRRUBINAS/.test(t1)) { rotulo(/^DIRETA\s*:\s*/i, 'Bilirrubina direta', 'Rim, músculo e fígado'); rotulo(/^INDIRETA\s*:\s*/i, 'Bilirrubina indireta', 'Rim, músculo e fígado'); rotulo(/^TOTAL\s*:\s*/i, 'Bilirrubina total', 'Rim, músculo e fígado'); return out; }
  if (/^PROTEINA TOTAL E FRAC/.test(t1)) { rotulo(/^PROTE[ÍI]NA TOTAL\s*:\s*/i, 'Proteína total', 'Proteínas'); rotulo(/^ALBUMINA\s*:\s*/i, 'Albumina', 'Proteínas'); rotulo(/^GLOBULINAS\s*:\s*/i, 'Globulinas', 'Proteínas'); rotulo(/^ALBUMINA\/GLOBULINAS\s*:\s*/i, 'Relação albumina/globulinas', 'Proteínas'); return out; }
  if (/^SATURACAO DA TRANSFERRINA/.test(t1)) { rotulo(/^Satura[çc][ãa]o da transferrina\s*:\s*/i, 'Saturação da transferrina', 'Ferro'); return out; }
  if (/^ANTIGENO PROSTATICO/.test(t1)) {
    for (const [re, nome, un] of [[/^PSA Total\s*:\s*/i, 'PSA total', 'ng/mL'], [/^PSA Livre\s*:\s*/i, 'PSA livre', 'ng/mL'], [/^Rela[çc][ãa]o PSA.*?:\s*/i, 'Relação PSA livre/total', '']]) {
      const l = linhas.find(x => re.test(x)); const v = l && l.replace(re, '').match(VALOR); if (v) out.push(M('Próstata', nome, v[1], un, 'ver nota do laudo', ''));
    }
    return out;
  }
  if (/AUTO-ANTICORPOS \(FAN\)|^ANTIGENOS INTRACELULARES/.test(titulo)) {
    const res = corpo.filter(l => /reagente/i.test(l) && !/^RESULTADO/i.test(l) && !/Triagem|\*/.test(l));
    if (!res.length) return out;
    const positivo = res.some(l => /(^|\s)reagente/i.test(l.replace(/n[ãa]o reagente/gi, '')));
    out.push(M('Inflamação e autoimunidade', 'FAN (HEp-2, 1/80)', positivo ? 'reagente (ver laudo)' : 'não reagente', '', 'não reagente', positivo ? 'alto' : 'normal'));
    return out;
  }
  if (/^HEMOSSEDIMENTACAO/.test(t1)) { const l = linhas.find(x => /PRIMEIRA HORA/i.test(x)); const m = l && l.match(new RegExp(`:\\s*(${N}) mm\\s*(?:Masculino:)?\\s*(.*?)(?: mm)?$`, 'i')); if (m) out.push(M('Hemograma', 'VHS (1ª hora)', m[1], 'mm', m[2])); return out; }
  if (/^HEMOGLOBINA GLICADA/.test(t1)) {
    const l = corpo.find(x => new RegExp(`^${N} ?%$`).test(x)); if (l) out.push(M('Glicemia e insulina', 'Hemoglobina glicada (A1c)', l.replace(/\s*%/, ''), '%', 'menor que 5,7'));
    const m = linhas.join(' ').match(new RegExp(`glic[êe]mia m[ée]dia estimada\\s+de (${N}) mg/dL`, 'i')); if (m) out.push(M('Glicemia e insulina', 'Glicemia média estimada (da A1c)', m[1], 'mg/dL', '', ''));
    return out;
  }
  if (/^CREATININA, SORO/.test(t1)) {
    const l = corpo.find(x => VALOR.test(x)); if (l) { const v = l.match(VALOR), p = parte(v[1], v[2]); out.push(M('Rim, músculo e fígado', 'Creatinina', p.valor, p.unidade || 'mg/dL', limpaRef(p.ref))); }
    let eq = '';
    for (const x of linhas) {
      if (/^CKD.EPI 2009/.test(norm(x))) eq = '2009'; if (/^MDRD/i.test(x)) eq = 'MDRD';
      let m = x.match(/^CKD.EPI 2021\s*:\s*((?:superior a )?\d+)/i); if (m) out.push(M('Rim, músculo e fígado', 'TFG CKD-EPI 2021', m[1], 'mL/min/1,73m²', 'superior a 60'));
      m = x.match(/^Indiv[íi]duo (n[ãa]o )?afrodescendente\s*:\s*((?:superior a )?\d+)/i);
      if (m && eq) out.push(M('Rim, músculo e fígado', `TFG ${eq === '2009' ? 'CKD-EPI 2009' : 'MDRD'} (${m[1] ? 'não ' : ''}afrodescendente)`, m[2], 'mL/min/1,73m²', 'superior a 60'));
    }
    return out;
  }

  const achado = SIMPLES.find(s => s[0].test(t1) || s[0].test(titulo));
  const iv = corpo.findIndex((l, i) => (i > 0 || iRes < 0) && (VALOR.test(l) || /\d anos: .*\d/.test(l) === false && /^\S+ anos/.test(l) === false && VALOR.test(l)));
  let v = iv >= 0 ? corpo[iv].match(VALOR) : null;
  // alguns blocos trazem "Adultos:" ou faixas antes do valor
  if (!v) return out;
  const p = parte(v[1], v[2]);
  const nome = achado ? achado[1] : linhas[0].replace(/,\s*(soro|plasma|sangue total).*$/i, '').trim();
  const grupo = achado ? achado[2] : 'Outros (conferir)';
  const ref = refEspecial(achado && achado[3], corpo, p, perfil);
  let flag;
  if (achado && achado[3] === 'b12') flag = num(p.valor) < 300 ? 'baixo' : 'normal';
  if (achado && (achado[3] === 'pcr' || achado[3] === 'cortisol')) flag = '';
  let refTxt = ref;
  if (achado && achado[1].startsWith('LDL')) { flag = num(p.valor) >= 130 ? 'alto' : 'normal'; refTxt = 'menor que 130 (ótimo: menor que 100)'; }
  out.push(M(grupo, nome, p.valor, p.unidade, refTxt, flag));
  const homa = linhas.join(' ').match(new RegExp(`HOMA.?IR\\s*:\\s*(${N})`, 'i')); if (homa && achado && achado[1] === 'Insulina') out.push(M('Glicemia e insulina', 'HOMA-IR', homa[1], '', 'até 2,71'));
  if (!achado) out.generico = true;
  return out;
}

// texto do pdftotext -raw -> { marcadores, naoLidos, conferir, data, paciente, ficha, medico }
function transcrever(texto, perfil = {}) {
  const limpo = String(texto).replace(/­/g, '-').replace(/\r/g, '');
  const cab = (re) => { const m = limpo.match(re); return m ? m[1].trim() : ''; };
  const res = { marcadores: [], naoLidos: [], conferir: [], data: '', paciente: '', ficha: '', temTexto: limpo.replace(/\s/g, '').length > 200 };
  res.paciente = cab(/\n([A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]{2,}(?: [A-ZÁÀÂÃÉÊÍÓÔÕÚÇ]{2,}){2,})\n\d\d\/\d\d\/\d{4}/) || cab(/Cliente:\s*([A-ZÁÀÂÃÉÊÍÓÔÕÚÇ ]{8,})/);
  res.ficha = cab(/Ficha:[\s\S]{0,200}?\b(\d{10})\b/);
  const corpo = limpo.split('\f').filter(pg => !/LAUDO EVOLUTIVO/.test(pg)).join('\n'); // páginas do evolutivo repetem resultados antigos
  const datas = {}; for (const d of corpo.matchAll(/RECEBIDO\/COLETADO EM:\s*(\d\d)\/(\d\d)\/(\d{4})/g)) { const x = `${d[3]}-${d[2]}-${d[1]}`; datas[x] = (datas[x] || 0) + 1; }
  res.data = Object.keys(datas).sort((a, b) => datas[b] - datas[a])[0] || '';
  res.outrasDatas = Object.keys(datas).filter(x => x !== res.data);
  const vistos = new Map();
  const blocos = corpo.split(/RECEBIDO\/COLETADO EM/);
  if (blocos.length > 1) blocos.pop(); // sobra depois do último exame
  for (const b of blocos) {
    const linhas = []; let nota = false;
    for (let l of b.split('\n')) {
      l = l.trim(); if (!l) continue;
      if (/^(:|-{5,}|=+$|Assinatura|Exame liberado|Liberado por|CRM\b|A interpreta|Avenida|Cliente|Data d|M[ée]dico|Impresso|P[áa]gina|DRA?\.? |\d\d\/\d\d\/\d{4}|\d{10}$)/.test(l)) continue;
      if (res.paciente && l.startsWith(res.paciente)) continue;
      if (/^\*?(NOTA|Nota)\b|^Refer[êe]ncias?:|^Ref\./.test(l)) nota = true;
      if (/^SÉRIE BRANCA|^PLAQUETAS ===/.test(l)) nota = false;
      if (!nota) linhas.push(l.replace(/\s*=+\s*$/, ''));
    }
    if (!linhas.length) continue;
    // laudos de imagem/gráficos são texto corrido: não extrair números deles
    if (/ULTRASSO|ULTRASON|MONITORIZACAO|TOMOGRAFIA|RESSONANCIA|RADIOGRAFIA|ECOCARDIO|ELETROCARDIO|ELETRONEURO|DENSITOMETRIA|DOPPLER/.test(norm(linhas.slice(0, 3).join(' ')))) { res.naoLidos.push(linhas[0] + ' (laudo descritivo)'); continue; }
    const ks = bloco(linhas, perfil);
    if (!ks.length) { if (linhas.some(l => /^RESULTADO|VALOR(ES)? DE REFER/i.test(l))) res.naoLidos.push(linhas[0]); continue; }
    if (ks.generico) res.conferir.push(ks[0].nome);
    for (const k of ks) {
      const ja = vistos.get(k.nome);
      if (ja === undefined) { vistos.set(k.nome, k.valor); res.marcadores.push(k); }
      else if (ja !== k.valor) res.conferir.push(`${k.nome} (aparece com dois valores: ${ja} e ${k.valor})`);
    }
  }
  const ordem = ['Hemograma', 'Glicemia e insulina', 'Lipídios', 'Rim, músculo e fígado', 'Eletrólitos', 'Ferro', 'Metabolismo ósseo e vitaminas', 'Proteínas', 'Hormônios', 'Próstata', 'Inflamação e autoimunidade', 'Urina tipo I', 'Outros (conferir)'];
  res.marcadores.sort((a, b) => ordem.indexOf(a.grupo) - ordem.indexOf(b.grupo));
  if (res.outrasDatas.length) res.conferir.push('há exames com outra data de coleta no mesmo PDF: ' + res.outrasDatas.join(', '));
  return res;
}

const br = (d) => d.split('-').reverse().join('/');
function paraMd(r, arquivo, data) {
  const c = (s) => String(s).replace(/\|/g, '/');
  let md = `# Exames — coleta ${br(data)} (transcrição automática)\n\n- **Paciente:** ${r.paciente || 'não identificado'}${r.ficha ? ' — Ficha ' + r.ficha : ''}\n- **Origem:** ${arquivo}\n- Transcrito pelo app, sem conferência humana: valide item a item com o PDF.\n`;
  if (r.naoLidos.length) md += `- **Não lidos:** ${r.naoLidos.join('; ')}\n`;
  if (r.conferir.length) md += `- **Conferir:** ${r.conferir.join('; ')}\n`;
  let g = '';
  for (const k of r.marcadores) {
    if (k.grupo !== g) { g = k.grupo; md += `\n## ${g}\n\n| Marcador | Valor | Unidade | Referência do laudo | Flag |\n|---|---|---|---|---|\n`; }
    md += `| ${c(k.nome)} | ${c(k.valor)} | ${c(k.unidade)} | ${c(k.ref)} | ${k.flag} |\n`;
  }
  return md;
}

module.exports = { transcrever, paraMd };

window.Transcrever = module.exports;
})();
