'use strict';
/* =====================================================================
   HISTÓRICO — o que cada banco movimentou em um mês, em campos: entrou,
   saiu, saldo final e uma observação curta. Mora dentro de "O ano".
   Entra nos totais só no mês em que a pessoa não tem extrato (mesTotal), para nada contar duas vezes.
   data.historico: { id, banco ou nome, cartao, k: 'AAAA-MM' ou 'AAAA', entrou, saiu, saldo, entrouSeu, saiuSeu, obs, orig }
   entrouSeu e saiuSeu: quanto daquilo foi transferência entre contas da própria pessoa. Sai da soma.
   O registro do ano ('AAAA') guarda a observação geral e os textos de onde os números vieram.
   ===================================================================== */

/* ─── Ler o histórico que foi escrito como texto ───────────────────── */
const MESES_PT = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const RE_MES_HIST = '\\b(?:jan(?:eiro)?|fev(?:ereiro)?|mar(?:co)?|abr(?:il)?|mai(?:o)?|jun(?:ho)?|jul(?:ho)?|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|nov(?:embro)?|dez(?:embro)?)\\b\\.?';
const RE_ANO = '(?:\\s*(?:/|de\\s)\\s*(20\\d\\d|\\d\\d)(?![\\d.,/]))?';
const RE_NUM = '(?:[+\\-−]\\s?)?(?:r\\$\\s*)?[\\-−]?\\d[\\d.]*(?:,\\d+)?(?:\\s*(?:mil|k)\\b)?';
/** Como cada valor costuma ser chamado. liq = entrou menos saiu, que o app calcula sozinho. */
const ROTULOS = {
  entrou: 'entradas?|entrou|entraram|receitas?|recebidos?|creditos?',
  saiu: 'saidas?|saiu|sairam|despesas?|gastos?|gastou|debitos?|faturas?',
  liq: 'liquido|resultado|diferenca|sobrou|sobra',
  saldo: 'saldo(?! (?:inicial|anterior|de abertura))(?: final| do mes| no fim do mes| fechou)?|fechou (?:em|com)'
};
const RE_ROTULO = Object.values(ROTULOS).join('|');
const qualRotulo = (s) => Object.keys(ROTULOS).find((r) => new RegExp(`^(?:${ROTULOS[r]})$`).test(s));
/** Mesma quantidade de letras do original, sem acento e minúsculo: a posição achada aqui vale lá. */
const liso = (t) => t.split('').map((c) => c.normalize('NFD').charAt(0).toLowerCase()).join('');
function lerNumero(s) {
  const mil = /(mil|k)$/.test(s), neg = /[-−]/.test(s), v = parseNumberBR(s.replace(/r\$|mil|k|[+\-−\s]/g, ''));
  return isNaN(v) ? null : round2((neg ? -v : v) * (mil ? 1000 : 1));
}
/** Texto que é histórico de banco, e não uma coisa para fazer. */
function ehHist(txt) {
  const p = norm(txt);
  // Sem a palavra "histórico", vale um texto com banco, ano e pelo menos dois meses seguidos de número
  if (p.length > 40 && /\b20\d\d\b/.test(p.slice(0, 60)) && (p.match(new RegExp(`${RE_MES_HIST}[^a-z0-9]{1,4}\\d`, 'g')) || []).length > 1 && bancoDoTexto(p)) return true;
  // Com a palavra, precisa falar de banco ou de valores: "Histórico escolar" é tarefa de verdade
  return /^[^a-z0-9]*historico\b/.test(p) && (/\b(?:entrada|saida|saldo|fatura|banco|extrato|movimenta)/.test(p) || !!bancoDoTexto(p)) && (/\b20\d\d\b/.test(p.slice(0, 60)) || (!!bancoPeloNome(p) && new RegExp(RE_MES_HIST).test(p)));
}
/** O banco do texto: o que vem depois de "conta" ou "cartão"; senão, o primeiro que aparece. */
function bancoDoTexto(p) {
  const m = /\b(?:conta|cartao|banco|carteira)\s+(?:corrente\s+)?(?:d[aoe]\s+)?([a-z0-9][a-z0-9 .&-]{0,30})/.exec(p), dito = m && bancoPeloNome(m[1].split(/\s[-(]|[(:;]/)[0]);
  if (dito) return dito;
  const pal = p.replace(/^[^a-z0-9]*historico\s*/, '').split(/[^a-z0-9&]+/).slice(0, 40);
  for (let i = 0; i < pal.length; i++) for (let n = 3; n; n--) { const b = pal.length >= i + n && bancoPeloNome(pal.slice(i, i + n).join(' ')); if (b) return b; }
  return '';
}
/**
 * Lê um texto de histórico. Devolve { banco, cartao, ano, meses: [{ k, entrou, saiu, saldo, liq, obs }], obs, cortado, total } ou null.
 * Entende "entradas/saídas/saldo: jan 1/2/3; fev…", "jan 1/2/3; fev…" e "janeiro: entradas X, saídas Y, saldo final Z".
 * As tarefas cortavam o texto em 200 letras: cortado avisa. O que foi colado vem inteiro.
 */
function lerHistorico(texto, colado = false) {
  const t = str(texto).replace(/\s+/g, ' ').normalize('NFC'), p = liso(t), banco = bancoDoTexto(p), anoM = /\b(20\d\d)\b/.exec(p);
  if (!banco || !anoM) return null;
  const ano = anoM[1], cortado = !colado && str(texto).length >= 198, cabeca = p.slice(0, 80), cartao = /\bcartao\b|\bfaturas?\b/.test(cabeca) && !/\bconta\b/.test(cabeca);
  const meses = new Map(), usado = [], total = {};      // usado: pedaços do texto que já viraram campo. total: o que o texto diz que dá a soma
  const doMes = (nome, a) => `${a ? (a.length === 2 ? `20${a}` : a) : ano}-${pad2(MESES_PT.findIndex((m) => m.startsWith(nome.slice(0, 3))) + 1)}`;
  const por = (k, v) => meses.set(k, { ...(meses.get(k) || { k }), ...v });
  // Número encostado no fim de um texto cortado pode ter perdido algarismos: só vale com os centavos
  const inteiro = (s, fim) => !cortado || fim < p.length || /,\d\d$/.test(s);

  // 1. A ordem dos valores está escrita antes: "entradas/saídas/líquido:"
  const ordens = [...p.matchAll(new RegExp(`\\b(?:${RE_ROTULO})(?:\\s*[/|]\\s*(?:${RE_ROTULO})|\\s*,\\s*(?:${RE_ROTULO})(?=\\s*(?:,|/|\\||:|e\\s))|\\s+e\\s+(?:${RE_ROTULO}))+\\s*:?`, 'g'))].map((m) => ({ ini: m.index, fim: m.index + m[0].length, dois: /:$/.test(m[0]), r: [...m[0].matchAll(new RegExp(`\\b(?:${RE_ROTULO})\\b`, 'g'))].map((x) => qualRotulo(x[0])) }));
  const ordem = ordens.sort((a, b) => b.dois - a.dois || b.r.length - a.r.length || b.ini - a.ini)[0];
  // 2. O mês vem logo antes dos valores, separados por barra. "dez 01-30" é um período, não um valor
  const RE_LISTA = new RegExp(`(${RE_MES_HIST})${RE_ANO}\\s*(?:[:=]\\s*|[-–—]\\s+)?(?!\\d\\d?\\s*(?:[-–—]|a\\b|ate\\b)\\s*\\d)(${RE_NUM}(?:\\s*[/|]\\s*${RE_NUM})*)`, 'g');
  const lista = (de) => [...p.matchAll(RE_LISTA)].filter((m) => m.index >= de);
  let itens = ordem ? lista(ordem.fim) : [], campos = ordem ? ordem.r : [];
  if (!itens.length) {
    const l = lista(0);
    if (l.length > 1 || (l.length === 1 && /[/|]/.test(l[0][3]))) {
      const n = Math.max(...l.map((m) => m[3].split(/[/|]/).length)), so = Object.keys(ROTULOS).filter((r) => new RegExp(`\\b(?:${ROTULOS[r]})\\b`).test(p.slice(0, l[0].index)));
      campos = n === 1 ? [cartao ? 'saiu' : so.length === 1 ? so[0] : ''] : ['entrou', 'saiu', 'saldo'].slice(0, n);
      if (campos[0]) itens = l;
    }
  }
  if (itens.length) {
    itens.forEach((m, i) => {
      const v = {}, fim = m.index + m[0].length, partes = m[3].split(/[/|]/);
      partes.forEach((x, j) => { if (campos[j] && (j < partes.length - 1 || inteiro(x, fim))) v[campos[j]] = lerNumero(x.trim()); });
      const ate = i + 1 < itens.length ? itens[i + 1].index : p.length, resto = arrumarObs(t.slice(fim, ate));
      if (i + 1 < itens.length || !/^\s*[.;]/.test(t.slice(fim, ate))) { if (/[a-zà-ú]{3}/i.test(resto)) v.obs = resto; usado.push([m.index, ate]); } else usado.push([m.index, fim]);
      por(doMes(m[1], m[2]), v);
    });
    if (ordem && itens[0].index >= ordem.fim) usado.push([ordem.ini, ordem.fim]);
    const fimLista = itens[itens.length - 1].index + itens[itens.length - 1][0].length;
    const tot = new RegExp(`\\b(?:total|totais)\\b[^\\d]{0,20}?((?:\\s*(?:de\\s+|:\\s*)?(?:${RE_ROTULO})\\s*:?\\s*${RE_NUM}[\\s,;/e]*)+)`).exec(p.slice(fimLista));
    if (tot) {
      [...tot[1].matchAll(new RegExp(`(${RE_ROTULO})\\s*:?\\s*(${RE_NUM})`, 'g'))].forEach((x) => { total[qualRotulo(x[1])] = lerNumero(x[2]); });
      usado.push([fimLista + tot.index, fimLista + tot.index + tot[0].length]);
    }
  } else {
    // 3. Cada valor com o nome dele. O mês vale até aparecer outro mês com valores repetidos
    const mudo = p.replace(/\([^)]*\)/g, (x) => (new RegExp(RE_ROTULO).test(x) ? x : ' '.repeat(x.length))).replace(new RegExp(`${RE_MES_HIST}${RE_ANO}\\s*(?:-|–|—|a|ate)\\s*${RE_MES_HIST}${RE_ANO}`, 'g'), (x) => ' '.repeat(x.length)).replace(new RegExp(`\\b(?:ate|desde)\\s+${RE_MES_HIST}${RE_ANO}`, 'g'), (x) => ' '.repeat(x.length));
    const ms = [...mudo.matchAll(new RegExp(`(${RE_MES_HIST})${RE_ANO}|\\b(0?[1-9]|1[0-2])/(20\\d\\d)\\b`, 'g'))].map((m) => ({ ini: m.index, fim: m.index + m[0].length, k: m[1] ? doMes(m[1], m[2]) : `${m[4]}-${pad2(m[3])}` }));
    const rot = [...mudo.matchAll(new RegExp(`\\b(?:${RE_ROTULO})\\b`, 'g'))].map((m) => ({ r: qualRotulo(m[0]), ini: m.index, fim: m.index + m[0].length }));
    let atual = ms.length ? ms[0].k : ano, jaTem = {};
    rot.forEach((x, i) => {
      const ate = Math.min(i + 1 < rot.length ? rot[i + 1].ini : p.length, x.fim + 90), trecho = mudo.slice(x.fim, ate);
      const ns = [...trecho.matchAll(new RegExp(RE_NUM, 'g'))].map((n) => ({ s: n[0], ini: x.fim + n.index, fim: x.fim + n.index + n[0].length })).filter((n) => !/^\s*(?:%|x\b|vezes|lancamentos?|transac|compras?|pix\b|dias?\b|\/)/.test(mudo.slice(n.fim, n.fim + 16)) && !/[/\d]$/.test(mudo.slice(0, n.ini)) && !/^20\d\d$/.test(n.s.trim()));
      const n = ns.find((y) => /r\$|,\d\d?$|mil$|k$/.test(y.s)) || ns[0];
      if (!n || !inteiro(n.s, n.fim)) return;
      const mes = ms.filter((m) => m.ini < x.ini).pop();
      if (mes && mes.k !== atual && (x.r in jaTem)) { atual = mes.k; jaTem = {}; }
      if (x.r in jaTem) return;                         // o primeiro valor é o total; os outros são detalhe
      jaTem[x.r] = 1;
      por(atual, { [x.r]: lerNumero(n.s) });
      usado.push([x.ini - /(?:(?:\be\s+)?\b(?:total|soma|valor)\s+(?:de|das|dos)\s+|\be\s+|\bfechou com\s+)?$/.exec(mudo.slice(0, x.ini))[0].length, /^\s*(?:de|em)\s*$/.test(mudo.slice(n.fim)) ? p.length : n.fim]);
    });
    if (meses.size) ms.filter((m) => meses.has(m.k)).slice(0, meses.size).forEach((m) => usado.push([m.ini, m.fim]));
    else if (new Set(ms.map((m) => m.k)).size === 1) { por(ms[0].k, {}); usado.push([ms[0].ini, ms[0].fim]); }
  }
  // O líquido não vira campo. Serve para achar o que faltou e para conferir
  meses.forEach((m) => {
    if (m.liq == null) return;
    if (m.entrou != null && m.saiu == null) m.saiu = round2(m.entrou - m.liq);
    else if (m.saiu != null && m.entrou == null) m.entrou = round2(m.saiu + m.liq);
  });
  // O que não virou campo é a observação
  let obs = t;
  usado.sort((a, b) => b[0] - a[0]).forEach(([a, b]) => { obs = `${obs.slice(0, a)} ${obs.slice(b)}`; });
  const nome = norm(BANCOS[banco].nome);
  obs = arrumarObs(obs.replace(/^[^\p{L}\d]*hist[oó]rico\s*/iu, '').replace(/\b20\d\d\b\s*/, '').replace(/^\s*[-–—:|]*\s*(?:d[aoe]\s+)?(?:conta|cart[aã]o|banco)\s+(?!do brasil)(?:corrente\s+)?(?:d[aoe]\s+)?/i, ''), nome);
  return { banco, cartao, ano, meses: [...meses.values()].sort((a, b) => a.k.localeCompare(b.k)), obs, cortado, total };
}
/** Tira o nome do banco e a pontuação que sobrou nas pontas. */
function arrumarObs(s, nome = '') {
  let o = str(s).replace(/\s+/g, ' ').trim();
  o = o.replace(/^[\s\-–—:;,.|/)]+/, '');
  if (nome && liso(o).startsWith(nome)) o = o.slice(nome.length);
  if (/^[^a-z]*(?:entradas?|saidas?|saldos?|faturas?|e|total|de|do|com|\W)+$/.test(liso(o))) return '';
  o = o.replace(/^[\s\-–—:;,.|/)]+/, '').replace(/^\(([^)]*)\)\s*[-–—:;,.]*\s*/, '$1. ').replace(/\s+([,.;:)])/g, '$1').replace(/([,;:])\s*(?=[,.;:])/g, '').replace(/[\s\-–—:;,|/(]+$/, '').trim();
  o = o.replace(/\. ([a-zà-ú])/g, (_, c) => `. ${c.toUpperCase()}`).replace(/\.$/, '');
  if (o.length > 140) o = `${o.slice(0, 139).replace(/\s+\S*$/, '')}…`;
  return /[a-zà-ú]{2}/i.test(o) ? o[0].toUpperCase() + o.slice(1) : '';
}

/* ─── Guardar ──────────────────────────────────────────────────────── */
const nomeHist = (h) => `${h.nome}${h.cartao ? ', cartão' : ''}`;
const quandoHist = (k) => (k.length === 4 ? `${k}, o ano todo` : mesFalado(k));
/** Um registro novo ou por cima do que já existe para o mesmo banco e mês. Valor que não veio não apaga o que já estava. */
function gravarHist(h) {
  const novo = { id: idHist(h), banco: h.banco || '', nome: h.banco ? BANCOS[h.banco].nome : h.nome, k: h.k, entrou: null, saiu: null, saldo: null, ...(h.cartao ? { cartao: true } : {}) };
  let r = data.historico.find((x) => x.id === novo.id);
  if (!r) data.historico.push(r = novo);
  ['entrou', 'saiu', 'saldo'].forEach((c) => { if (h[c] != null) r[c] = round2(h[c]); });
  if (!r.cartao) ['entrou', 'saiu'].forEach((c) => { const s = c + 'Seu', v = h[s] != null ? h[s] : r[s]; if (v != null && r[c] != null) r[s] = round2(clamp(v, 0, Math.max(r[c], 0))); });
  if (h.obs) r.obs = str(h.obs).slice(0, 140);
  if (h.orig && h.orig.length) r.orig = [...new Set((r.orig || []).concat(h.orig))].slice(0, 20);
  return r;
}
/** Registros de um ano, juntos por banco (conta e cartão separados). */
function bancosDoAno(ano) {
  const m = new Map();
  data.historico.filter((h) => h.k.slice(0, 4) === String(ano)).forEach((h) => {
    const id = idHist({ ...h, k: '' });
    if (!m.has(id)) m.set(id, { id, banco: h.banco, nome: nomeHist(h), cartao: !!h.cartao, meses: [], ano: null });
    if (h.k.length === 4) m.get(id).ano = h; else m.get(id).meses.push(h);
  });
  return [...m.values()].map((b) => {
    b.meses.sort((x, y) => x.k.localeCompare(y.k));
    const fonte = b.meses.some((x) => x.entrou != null || x.saiu != null) || !b.ano ? b.meses : [b.ano], com = b.meses.filter((x) => x.saldo != null);
    b.entrou = round2(sum(fonte, (x) => x.entrou || 0)); b.saiu = round2(sum(fonte, (x) => x.saiu || 0));
    // Diferença só quando todo mês tem os dois valores: com um faltando, o número engana
    b.dif = fonte.length && fonte.every((x) => x.entrou != null && x.saiu != null) ? round2(b.entrou - b.saiu) : null;
    b.ultimo = com[com.length - 1] || (b.ano && b.ano.saldo != null ? b.ano : null);
    return b;
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
/** Saldo do mês anterior + entrou − saiu tem que dar o saldo do mês. Devolve a diferença, ou 0. */
function furoHist(h, antes) {
  if (!antes || antes.saldo == null || h.saldo == null || h.entrou == null || h.saiu == null || antes.k !== shiftKey(h.k, -1)) return 0;
  const d = round2(h.saldo - (antes.saldo + h.entrou - h.saiu));
  return Math.abs(d) < 0.01 ? 0 : d;
}

/* ─── Quanto cada mês somou: extrato ou histórico, nunca os dois ───── */
/** A pessoa anotou algo no mês? Parcela que o app lança sozinho não conta: o mês continua sem extrato. */
const temExtrato = (k) => incomes(k).length > 0 || cats(k).some((c) => c.transactions.some((t) => !t.compra));
/** Anotou algo à mão, sem contar o que veio de um extrato em arquivo. Aí o mês é da pessoa, e o histórico fica fora. */
const temMao = (k) => incomes(k).some((e) => !e.lote) || cats(k).some((c) => c.transactions.some((t) => !t.compra && !t.lote));
/** Entrou e saiu de um registro, já sem as transferências que a pessoa descontou. */
const semSeu = (h) => ({ entrou: h.entrou == null ? null : round2(h.entrou - (h.entrouSeu || 0)), saiu: h.saiu == null ? null : round2(h.saiu - (h.saiuSeu || 0)) });
const faltaDescontar = (h) => (h.entrou != null && h.entrouSeu == null) || (h.saiu != null && h.saiuSeu == null);
/**
 * O que entrou e saiu no mês e de onde veio o número: 'extrato', 'historico', 'misto' (extrato de um banco e histórico de outro) ou '' (sem dados).
 * O extrato em arquivo substitui o histórico do banco dele naquele mês. O que foi anotado à mão substitui todos.
 * Dinheiro entre contas da pessoa, RDB e pagamento de fatura não somam, e investimento vem separado, em investiu (origem.js).
 * A fatura do cartão no histórico fica fora: o pagamento dela já saiu da conta. hs: os registros do histórico que entraram na soma.
 */
function mesTotal(k) {
  const lotes = extratosDo(k), mao = temMao(k), tem = temExtrato(k);
  const hs = mao ? [] : data.historico.filter((x) => x.k === k && !x.cartao && (x.entrou != null || x.saiu != null) && !lotes.some((y) => y.banco === idHist({ ...x, k: '' })));
  const l = hs.map(semSeu), soma = (c) => { const v = l.filter((x) => x[c] != null); return v.length ? round2(sum(v, (x) => x[c])) : null; };
  if (hs.length && !tem) return { k, fonte: 'historico', entrou: soma('entrou'), saiu: soma('saiu'), investiu: 0, comTransf: hs.some(faltaDescontar), hs };
  const s = stats(k), inv = investidoNoMes(k);
  return { k, fonte: hs.length ? 'misto' : tem || s.renda || s.spent || lotes.length ? 'extrato' : '', entrou: round2(s.renda + (soma('entrou') || 0)), saiu: round2(s.spent - inv.gasto + (soma('saiu') || 0)), investiu: inv.total, comTransf: hs.some(faltaDescontar), hs, soLote: tem && !mao };
}
/** Soma dos meses. Com o ano todo, entra também o banco que só tem o total do ano, se nenhum mês do ano foi anotado à mão nem veio do extrato dele. */
function somaPeriodo(l, ano) {
  const anual = !ano || l.some((m) => m.fonte === 'extrato' && !m.soLote) ? [] : bancosDoAno(ano).filter((b) => !b.cartao && !data.extratos.some((x) => x.banco === b.id && +x.de.slice(0, 4) <= ano && +x.ate.slice(0, 4) >= ano) && b.ano && (b.ano.entrou != null || b.ano.saiu != null) && !b.meses.some((x) => x.entrou != null || x.saiu != null)).map((b) => b.ano);
  const todos = l.filter((m) => m.fonte).concat(anual.map(semSeu)), T = { ks: l.map((m) => m.k), anual, hist: l.filter((m) => m.hs.length), entrou: round2(sum(todos, (m) => m.entrou)), saiu: round2(sum(todos, (m) => m.saiu)) };
  T.sobrou = round2(T.entrou - T.saiu); T.investiu = round2(sum(l, (m) => m.investiu || 0)); T.comTransf = T.hist.some((m) => m.comTransf) || anual.some(faltaDescontar);
  return T;
}

/* ─── Descontar as transferências entre contas da pessoa ───────────── */
/** Os registros que estão entrando na soma do período, um por linha, com quanto foi transferência. */
function openDescontar(de, ate, ano) {
  const l = somaPeriodo(Array.from({ length: monthsBetween(de, ate) + 1 }, (_, i) => mesTotal(shiftKey(de, i))), +ano || 0), hs = l.hist.flatMap((m) => m.hs).concat(l.anual).sort((a, b) => a.k.localeCompare(b.k) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const campo = (h, c, t) => (h[c] == null ? '<span></span>' : `<label><span>${t} ${money(h[c])}</span><span class="input-wrap"><span class="prefix">R$</span><input class="input" name="${c}Seu" inputmode="decimal" placeholder="0,00" value="${h[c + 'Seu'] == null ? '' : moneyInput(h[c + 'Seu'])}" aria-label="Transferências no que ${c} em ${esc(quandoHist(h.k))}, ${esc(h.nome)}"></span></label>`);
  openModal({ id: 'descontar', title: 'Descontar transferências', sub: 'Quanto de cada valor foi dinheiro seu mudando de conta', width: 520, body: `<form data-form="descontar" id="descontarForm" autocomplete="off" novalidate>${hs.map((h) => `<div class="desconta" data-id="${esc(h.id)}"><b>${esc(quandoHist(h.k)).replace(/^./, (a) => a.toUpperCase())}<small>${esc(h.nome)}</small></b>${campo(h, 'entrou', 'Entrou')}${campo(h, 'saiu', 'Saiu')}</div>`).join('')}</form>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="descontarForm">Salvar</button>' });
}
/** Campo vazio é "ainda não sei". Zero diz que não houve transferência. */
function saveDescontar(f) {
  const l = [];
  for (const el of $$('.desconta', f)) {
    const h = data.historico.find((x) => x.id === el.dataset.id);
    for (const i of $$('input', el)) {
      const c = i.name, v = i.value.trim() ? parseMoney(i.value) : null, max = h[c.replace('Seu', '')];
      if (v != null && (isNaN(v) || v < 0)) return markInvalid(i, 'Valor inválido');
      if (v > max) return markInvalid(i, `Não pode passar de ${fmt(max)}`);
      l.push([h, c, v]);
    }
  }
  const snap = snapshot();
  l.forEach(([h, c, v]) => { if (v == null) delete h[c]; else h[c] = round2(v); });
  save(); closeModal('descontar'); renderAll();
  undoToast('Transferências descontadas', snap);
}

/* ─── A parte de "O ano" ───────────────────────────────────────────── */
/** Na tabela o R$ não aparece: são quatro colunas em uma tela de celular. */
const valHist = (v) => (v == null ? '<span class="dim">não sei</span>' : money(v).replace(/R\$\s?/, ''));
/** Tabela dos meses de um banco. Serve para o que já está guardado e para conferir antes de passar. */
function tabelaHistHTML(b, act, avisos = {}) {
  if (!b.meses.length && !(b.ano && (b.ano.entrou != null || b.ano.saiu != null || b.ano.saldo != null))) return '';
  const linhas = b.meses.length ? b.meses : [b.ano], temSaldo = linhas.some((h) => h.saldo != null);
  const cab = b.cartao ? ['Fatura'] : ['Entrou', 'Saiu', temSaldo ? 'Saldo' : 'Diferença'];
  const linha = (h, i) => {
    const furo = furoHist(h, linhas[i - 1]), dif = h.entrou != null && h.saiu != null ? round2(h.entrou - h.saiu) : null, ult = temSaldo ? h.saldo : dif;
    const nota = [furo ? `<b class="neg">não bate, ${furo > 0 ? 'sobram' : 'faltam'} ${money(Math.abs(furo))}</b>` : '', avisos[h.k] ? `<b class="neg">${avisos[h.k]}</b>` : '', h.obs && h !== b.ano ? esc(h.obs) : ''].filter(Boolean).join('<br>');
    return `<tr data-act="${act}" data-id="${esc(h.id)}" tabindex="0" role="button" class="${nota ? 'com-nota' : ''}"><td>${h.k.length === 4 ? 'Ano' : esc(monthShortName(h.k))}</td>${(b.cartao ? [h.saiu] : [h.entrou, h.saiu, ult]).map((v, j) => `<td class="${j === 2 && v < 0 ? 'neg' : ''}">${valHist(v)}</td>`).join('')}</tr>${nota ? `<tr class="nota"><td colspan="4">${nota}</td></tr>` : ''}`;
  };
  // Faltou o valor de algum mês: a soma da coluna ficaria errada, então não aparece
  const soma = (c) => (linhas.some((h) => h[c] == null) ? null : b[c]), te = soma('entrou'), ts = soma('saiu');
  const tot = b.cartao ? [ts] : [te, ts, temSaldo || te == null || ts == null ? null : round2(te - ts)];
  return `<table class="data hist-tab"><thead><tr><th>Mês</th>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map(linha).join('')}</tbody>${linhas.length > 1 ? `<tfoot><tr><td>Total</td>${tot.map((v) => `<td>${v == null ? '' : valHist(v)}</td>`).join('')}</tr></tfoot>` : ''}</table>`;
}
function bancoHistHTML(b) {
  const n = b.meses.length, quais = !n ? '' : n === 1 ? monthName(b.meses[0].k).toLowerCase() : `${monthShortName(b.meses[0].k).toLowerCase()} a ${monthShortName(b.meses[n - 1].k).toLowerCase()}`;
  const lado = b.ultimo ? `<b class="${b.ultimo.saldo < 0 ? 'neg' : ''}">${money(b.ultimo.saldo)}</b><small>${b.ultimo.k.length === 4 ? 'saldo' : `saldo em ${monthShortName(b.ultimo.k).toLowerCase()}`}</small>` : b.cartao ? `<b>${money(b.saiu)}</b><small>em faturas</small>` : b.dif != null ? `<b>${money(b.dif)}</b><small>diferença</small>` : '';
  const aberto = ui.histAberto && ui.histAberto.has(b.id);
  return `<details class="mais hist" data-hist="${esc(b.id)}" ${aberto ? 'open' : ''}><summary>${logoImg(b.banco, 'linha-logo') || `<span class="banco linha-logo sem">${esc(b.nome[0] || '')}</span>`}<span class="nome">${esc(b.nome)}${quais ? `<small>${quais}</small>` : ''}</span><span class="val">${lado}</span>${icon('chev-d')}</summary>
    ${b.ano && b.ano.obs ? `<button class="hist-obs" data-act="hist-editar" data-id="${esc(b.ano.id)}">${esc(b.ano.obs)}</button>` : ''}${tabelaHistHTML(b, 'hist-editar')}
    <div class="hist-pe"><button class="link-btn" data-act="hist-novo" data-banco="${esc(b.id)}">${icon('plus', 'i-sm')}Outro mês</button>${b.ano && b.ano.orig ? `<button class="link-btn" data-act="hist-texto" data-id="${esc(b.ano.id)}">Texto original</button>` : ''}</div></details>`;
}
/** Chamada para conferir os históricos que ainda estão nas tarefas. */
function chamadaHistHTML() {
  const n = data.tarefas.filter((t) => ehHist(t.txt)).length;
  return n ? `<button class="chamada c1" data-act="hist-rever"><span>${n === 1 ? 'Um histórico está em Tarefas' : `${n} históricos estão em Tarefas`}<small>Confira e passe para O ano</small></span>${icon('chev-r')}</button>` : '';
}
function historicoHTMLdoAno(ano) {
  const l = bancosDoAno(ano);
  return `<section class="section historico"><div class="section-head"><h2 class="section-title">Histórico por banco</h2></div>
    ${chamadaHistHTML()}${l.map(bancoHistHTML).join('')}
    <div class="hist-pe"><button class="link-btn" data-act="hist-novo">${icon('plus', 'i-sm')}Anotar um mês</button><button class="link-btn" data-act="hist-colar">Colar um texto</button></div></section>`;
}

/* ─── Anotar ou corrigir um mês ────────────────────────────────────── */
/** Bancos que a pessoa já usa primeiro, depois todos. */
function opcoesDeBanco(sel) {
  const op = (id) => `<option value="${id}" ${id === sel ? 'selected' : ''}>${esc(BANCOS[id].nome)}</option>`, meus = [...new Set(data.contas.map(bancoDe).concat(data.historico.map((h) => h.banco), sel && BANCOS[sel] ? sel : ''))].filter(Boolean);
  const resto = Object.keys(BANCOS).filter((b) => !meus.includes(b)).sort((a, b) => BANCOS[a].nome.localeCompare(BANCOS[b].nome, 'pt-BR'));
  return `${meus.length ? `<optgroup label="Os seus">${meus.map(op).join('')}</optgroup>` : ''}<optgroup label="Todos">${resto.map(op).join('')}</optgroup><option value="" ${sel === '' ? 'selected' : ''}>Outro</option>`;
}
/** h: o registro ou o rascunho. rev: está conferindo antes de passar (muda só o rascunho). */
function openHistForm(h, { novo = false, rev = false } = {}) {
  const v = (n) => (h[n] == null ? '' : moneyInput(h[n])), campo = (n, l) => `<div class="field" data-campo="${n}"><label for="hi-${n}">${l} <span class="opt">(opcional)</span></label><div class="input-wrap"><span class="prefix">R$</span><input class="input" id="hi-${n}" name="${n}" inputmode="decimal" placeholder="0,00" value="${v(n)}"></div></div>`;
  const mes = h.k.length === 4 ? '' : h.k.slice(5), sel = BANCOS[h.banco] ? h.banco : h.nome || novo === 'vazio' ? '' : 'nubank';
  openModal({ id: 'hist', title: novo ? 'Anotar um mês' : esc(nomeHist(h)), sub: novo ? '' : esc(quandoHist(h.k)), width: 440, body: `<form data-form="hist" id="histForm" data-id="${novo ? '' : esc(h.id)}" data-rev="${rev ? '1' : ''}" autocomplete="off" novalidate>
      <div class="row-2 keep"><div class="field"><label for="hi-banco">Banco</label><select class="input" id="hi-banco" name="banco" data-change="hist-banco">${opcoesDeBanco(sel)}</select></div>
        <div class="field"><label for="hi-de">É da</label><select class="input" id="hi-de" name="cartao" data-change="hist-banco"><option value="">Conta</option><option value="1" ${h.cartao ? 'selected' : ''}>Fatura do cartão</option></select></div></div>
      <div class="field" data-outro hidden><label for="hi-nome">Nome do banco</label><input class="input" id="hi-nome" name="nome" maxlength="40" value="${esc(h.banco ? '' : h.nome || '')}"></div>
      <div class="row-2 keep"><div class="field"><label for="hi-mes">Mês</label><select class="input" id="hi-mes" name="mes">${MONTHS.map((_, i) => `<option value="${pad2(i + 1)}" ${mes === pad2(i + 1) ? 'selected' : ''}>${esc(monthName(`2026-${pad2(i + 1)}`))}</option>`).join('')}<option value="" ${mes ? '' : 'selected'}>O ano todo</option></select></div>
        <div class="field"><label for="hi-ano">Ano</label><input class="input" id="hi-ano" name="ano" type="number" inputmode="numeric" min="2000" max="2099" value="${h.k.slice(0, 4)}"></div></div>
      <div class="row-2 keep" data-linha>${campo('entrou', 'Entrou')}${campo('saiu', 'Saiu')}</div>${campo('saldo', 'Saldo final')}
      <div class="field"><label for="hi-obs">Observação <span class="opt">(opcional)</span></label><input class="input" id="hi-obs" name="obs" maxlength="140" value="${esc(h.obs || '')}"></div></form>`,
    foot: `${novo ? '<button type="button" class="btn btn-ghost" data-close>Cancelar</button>' : `<button type="button" class="btn btn-danger shrink" data-act="hist-apagar" data-id="${esc(h.id)}" data-rev="${rev ? '1' : ''}">Excluir</button>`}<button type="submit" class="btn btn-primary" form="histForm">Salvar</button>` });
  pintarHistForm();
}
function pintarHistForm() {
  const f = $('#histForm');
  if (!f) return;
  const c = !!f.cartao.value;
  $('[data-outro]', f).hidden = !!f.banco.value;
  $('[data-campo="entrou"]', f).hidden = $('[data-campo="saldo"]', f).hidden = c;
  $('label[for="hi-saiu"]', f).firstChild.textContent = c ? 'Total da fatura ' : 'Saiu ';
  $('[data-linha]', f).classList.toggle('row-2', !c);
}
/** Lê o formulário. Campo vazio é "não sei", que é diferente de zero. */
function lerHistForm(f) {
  const banco = f.banco.value, nome = banco ? BANCOS[banco].nome : str(f.nome.value), ano = +f.ano.value, c = !!f.cartao.value, h = { banco, nome, k: `${ano}${f.mes.value ? `-${f.mes.value}` : ''}`, obs: str(f.obs.value), ...(c ? { cartao: true } : {}) };
  if (!nome) { markInvalid(f.nome, 'Diga o nome do banco'); return null; }
  if (!(ano >= 2000 && ano <= 2099)) { markInvalid(f.ano, 'Ano inválido'); return null; }
  for (const n of ['entrou', 'saiu', 'saldo']) {
    const x = c && n !== 'saiu' ? '' : f[n].value.trim();
    h[n] = x ? parseMoney(x) : null;
    if (x && (isNaN(h[n]) || (n !== 'saldo' && h[n] < 0))) { markInvalid(f[n], 'Valor inválido'); return null; }
  }
  if (h.entrou == null && h.saiu == null && h.saldo == null && !h.obs) { markInvalid(f.saiu, 'Preencha um valor ou a observação'); return null; }
  h.id = idHist(h);
  return h;
}
function abrirBancoHist(h) { ui.histAberto = (ui.histAberto || new Set()).add(idHist({ ...h, k: '' })); ui.reportYear = +h.k.slice(0, 4); }
function salvarHist(f) {
  const h = lerHistForm(f);
  if (!h) return;
  if (f.dataset.rev) { corrigirRascunho(f.dataset.id, h); return; }
  const antes = data.historico.find((x) => x.id === f.dataset.id), ja = data.historico.find((x) => x.id === h.id && x !== antes);
  if (ja) { markInvalid(f.mes, 'Já existe um registro deste mês'); return; }
  const snap = snapshot();
  if (antes) data.historico = data.historico.filter((x) => x !== antes);
  const r = { ...h, ...(antes && antes.orig ? { orig: antes.orig } : {}) };
  // Corrigiu o valor: o desconto continua, se ainda couber nele
  ['entrou', 'saiu'].forEach((c) => { if (antes && antes[c + 'Seu'] != null && r[c] != null) r[c + 'Seu'] = Math.min(antes[c + 'Seu'], Math.max(r[c], 0)); });
  if (!r.obs) delete r.obs;
  data.historico.push(r);
  abrirBancoHist(r);
  save(); closeModal('hist'); renderAll();
  undoToast(`${nomeHist(r)}, ${quandoHist(r.k)}: guardado`, snap);
}

/* ─── Conferir antes de passar ─────────────────────────────────────── */
/** { grupos: [{ id, banco, nome, cartao, recs: Map k → rascunho, avisos, tarefas: ids, textos }], soltos: [{ txt, tarefa }] } */
let revisao = null;
function montarRevisao(textos) {
  const grupos = new Map(), soltos = [];
  textos.forEach(({ txt, tarefa }) => {
    const l = lerHistorico(txt, tarefa == null);
    if (!l) { soltos.push({ txt, tarefa }); return; }
    const base = { banco: l.banco, nome: BANCOS[l.banco].nome, ...(l.cartao ? { cartao: true } : {}) }, id = idHist({ ...base, k: l.ano });
    if (!grupos.has(id)) grupos.set(id, { id, ...base, ano: l.ano, recs: new Map(), avisos: {}, tarefas: [], textos: [], cortado: false, total: {} });
    const g = grupos.get(id);
    if (tarefa != null) g.tarefas.push(tarefa);
    g.textos.push(txt); g.cortado = g.cortado || l.cortado; Object.assign(g.total, l.total);
    const junta = (k, v) => { const r = g.recs.get(k) || { ...base, k, entrou: null, saiu: null, saldo: null }; ['entrou', 'saiu', 'saldo'].forEach((c) => { if (r[c] == null && v[c] != null) r[c] = v[c]; }); if (v.obs) r.obs = r.obs && r.obs !== v.obs ? `${r.obs}. ${v.obs}`.slice(0, 140) : v.obs; r.id = idHist(r); g.recs.set(k, r); return r; };
    l.meses.forEach((m) => {
      const r = junta(m.k, m);
      if (m.liq != null && r.entrou != null && r.saiu != null && Math.abs(r.entrou - r.saiu - m.liq) > 0.01) g.avisos[m.k] = `o texto diz diferença de ${money(m.liq)}`;
      else if (!l.cartao && l.meses.length > 1 && (r.entrou == null) !== (r.saiu == null)) g.avisos[m.k] = 'falta um valor';
      else delete g.avisos[m.k];
    });
    if (l.obs) { if (l.meses.length === 1 && l.meses[0].k.length === 7) junta(l.meses[0].k, { obs: l.obs }); else junta(l.ano, { obs: l.obs }); }
    if (!l.meses.length && !l.obs) { grupos.get(id).tarefas.pop(); g.textos.pop(); if (!g.textos.length) grupos.delete(id); soltos.push({ txt, tarefa }); }
  });
  return { grupos: [...grupos.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), soltos };
}
/** O texto trazia a soma do ano? Diz se ela bate com os meses lidos. */
function somaHTML(g, b) {
  const l = [['entrou', 'entradas'], ['saiu', 'saídas']].filter(([c]) => g.total[c] != null), erra = l.filter(([c]) => Math.abs(g.total[c] - b[c]) > 0.01);
  if (!l.length) return '';
  return erra.length ? `<p class="rev-aviso">${erra.map(([c, n]) => `O texto diz ${money(g.total[c])} de ${n}, e os meses somam <b class="neg">${money(b[c])}</b>.`).join('<br>')}</p>` : '<p class="rev-ok">A soma bate com o total do texto.</p>';
}
const grupoRev = (id) => revisao && revisao.grupos.find((g) => g.id === id);
/** O grupo no mesmo formato de um banco guardado, para usar a mesma tabela. */
function comoBanco(g) {
  const recs = [...g.recs.values()].sort((a, b) => a.k.localeCompare(b.k)), meses = recs.filter((r) => r.k.length === 7), ano = recs.find((r) => r.k.length === 4) || null, soma = (c) => round2(sum(meses, (r) => r[c] || 0));
  return { banco: g.banco, cartao: g.cartao, meses, ano, entrou: soma('entrou'), saiu: soma('saiu') };
}
function revisaoHTML() {
  const { grupos, soltos } = revisao;
  if (!grupos.length && !soltos.length) return '<section class="empty"><h3>Tudo conferido</h3></section>';
  const grupo = (g) => {
    const b = comoBanco(g), n = b.meses.length;
    return `<section class="rev" data-grupo="${esc(g.id)}"><div class="rev-cab">${logoImg(g.banco, 'linha-logo')}<h3>${esc(nomeHist(g))}</h3></div>
      ${g.cortado ? `<p class="rev-aviso"><b>Este texto foi cortado em 200 letras.</b> ${n ? `Só chegou até ${esc(monthName(b.meses[n - 1].k).toLowerCase())}.` : ''} <button type="button" class="link-btn" data-act="hist-colar">Colar o texto completo</button></p>` : ''}
      ${b.ano && b.ano.obs ? `<button type="button" class="hist-obs" data-act="rev-editar" data-id="${esc(b.ano.id)}">${esc(b.ano.obs)}</button>` : ''}
      ${tabelaHistHTML(b, 'rev-editar', g.avisos)}${somaHTML(g, b)}
      <details class="mais"><summary>${plural(g.textos.length, 'Texto original', 'textos originais').replace(/^1 /, '')}${icon('chev-d')}</summary>${g.textos.map((t) => `<p class="rev-texto">${esc(t)}</p>`).join('')}</details>
      <button type="button" class="btn btn-primary btn-block" data-act="rev-passar" data-id="${esc(g.id)}">${n ? `Está certo, guardar ${plural(n, 'mês', 'meses')}` : 'Está certo, guardar'}</button></section>`;
  };
  return `<p class="hint">Veja se os números batem com o texto. Para corrigir, toque na linha.</p>${grupos.map(grupo).join('')}
    ${soltos.length ? `<section class="rev"><div class="rev-cab"><h3>Não consegui ler</h3></div>${soltos.map((s, i) => `<p class="rev-texto">${esc(s.txt)}</p><div class="hist-pe"><button type="button" class="btn btn-secondary btn-sm" data-act="rev-solto" data-i="${i}">Preencher</button>${s.tarefa != null ? `<button type="button" class="btn btn-secondary btn-sm" data-act="rev-arquivar" data-i="${i}">Mandar para o Arquivo</button>` : ''}</div>`).join('')}</section>` : ''}`;
}
function openRevisao(textos) {
  revisao = montarRevisao(textos);
  openModal({ id: 'histrev', title: 'Conferir o histórico', width: 520, body: `<div data-revisao>${revisaoHTML()}</div>` });
}
function pintarRevisao() { const el = $('[data-revisao]'); if (el && revisao) el.innerHTML = revisaoHTML(); }
const reverTarefas = () => openRevisao(data.tarefas.filter((t) => ehHist(t.txt)).map((t) => ({ txt: t.txt, tarefa: t.id })));
/** Corrigiu uma linha antes de passar. Se mudou o banco ou o mês, ela vai para o lugar novo. */
function corrigirRascunho(id, h) {
  const solto = /^solto:(\d+)$/.exec(id);
  if (solto) {
    const s = revisao.soltos.splice(+solto[1], 1)[0];
    revisao.grupos.push({ id: `${idHist({ ...h, k: h.k.slice(0, 4) })}#${revisao.grupos.length}`, banco: h.banco, nome: h.nome, ...(h.cartao ? { cartao: true } : {}), ano: h.k.slice(0, 4), recs: new Map([[h.k, h]]), avisos: {}, tarefas: s.tarefa != null ? [s.tarefa] : [], textos: [s.txt], cortado: false, total: {} });
  } else {
    const g = revisao.grupos.find((x) => [...x.recs.values()].some((r) => r.id === id));
    if (!g) { closeModal('hist'); return; }
    const era = [...g.recs.values()].find((r) => r.id === id);
    if (h.id !== id && [...g.recs.values()].some((r) => r.id === h.id)) { markInvalid($('#histForm').mes, 'Já tem esse mês na lista'); return; }
    g.recs.delete(era.k); g.recs.set(h.k, h); delete g.avisos[era.k]; delete g.avisos[h.k];
    if (g.recs.size === 1 || idHist({ ...h, k: '' }) !== idHist({ ...g, k: '' })) { g.banco = h.banco; g.nome = h.nome; if (h.cartao) g.cartao = true; else delete g.cartao; g.recs.forEach((r) => { r.banco = h.banco; r.nome = h.nome; if (h.cartao) r.cartao = true; else delete r.cartao; r.id = idHist(r); }); }
  }
  closeModal('hist'); pintarRevisao();
}
/** Conferido: grava em campos, guarda o texto original junto e só então tira das tarefas. */
function passarGrupo(id) {
  const g = grupoRev(id);
  if (!g) return;
  const snap = snapshot(), recs = [...g.recs.values()];
  recs.forEach((r) => gravarHist(r));
  gravarHist({ banco: g.banco, nome: g.nome, cartao: g.cartao, k: g.ano, orig: g.textos });
  const sai = new Set(g.tarefas), n = data.tarefas.length;
  data.tarefas = data.tarefas.filter((t) => !sai.has(t.id));
  revisao.grupos = revisao.grupos.filter((x) => x !== g);
  abrirBancoHist({ ...g, k: g.ano });
  save(); limparNova();
  if (!revisao.grupos.length && !revisao.soltos.length) { closeModal('histrev'); if (ui.histAberto.size > 1) ui.histAberto.clear(); go('reports'); } else pintarRevisao();
  renderAll();
  undoToast(`${nomeHist(g)} está em O ano${n > data.tarefas.length ? ` e saiu das tarefas` : ''}`, snap);
}
function openColar() {
  openModal({ id: 'histcolar', title: 'Colar um texto', width: 480, body: `<form data-form="hist-colar" id="colarForm" autocomplete="off"><div class="field"><label for="hcTxt">Texto do histórico</label><textarea class="input" id="hcTxt" name="txt" rows="8" autofocus placeholder="Histórico 2026 conta Nubank. Entradas/saídas/saldo: jan 100/80/20; fev 50/60/10"></textarea><span class="hint">Um banco por linha.</span></div></form>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="colarForm">Ler</button>' });
}
/** O texto colado entra no lugar do que estava cortado, mas as tarefas dele continuam na conta para sair juntas. */
function lerColado(f) {
  const txt = f.txt.value.trim();
  if (!txt) { markInvalid(f.txt, 'Cole o texto aqui'); return; }
  // Uma linha que não diz o banco continua a de cima
  const partes = [];
  txt.split(/\n+/).map(str).filter(Boolean).forEach((l) => { if (partes.length && !(bancoDoTexto(liso(l)) && /hist[oó]rico|20\d\d/i.test(l))) partes[partes.length - 1] += ` ${l}`; else partes.push(l); });
  const novos = partes.map((p) => ({ txt: /\b20\d\d\b/.test(p) ? p : `Histórico ${ui.reportYear || currentKey().slice(0, 4)} ${p}` })), aberta = isOpen('histrev') && revisao, r = montarRevisao(novos);
  closeModal('histcolar');
  if (!aberta) { revisao = r; openModal({ id: 'histrev', title: 'Conferir o histórico', width: 520, body: `<div data-revisao>${revisaoHTML()}</div>` }); return; }
  r.grupos.forEach((g) => { const era = grupoRev(g.id); if (era) { g.tarefas = era.tarefas; g.textos = era.textos.concat(g.textos); era.recs.forEach((x, k) => { if (!g.recs.has(k)) g.recs.set(k, x); }); revisao.grupos[revisao.grupos.indexOf(era)] = g; } else revisao.grupos.push(g); });
  revisao.soltos.push(...r.soltos);
  pintarRevisao();
}

/* ─── Ligações com a página ────────────────────────────────────────── */
document.addEventListener('toggle', (e) => { const d = e.target.dataset && e.target.dataset.hist; if (!d) return; ui.histAberto = ui.histAberto || new Set(); if (e.target.open) ui.histAberto.add(d); else ui.histAberto.delete(d); }, true);
Object.assign(ACTIONS, {
  'hist-descontar': (el) => openDescontar(el.dataset.de, el.dataset.ate, el.dataset.ano),
  'hist-rever': () => reverTarefas(),
  'hist-colar': () => openColar(),
  'hist-novo': (el) => {
    const b = el.dataset.banco && bancosDoAno(ui.reportYear || currentKey().slice(0, 4)).find((x) => x.id === el.dataset.banco), ult = b && b.meses[b.meses.length - 1], ano = String(ui.reportYear || parseKey(ui.month).y);
    openHistForm({ banco: b ? b.banco : '', nome: b && !b.banco ? b.nome.replace(/, cartão$/, '') : '', cartao: b && b.cartao, k: ult && ult.k.slice(5) !== '12' ? shiftKey(ult.k, 1) : ult ? ano : ano === currentKey().slice(0, 4) ? currentKey() : `${ano}-01` }, { novo: true });
  },
  'hist-editar': (el) => { const h = data.historico.find((x) => x.id === el.dataset.id); if (h) openHistForm(h); },
  'hist-texto': (el) => { const h = data.historico.find((x) => x.id === el.dataset.id); if (h && h.orig) openModal({ id: 'histtexto', title: 'Texto original', sub: esc(nomeHist(h)), width: 480, body: h.orig.map((t) => `<p class="rev-texto">${esc(t)}</p>`).join('') }); },
  'hist-apagar': (el) => {
    if (el.dataset.rev) { const g = revisao && revisao.grupos.find((x) => [...x.recs.values()].some((r) => r.id === el.dataset.id)); if (g) { g.recs.forEach((r, k) => { if (r.id === el.dataset.id) g.recs.delete(k); }); } closeModal('hist'); pintarRevisao(); return; }
    const snap = snapshot(); data.historico = data.historico.filter((x) => x.id !== el.dataset.id); save(); closeModal('hist'); renderAll(); undoToast('Registro excluído', snap);
  },
  'rev-editar': (el) => { const r = revisao && revisao.grupos.flatMap((g) => [...g.recs.values()]).find((x) => x.id === el.dataset.id); if (r) openHistForm(r, { rev: true }); },
  'rev-solto': (el) => { const s = revisao.soltos[+el.dataset.i], a = /\b(20\d\d)\b/.exec(s.txt); openHistForm({ id: `solto:${el.dataset.i}`, banco: bancoDoTexto(liso(s.txt)), nome: '', k: a ? a[1] : String(ui.reportYear || currentKey().slice(0, 4)), obs: s.txt.replace(/^\s*hist[oó]rico\s*(?:20\d\d)?[\s:–—-]*/i, '').replace(/^./, (c) => c.toUpperCase()).slice(0, 140) }, { rev: true, novo: 'vazio' }); $('#histForm').dataset.id = `solto:${el.dataset.i}`; },
  'rev-arquivar': (el) => { const s = revisao.soltos.splice(+el.dataset.i, 1)[0], snap = snapshot(); arquivarTarefas([s.tarefa]); save(); if (!revisao.soltos.length && !revisao.grupos.length) closeModal('histrev'); else pintarRevisao(); renderAll(); undoToast('Foi para o Arquivo', snap); },
  'rev-passar': (el) => passarGrupo(el.dataset.id)
});
Object.assign(FORMS, { descontar: (f) => saveDescontar(f), hist: (f) => salvarHist(f), 'hist-colar': (f) => lerColado(f) });
Object.assign(CHANGES, { 'hist-banco': () => pintarHistForm() });
