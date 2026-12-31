'use strict';
/* =====================================================================
   PREVISTO — o que entra e sai todo mês, o que ainda vai vir em cada
   mês e a conta do mês que vem.
   O previsto nunca é gravado nos meses: é calculado a partir das contas
   de todo mês, das contas fixas e das parcelas. Vira de verdade quando a
   pessoa confirma, ou quando ela já anotou (ou importou) o mesmo valor.
   ===================================================================== */

/* ─── Dia útil ─────────────────────────────────────────────────────── */
/** Feriados nacionais do ano, com a Sexta-feira Santa. */
function feriados(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7, f = Math.floor((a + 11 * d + 22 * e) / 451), g = d + e - 7 * f + 114;
  const pascoa = `${ano}-${pad2(Math.floor(g / 31))}-${pad2((g % 31) + 1)}`;
  return new Set(['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'].map((x) => `${ano}-${x}`).concat(somaDias(pascoa, -2)));
}
/** O n-ésimo dia útil do mês, como no prazo do salário: sábado conta, domingo e feriado não. */
function diaUtil(k, n) {
  const fer = feriados(+k.slice(0, 4));
  let ult = `${k}-01`;
  for (let d = 1, u = 0; d <= daysInKey(k) && u < n; d++) { const x = diaNoMes(k, d); if (isoToDate(x).getDay() && !fer.has(x)) { u++; ult = x; } }
  return ult;
}

/* ─── Todo mês ─────────────────────────────────────────────────────── */
const recById = (id) => data.recorrentes.find((r) => r.id === id);
const recNoMes = (r, k) => k >= r.ini && (!r.fim || k <= r.fim);
const diaDaRec = (r, k) => (r.util ? diaUtil(k, r.dia) : diaNoMes(k, r.dia));
const recFalada = (r) => (r.util ? `até o ${r.dia}º dia útil` : r.ate ? `dia ${r.dia} a ${r.ate}` : `dia ${r.dia}`);
const extRec = (r, k) => `rc:${r.id}:${k}`;
const PALAVRA_VAZIA = /^(cartao|conta|pagamento|pagto|mensalidade|para|com|pix|debito|credito|compra|plano|loja|brasil|ltda|servicos?)$/;
const palavras = (t) => norm(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !PALAVRA_VAZIA.test(w));
/** Como a cobrança vem escrita, sem números nem enfeites: é o que fica guardado em r.nomes quando a pessoa diz "é esta". */
const nomeCobranca = (d) => merchantKey(d) || norm(d);
const mesmoNome = (r, x) => { const p = palavras(x.desc); return norm(x.desc) === norm(r.desc) || palavras(r.desc).some((w) => p.includes(w)); };
/** O lançamento é este, mesmo sem a pessoa ter confirmado? Nome parecido e valor perto. */
function pareceRec(r, x) {
  if (r.nomes && r.nomes.includes(nomeCobranca(x.desc))) return x.val >= r.val * 0.4 && x.val <= r.val * 2.5;      // a pessoa já disse que é: o valor pode variar mais
  if (Math.abs(x.val - r.val) > Math.max(r.val * 0.25, 1)) return false;
  if (r.kind === 'in' && !x.date) return true;                       // "o que entra no mês", sem dia: é a renda que a pessoa já contou
  return mesmoNome(r, x);
}
const diasEntre = (a, b) => Math.round(Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 864e5);
/** No cartão, a cobrança do dia 31 pode cair no dia 1º: ela é do mês cujo dia está mais perto, se for coisa de uma semana. */
function mesDaCobranca(r, x, m, feitos) {
  if (!isISO(x.date) || x.conta !== r.conta) return m;
  let mes = m, d = recNoMes(r, m) ? diasEntre(diaDaRec(r, m), x.date) : Infinity;
  [shiftKey(m, -1), shiftKey(m, 1)].forEach((n) => { if (!recNoMes(r, n) || r.pulos.includes(n) || feitos.has(extRec(r, n))) return; const y = diasEntre(diaDaRec(r, n), x.date); if (y <= 7 && y < d) { mes = n; d = y; } });
  return mes;
}
/** O que era para vir no mês: { r, k, date, ate, real, auto, pulo }. real = o lançamento que cumpriu. */
function ocorrencias(k) {
  const rs = data.recorrentes.filter((r) => recNoMes(r, k));
  if (!rs.length) return [];
  const perto = [shiftKey(k, -1), k, shiftKey(k, 1)], feitos = new Map(), usados = new Set();
  perto.forEach((m) => { cats(m).forEach((c) => c.transactions.forEach((t) => { if (t.rec) feitos.set(/^rc:/.test(t.ext || '') ? t.ext : extRec({ id: t.rec }, t.rk || m), { ...t, k: m, catId: c.id, cat: c.cat, tipo: c.tipo }); })); incomes(m).forEach((e) => { if (e.rec) feitos.set(e.ext || extRec({ id: e.rec }, m), { ...e, k: m }); }); });
  const l = rs.map((r) => ({ r, k, date: diaDaRec(r, k), ate: r.ate ? diaNoMes(k, r.ate) : diaDaRec(r, k), real: feitos.get(extRec(r, k)) || null, auto: false, pulo: r.pulos.includes(k) }));
  const livres = { out: null, in: null };
  let vizinhos = null;
  l.forEach((o) => {
    if (o.real || o.pulo) return;
    const r = o.r, lado = r.kind, cartao = lado === 'out' && ehCartao(r.conta), cand = livres[lado] || (livres[lado] = (lado === 'in' ? incomes(k) : allTx(k)).filter((x) => !x.rec && !x.compra).map((x) => ({ ...x, k })));
    const nao = (y) => data.ignorados.includes(`rec:${r.id}:${y.id}`);
    let x = cand.find((y) => !usados.has(y) && pareceRec(r, y) && !nao(y) && (!cartao || mesDaCobranca(r, y, k, feitos) === k));
    if (!x && cartao) {
      vizinhos = vizinhos || [perto[0], perto[2]].flatMap((m) => allTx(m).filter((y) => !y.rec && !y.compra).map((y) => ({ ...y, k: m })));
      x = vizinhos.find((y) => y.conta === r.conta && !usados.has(y) && pareceRec(r, y) && !nao(y) && mesDaCobranca(r, y, y.k, feitos) === k);
    }
    if (x) { usados.add(x); o.real = x; o.auto = true; }
  });
  return l;
}
const falta = (o) => !o.real && !o.pulo;
/** Lançamentos do mês que são de alguma conta de todo mês. */
const idsDeRec = (k) => new Set((data.recorrentes.some((r) => ehCartao(r.conta)) ? [shiftKey(k, -1), k, shiftKey(k, 1)] : [k]).flatMap(ocorrencias).filter((o) => o.real && o.r.kind === 'out' && o.real.k === k).map((o) => o.real.id));
/** Uma compra no cartão que pode ser esta conta de todo mês, mas com outro nome ou outro valor: o app pergunta. */
function cobrancaParecida(o, ids = new Map()) {
  const r = o.r, deRec = (k) => { if (!ids.has(k)) ids.set(k, idsDeRec(k)); return ids.get(k); };      // cara: uma vez por mês
  return [shiftKey(o.k, -1), o.k, shiftKey(o.k, 1)].flatMap((k) => allTx(k).filter((t) => t.conta === r.conta && isISO(t.date) && !t.rec && !t.compra && !t.parc && t.val >= r.val * 0.3 && t.val <= r.val * 3).map((t) => ({ t: { ...t, k }, d: diasEntre(t.date, o.date) })))
    .filter((x) => x.d <= 15).map((x) => ({ ...x, nome: mesmoNome(r, x.t) || (r.nomes || []).includes(nomeCobranca(x.t.desc)) }))
    .filter(({ t, d, nome }) => nome || (d <= 5 && Math.abs(t.val - r.val) <= Math.max(r.val * 0.03, 0.5)))
    .sort((a, b) => b.nome - a.nome || a.d - b.d).map(({ t }) => t).find((t) => !data.ignorados.includes(`rec:${r.id}:${t.id}`) && !deRec(t.k).has(t.id)) || null;
}
/** "É esta": a cobrança cumpre a conta naquele mês, e o jeito como ela vem escrita fica guardado para os próximos. */
function ligarCobranca(id, k, tx) {
  const r = recById(id), m = [k, shiftKey(k, 1), shiftKey(k, -1)].find((x) => cats(x).some((c) => c.transactions.some((t) => t.id === tx)));
  if (!r || !m) return false;
  const t = cats(m).flatMap((c) => c.transactions).find((x) => x.id === tx);
  if (!pareceRec(r, t)) r.nomes = [...new Set((r.nomes || []).concat(nomeCobranca(t.desc)))].slice(-10);
  t.rec = r.id;
  if (m !== k) t.rk = k;
  r.pulos = r.pulos.filter((x) => x !== k);
  _memory = null;
}
/**
 * O valor de uma conta fixa já inclui as contas de todo mês da mesma categoria: "Assinaturas 195" com Adobe 55
 * cadastrado vira "Assinaturas 140" mais o Adobe. null = elas tomaram o lugar inteiro.
 */
function fixaSemRecs(c, k, pago = txTotal(c)) {
  const rs = data.recorrentes.filter((r) => r.kind === 'out' && k >= r.ini && norm(r.cat) === norm(c.cat));
  if (!rs.length) return { plan: c.plan, pago };
  const oc = ocorrencias(k), feito = (r) => { const o = oc.find((x) => x.r === r); return o && o.real; };
  const resto = c.plan == null ? 0 : round2(c.plan - sum(rs, (r) => (feito(r) || r).val));
  if (resto <= Math.max((c.plan || 0) * 0.05, 1) || rs.some((r) => norm(r.desc) === norm(c.cat))) return null;
  const delas = round2(sum(rs.map(feito).filter((x) => x && x.catId === c.id), (x) => x.val));
  return { plan: resto, pago: Math.max(round2(pago - delas), 0) };
}
/** Gasto do dia a dia de uma categoria: sem contas de todo mês e sem parcelas anotadas. */
function gastoSolto(c, k) {
  if (!data.recorrentes.length && !data.compras.length) return txTotal(c);
  const deRec = idsDeRec(k);
  return round2(sum(c.transactions.filter((t) => !t.compra && !deRec.has(t.id)), (t) => t.val));
}
/** Ainda vai entrar no mês (só deste mês em diante). */
const entraPrevisto = (k) => (k < currentKey() ? 0 : round2(sum(ocorrencias(k).filter((o) => falta(o) && o.r.kind === 'in'), (o) => o.r.val)));
const rendaDe = (k) => round2(incomeTotal(k) + entraPrevisto(k));
/** Ainda vai sair no mês com as contas de todo mês. */
const saiDeRec = (k) => (k < currentKey() ? 0 : round2(sum(ocorrencias(k).filter((o) => falta(o) && o.r.kind === 'out' && !isNeutral(o.r.tipo)), (o) => o.r.val)));

/** Confirmar: o previsto vira lançamento no dia escolhido. */
function confirmarRec(r, k, o = {}) {
  const h = todayISO(), prev = diaDaRec(r, k), cur = currentKey();
  // No cartão vale o dia da cobrança, porque é ele que escolhe a fatura
  const date = isISO(o.date) ? o.date : k !== cur ? prev : ehCartao(r.conta) && prev < h ? prev : h, val = o.val > 0 ? o.val : r.val, m = date.slice(0, 7);
  const base = { id: newId(), desc: r.desc, val, date, rec: r.id, ext: extRec(r, k), ...(contaById(r.conta) ? { conta: r.conta } : {}) };
  if (data.prefs.autoPlan) ensureMonthPlanned(m);
  if (r.kind === 'in') (data.rendas[m] || (data.rendas[m] = [])).push({ ...base, ...(r.cat ? { cat: r.cat } : {}) });
  else {
    const havia = findCatByName(m, r.cat), c = havia || makeCat(m, r.cat, r.tipo);
    if (!havia && c.plan == null && !c.transactions.length) c.fixa = true;       // categoria que só existe por causa dela: não é gasto do dia a dia
    c.transactions.push({ ...base, mao: true });
  }
  r.pulos = r.pulos.filter((x) => x !== k);
  _memory = null;
}
function desfazerRec(r, k) {
  const ext = extRec(r, k);
  [shiftKey(k, -1), k, shiftKey(k, 1)].forEach((m) => {
    // Cobrança que a pessoa ligou à conta: solta, sem apagar
    cats(m).forEach((c) => c.transactions.forEach((t) => { if (t.rec === r.id && !/^rc:/.test(t.ext || '') && (t.rk || m) === k) { delete t.rec; delete t.rk; if (r.nomes) r.nomes = r.nomes.filter((n) => n !== nomeCobranca(t.desc)); if (!data.ignorados.includes(`rec:${r.id}:${t.id}`)) data.ignorados.push(`rec:${r.id}:${t.id}`); } }));
    cats(m).slice().forEach((c) => { const n = c.transactions.length; c.transactions = c.transactions.filter((t) => t.ext !== ext); if (c.transactions.length < n) { if (!c.transactions.length && c.plan == null) c.fixa = false; limparCatVazia(m, c); } });
    if (data.rendas[m]) { data.rendas[m] = data.rendas[m].filter((e) => e.ext !== ext); if (!data.rendas[m].length) delete data.rendas[m]; }
  });
}
const acharOc = (id, k) => ocorrencias(k).find((o) => o.r.id === id);
/** A fatura desta cobrança já tem um valor "não lançado"? Então ela pode estar dentro dele. */
function acertoPorCima(o) {
  const c = ehCartao(o.r.conta), K = c && faturaDe(c, o.date);
  return c && o.r.kind === 'out' && ((c.ajustes || {})[K] || 0) > 0 ? { c, K, val: c.ajustes[K] } : null;
}
/** O quadradinho: confirma em um toque, e o "Desfazer" fica à mão. */
function alternarRec(id, k) {
  const o = acharOc(id, k);
  if (!o) return;
  if (o.auto || o.pulo || (!o.real && acertoPorCima(o))) { openRecMes(id, k); return; }
  const snap = snapshot(), fez = !!o.real;
  if (fez) desfazerRec(o.r, k); else confirmarRec(o.r, k);
  save(); renderAll(); refreshOpenModals();
  undoToast(fez ? `${o.r.desc} voltou para previsto` : `${o.r.desc}: ${fmt(o.r.val)} ${o.r.kind === 'in' ? 'entraram' : 'pagos'}`, snap);
}
function recLinhaHTML(o, lado = '') {
  const { r, k } = o, ok = !!o.real, sub = [lado ? '' : recFalada(r), contaNome(r.conta)].filter(Boolean).join(', ');
  return `<div class="tarefa ${ok || o.pulo ? 'feita' : ''}"><button class="quadro" data-act="rec-ok" data-id="${esc(r.id)}" data-k="${k}" aria-pressed="${ok}" aria-label="${ok ? 'Desmarcar' : r.kind === 'in' ? 'Marcar que entrou' : 'Marcar como paga'}: ${esc(r.desc)}"><i>${icon('check')}</i></button>
    <button class="txt" data-act="rec-ver" data-id="${esc(r.id)}" data-k="${k}">${esc(r.desc)}${sub ? `<small>${esc(sub)}</small>` : ''}</button>
    <span class="lado ${lado ? 'atraso' : 'valor'} ${r.kind === 'in' && !lado ? 'pos' : ''}">${o.pulo ? 'não veio' : `${lado ? lado + ', ' : ''}${r.kind === 'in' ? '+' : ''}${money(ok ? o.real.val : r.val)}`}</span></div>`;
}

/* ─── A mesma conta em Limites e em Todo mês ───────────────────────── */
/** Conta fixa de Limites que parece ser uma conta de todo mês de outra categoria: assim ela soma duas vezes. */
function contasEmDobro(k) {
  const ocs = ocorrencias(k).filter((o) => o.r.kind === 'out' && !isNeutral(o.r.tipo));
  return contasFixas(k).flatMap((f) => ocs.filter(({ r }) => {
    if (norm(r.cat) === norm(f.cat) || data.ignorados.includes(`dobro:${r.id}:${norm(f.cat)}`)) return false;
    const p = palavras(f.cat), perto = f.plan == null || Math.abs(f.plan - r.val) <= Math.max(r.val * 0.25, 1);
    return norm(r.desc) === norm(f.cat) || (perto && palavras(r.desc).some((w) => p.includes(w)));
  }).slice(0, 1).map((o) => ({ f, r: o.r })));
}
function dobroHTML(k) {
  return contasEmDobro(k).map(({ f, r }) => `<section class="dobro"><p><b>${esc(f.cat)}</b> está somando duas vezes: ${f.plan == null ? 'em Limites' : `${money(f.plan)} em Limites`} e ${money(r.val)} em Todo mês. É a mesma conta?</p><div class="hist-pe"><button class="btn btn-secondary btn-sm" data-act="dobro-juntar" data-id="${esc(r.id)}" data-cat="${esc(f.cat)}" data-k="${k}">É, juntar</button><button class="btn btn-secondary btn-sm" data-act="dobro-nao" data-id="${esc(r.id)}" data-cat="${esc(f.cat)}">São duas</button></div></section>`).join('');
}
/** Junta: a conta de todo mês passa para a categoria do limite, e aí o app sabe que é uma só. Vale o valor de Todo mês. */
function juntarDobro(id, cat, k) {
  const r = recById(id), snap = snapshot();
  if (!r) return;
  r.cat = cat;
  const so = !data.recorrentes.some((x) => x !== r && x.kind === 'out' && norm(x.cat) === norm(cat)), desde = k < currentKey() ? k : currentKey();
  Object.keys(data.db).filter((m) => m >= desde).forEach((m) => { const c = findCatByName(m, cat); if (!c) return; if (c.tipo) r.tipo = c.tipo; if (so && c.fixa && fixaSemRecs(c, m)) c.plan = r.val; });
  save(); renderAll(); undoToast(`${cat} agora conta uma vez só`, snap);
}
/**
 * Metas antigas marcadas como parceladas: quanto cai em um mês que ainda vem. Vale o que a pessoa escreveu no mês
 * ou o que falta dividido pelos meses que restam. Se a mesma coisa já está nos cartões ou em Todo mês, conta lá.
 */
function parcelasDeMeta(K) {
  const cur = currentKey();
  if (K <= cur) return [];
  return data.objetivos.filter((o) => o.status === 'Parcelado' && o.meses.includes(K)).map((o) => {
    const n = norm(o.nome), la = data.compras.some((x) => norm(x.desc) === n) || data.recorrentes.some((r) => norm(r.desc) === n && recNoMes(r, K)) || importadasNoMes(K).some((p) => norm(p.desc) === n);
    const pago = o.pagamentos[K] || 0, futuros = o.meses.filter((m) => m >= cur && !o.pagamentos[m]).length;
    return { o, val: la ? 0 : pago || (futuros ? round2(goalRemaining(o) / futuros) : 0) };
  }).filter((x) => x.val > 0);
}

/* ─── A tela Todo mês ──────────────────────────────────────────────── */
function viewTodoMes() {
  const k = ui.month, oc = ocorrencias(k), fixas = contasFixas(k), mes = mesMin(k);
  if (!oc.length && !fixas.length && !data.recorrentes.length && !data.compras.some((x) => !ehCartao(x.conta))) {
    return `<section class="empty"><h3>O que se repete todo mês?</h3><p>Salário, internet, assinaturas. Anote uma vez e aparece em todos os meses.</p><div class="actions"><button class="btn btn-primary" data-act="rec-nova" data-kind="in">O que entra</button><button class="btn btn-secondary" data-act="rec-nova" data-kind="out">O que sai</button></div></section>`;
  }
  const porDia = (a, b) => a.d.localeCompare(b.d), v = (o) => (o.pulo ? 0 : o.real ? o.real.val : o.r.val);
  const entra = oc.filter((o) => o.r.kind === 'in'), sai = oc.filter((o) => o.r.kind === 'out');
  const tE = sum(entra, v), tS = round2(sum(sai, v) + sum(fixas, (f) => (f.ok ? f.pago || f.plan || 0 : Math.max(f.plan || 0, f.pago))));
  const resta = round2(sum(sai.filter(falta), v) + sum(fixas.filter((f) => !f.ok), (f) => f.falta));
  const lSai = sai.map((o) => ({ d: o.date, h: recLinhaHTML(o) })).concat(fixas.map((f) => ({ d: f.vence || '9', h: contaFixaHTML(f, '', true) }))).sort(porDia);
  const outras = data.recorrentes.filter((r) => !recNoMes(r, k)), carne = comprasDoCartao(null);
  const sec = (t, lado, l, kind) => `<section><div class="section-head"><h2 class="section-title">${t}</h2><span class="lado">${lado}</span></div>${l}<button class="link-btn" data-act="rec-nova" data-kind="${kind}">${icon('plus', 'i-sm')}${kind === 'in' ? 'Outra entrada' : 'Outra conta'}</button>${kind === 'out' ? `<button class="link-btn" data-act="compra-carne">${icon('plus', 'i-sm')}Boleto ou carnê</button>` : ''}</section>`;
  return `<div class="duo"><div><span>Entra em ${mes}</span><b>${money(tE)}</b></div><div><span>Sai em ${mes}</span><b>${money(tS)}</b></div></div>${k >= currentKey() ? dobroHTML(k) : ''}
    ${sec('Sai', lSai.length ? (resta ? `faltam ${money(resta)}` : 'tudo pago') : '', lSai.map((x) => x.h).join(''), 'out')}
    ${carne ? `<section><div class="section-head"><h2 class="section-title">Boleto e carnê</h2></div>${carne}</section>` : ''}
    ${sec('Entra', '', entra.map((o) => ({ d: o.date, h: recLinhaHTML(o) })).sort(porDia).map((x) => x.h).join(''), 'in')}
    ${outras.length ? `<details class="mais section" data-lembrar="recs" ${ui.recsAberta ? 'open' : ''}><summary>Fora deste mês${icon('chev-d')}</summary>${outras.map((r) => `<button class="linha" data-act="rec-edit" data-id="${esc(r.id)}"><span class="nome">${esc(r.desc)}<small>${r.ini > k ? `começa em ${mesFalado(r.ini)}` : `acabou em ${mesFalado(r.fim)}`}</small></span><span class="val">${money(r.val)}</span></button>`).join('')}</details>` : ''}`;
}
/** Uma conta em um mês: confirmar com outro valor, pular ou mudar para todos. */
function openRecMes(id, k) {
  const o = acharOc(id, k);
  if (!o) { openRecForm(id); return; }
  const r = o.r, entra = r.kind === 'in', quando = `${r.util || !r.ate ? `dia ${+o.date.slice(8)}` : recFalada(r)} de ${mesMin(k)}`;
  const cartao = !entra && ehCartao(r.conta), cima = cartao && !o.real && acertoPorCima(o);
  const editar = `<button type="button" class="btn btn-secondary" data-act="rec-edit" data-id="${esc(id)}">Mudar todo mês</button>`;
  const pe = (b) => `${editar}${b}`;
  const at = `data-id="${esc(id)}" data-k="${k}"`;
  if (o.real || o.pulo) {
    openModal({ id: 'recmes', title: esc(r.desc), sub: quando, width: 420, body: `<div class="abre"><div class="lbl">${o.pulo ? 'Não veio neste mês' : `${entra ? 'Entrou' : 'Pago'}${o.real.date ? ` ${fmtDay(o.real.date).toLowerCase()}` : ''}`}</div><div class="num">${money(o.pulo ? r.val : o.real.val)}</div></div>${o.auto ? '<p class="hint">Achei este valor nos seus lançamentos.</p>' : ''}`,
      foot: pe(o.auto ? '' : `<button type="button" class="btn btn-primary" data-act="rec-volta" ${at}>Voltar para previsto</button>`) });
    return;
  }
  openModal({ id: 'recmes', title: esc(r.desc), sub: quando, width: 420, body: `<form data-form="rec-mes" id="recMesForm" ${at} autocomplete="off" novalidate>
      <div class="field"><label for="rmVal">${entra ? 'Quanto entrou' : 'Quanto foi'}</label><input class="input input-money" id="rmVal" name="val" inputmode="decimal" value="${moneyInput(r.val)}"></div>
      <div class="field"><label for="rmDate">Dia</label><input class="input" type="date" id="rmDate" name="date" value="${k === currentKey() && !ehCartao(r.conta) ? todayISO() : o.date}"></div>
      ${cima ? chaveHTML(`Já está na fatura de ${mesFalado(cima.K)}`, 'O total dela não muda', `name="dentro" ${cima.val >= r.val * 0.75 ? 'checked' : ''}`) : ''}
      <button type="button" class="link-btn" data-act="rec-pular" ${at}>${entra ? 'Não entrou' : 'Não veio'} em ${mesMin(k)}</button></form>`,
    foot: pe(`<button type="submit" class="btn btn-primary" form="recMesForm">${entra ? 'Entrou' : cartao ? 'Caiu' : 'Paguei'}</button>`) });
}
function saveRecMes(f) {
  const r = recById(f.dataset.id), val = parseMoney(f.val.value);
  if (!r) return;
  if (!(val > 0)) return markInvalid(f.val, 'Informe um valor maior que zero');
  const snap = snapshot(), c = f.dentro && f.dentro.checked && ehCartao(r.conta), K = c && faturaDe(c, isISO(f.date.value) ? f.date.value : diaDaRec(r, f.dataset.k)), era = c && faturasDo(c).get(K);
  confirmarRec(r, f.dataset.k, { val, date: f.date.value });
  if (era) acertarFatura(c, K, era.total);
  save(); closeModal('recmes'); renderAll(); refreshOpenModals();
  undoToast(`${r.desc}: ${fmt(val)} ${r.kind === 'in' ? 'entraram' : 'pagos'}`, snap);
}

/* ─── Cadastro do que se repete ────────────────────────────────────── */
function openRecForm(id, pre = {}) {
  const r = recById(id), v = r || { kind: 'out', desc: '', val: 0, cat: '', conta: '', dia: '', ini: '', fim: '', ...pre }, entra = v.kind === 'in';
  const seg = (nome, val, l, on) => `<button type="button" data-act="rec-seg" data-campo="${nome}" data-value="${val}" aria-pressed="${on}">${l}</button>`;
  openModal({ id: 'rec', title: r ? esc(r.desc) : 'Todo mês', width: 460, body: `<form data-form="rec" id="recForm" data-id="${r ? esc(r.id) : ''}" autocomplete="off" novalidate>
      <input type="hidden" name="kind" value="${v.kind}"><input type="hidden" name="util" value="${v.util ? '1' : ''}">
      <div class="seg block" style="margin-bottom:16px" role="group" aria-label="Entra ou sai">${seg('kind', 'out', 'Sai', !entra)}${seg('kind', 'in', 'Entra', entra)}</div>
      <div class="field"><label for="rcVal">Quanto</label><input class="input input-money" id="rcVal" name="val" inputmode="decimal" placeholder="R$ 0,00" value="${v.val ? moneyInput(v.val) : ''}" ${r ? '' : 'autofocus'}></div>
      <div class="field"><label for="rcDesc">O que é</label><input class="input" id="rcDesc" name="desc" maxlength="80" value="${esc(v.desc)}" placeholder="${entra ? 'Ex.: salário' : 'Ex.: internet'}" data-input="rec-desc"></div>
      <div class="field"><span class="label">Quando</span><div class="seg block" role="group" aria-label="Quando">${seg('util', '', 'Dia do mês', !v.util)}${seg('util', '1', 'Dia útil', !!v.util)}</div></div>
      <div class="row-2 keep"><div class="field"><label for="rcDia" id="rcDiaLbl">${v.util ? 'Qual dia útil' : 'Dia'}</label><input class="input" id="rcDia" name="dia" type="number" inputmode="numeric" min="1" max="31" placeholder="${v.util ? 'Ex.: 5' : 'Ex.: 10'}" value="${v.dia || ''}"></div>
        <div class="field" data-ate ${v.util ? 'hidden' : ''}><label for="rcAte">até o dia <span class="opt">(opcional)</span></label><input class="input" id="rcAte" name="ate" type="number" inputmode="numeric" min="1" max="31" placeholder="Ex.: 20" value="${v.ate || ''}"></div></div>
      <div class="row-2 keep"><div class="field"><label for="rcCat">Categoria</label><input class="input" id="rcCat" name="cat" list="rcCatList" maxlength="60" value="${esc(v.cat)}" placeholder="${entra ? 'Ex.: Salário' : 'Ex.: Assinaturas'}"><datalist id="rcCatList"></datalist></div>
        <div class="field"><label for="rcConta" id="rcContaLbl">${entra ? 'Cai em' : 'Paga com'}</label><select class="input" id="rcConta" name="conta">${contaOptions(v.conta, { none: 'Não informar' })}</select></div></div>
      <details class="mais" ${r && (r.fim || r.ini > currentKey()) ? 'open' : ''}><summary>Começo e fim${icon('chev-d')}</summary><div class="row-2 keep"><div class="field"><label for="rcIni">Começa em</label><input class="input" id="rcIni" name="ini" type="month" value="${v.ini}"></div>
        <div class="field"><label for="rcFim">Termina em <span class="opt">(opcional)</span></label><input class="input" id="rcFim" name="fim" type="month" value="${v.fim}"></div></div></details></form>`,
    foot: `${r ? `<button type="button" class="btn btn-danger shrink" data-act="rec-del" data-id="${esc(r.id)}" aria-label="Excluir" title="Excluir">${icon('trash', 'i-sm')}</button>` : ''}<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="recForm">Salvar</button>` });
  pintarRec();
}
/** Sugestões de categoria do lado certo: do que entra ou do que sai. */
function pintarRec() {
  const f = $('#recForm');
  if (f) $('#rcCatList').innerHTML = (f.kind.value === 'in' ? knownIncomeCats() : knownCategories().map((c) => c.name)).map((n) => `<option value="${esc(n)}"></option>`).join('');
}
/** Campos de uma conta de todo mês, com a categoria adivinhada pelo nome quando a pessoa não disse. */
function montarRec({ kind, desc, val, cat = '', conta = '', dia, util, ate }) {
  let tipo = '';
  if (kind === 'out') {
    const g = cat ? null : guessCategory(desc);
    cat = nomeAtual(cat || (g ? g.cat : desc));
    const c = knownCategories().find((x) => norm(x.name) === norm(cat));
    if (c) { cat = c.name; tipo = c.tipo; } else tipo = (g && g.tipo) || inferTipo(cat) || inferTipo(desc);
  }
  return { kind, desc, val, cat, tipo, conta: contaById(conta) ? conta : '', dia, util: util || undefined, ate: !util && ate ? ate : undefined };
}
/** Se o dia deste mês já passou, começa no próximo: ninguém quer cadastrar algo já atrasado. */
const iniDaRec = (r) => { const cur = currentKey(); return (r.util ? diaUtil(cur, r.dia) : diaNoMes(cur, r.ate || r.dia)) >= todayISO() ? cur : shiftKey(cur, 1); };
function saveRecForm(f) {
  const val = parseMoney(f.val.value), desc = str(f.desc.value), kind = f.kind.value === 'in' ? 'in' : 'out', util = !!f.util.value, dia = Math.round(+f.dia.value || 0), ate = Math.round(+f.ate.value || 0);
  if (!(val > 0)) return markInvalid(f.val, 'Informe um valor maior que zero');
  if (!desc) return markInvalid(f.desc, 'Diga o que é');
  if (!(dia >= 1 && dia <= (util ? 22 : 31))) return markInvalid(f.dia, util ? 'De 1 a 22' : 'O dia vai de 1 a 31');
  if (!util && f.ate.value && !(ate > dia && ate <= 31)) return markInvalid(f.ate, 'Tem que ser depois do primeiro dia');
  const cur = currentKey(), r = recById(f.dataset.id), novo = montarRec({ kind, desc, val, cat: str(f.cat.value), conta: f.conta.value, dia, util, ate });
  const ini = isKey(f.ini.value) ? f.ini.value : r ? r.ini : iniDaRec(novo), fim = isKey(f.fim.value) ? f.fim.value : '';
  if (fim && fim < ini) return markInvalid(f.fim, 'O fim vem antes do começo');
  const snap = snapshot();
  if (r) Object.assign(r, novo, { ini, fim }); else data.recorrentes.push({ id: novoId('rc'), ...novo, ini, fim, pulos: [] });
  save(); closeModal('rec'); closeModal('recmes'); renderAll(); refreshOpenModals();
  undoToast(r ? `${desc} salvo` : `${desc}: ${fmt(val)} todo mês${ini > cur ? `, a partir de ${mesFalado(ini)}` : ''}`, snap);
}
async function deleteRec(id) {
  const r = recById(id);
  if (!r) return;
  const ok = await confirmDialog({ title: `Excluir ${r.desc}?`, text: 'Não aparece mais nos próximos meses. O que já foi confirmado continua anotado.', confirm: 'Excluir', danger: true });
  if (!ok) return;
  const snap = snapshot();
  data.recorrentes = data.recorrentes.filter((x) => x !== r);
  // A categoria criada só para ela deixa de ser conta fixa
  if (!data.recorrentes.some((x) => norm(x.cat) === norm(r.cat))) Object.keys(data.db).filter((k) => k >= currentKey()).forEach((k) => { const c = findCatByName(k, r.cat); if (c && c.fixa && c.plan == null) { c.fixa = false; limparCatVazia(k, c); } });
  save(); closeModal('rec'); closeModal('recmes'); renderAll(); refreshOpenModals();
  undoToast(`${r.desc} saiu`, snap);
}

/* ─── Previsto de um mês, para o extrato ───────────────────────────── */
function previstoDoMes(k) {
  const cur = currentKey(), l = ocorrencias(k).filter(falta).map((o) => ({ kind: o.r.kind, val: isNeutral(o.r.tipo) ? 0 : o.r.val, d: o.date, h: recLinhaHTML(o, o.ate < todayISO() ? `dia ${+o.ate.slice(8)}` : '') }));
  if (k < cur) return l.sort((a, b) => a.d.localeCompare(b.d));
  contasFixas(k).filter((f) => !f.ok && f.plan != null).forEach((f) => l.push({ kind: 'out', val: f.falta, d: f.vence || '9', h: contaFixaHTML(f, f.vence && f.vence < todayISO() ? `dia ${+f.vence.slice(8)}` : '', true) }));
  parcelasFuturas().filter((p) => p.k === k).forEach((p) => l.push({ kind: 'out', val: p.val, d: p.date, h: parcelaPrevistaHTML(p.x.desc, `${p.i}/${p.x.n}`, p.val, contaNome(p.x.conta), `data-act="compra-ver" data-id="${esc(p.x.id)}" role="button" tabindex="0"`) }));
  importadasNoMes(k).forEach((p) => l.push({ kind: 'out', val: p.val, d: '8', h: parcelaPrevistaHTML(nomeTx({ desc: p.desc, cat: '' }), `${p.n + monthsBetween(p.k, k)}/${p.tot}`, p.val, contaNome(p.conta), '') }));
  return l.sort((a, b) => a.d.localeCompare(b.d));
}
const importadasNoMes = (k) => parcelGroups().filter((p) => p.k < k && p.n + monthsBetween(p.k, k) <= p.tot);
const parcelaPrevistaHTML = (desc, parc, val, conta, at) => `<div class="linha previsto" ${at}><span class="nome">${esc(desc)}<small>${esc([`parcela ${parc}`, conta].filter(Boolean).join(', '))}</small></span><span class="val">${money(val)}</span></div>`;

/* ─── Mês que vem ──────────────────────────────────────────────────── */
/**
 * O dinheiro que sai do bolso no mês: as faturas que vencem nele, o que ainda deve cair nelas e o que não passa pelo cartão.
 * Parcela no cartão já está dentro da fatura, por isso não aparece de novo. Conta de todo mês no cartão vem à parte, em nosCartoes.
 */
function contaDoMes(K, porCartao = cartoes().map((c) => ({ c, fats: faturasDo(c) }))) {
  const todas = porCartao.map(({ c, fats }) => fats.get(K) || faturaVazia(c, K)), faturas = todas.filter((f) => f.falta > 0), nosCartoes = todas.filter((f) => f.tRecs > 0);
  const recs = ocorrencias(K).filter((o) => falta(o) && o.r.kind === 'out' && !isNeutral(o.r.tipo) && !ehCartao(o.r.conta));
  const fixas = contasFixas(K).filter((f) => !f.ok && f.falta > 0);
  const parcelas = parcelasFuturas().filter((p) => p.k === K && !ehCartao(p.x.conta)).map((p) => p.val).concat(importadasNoMes(K).filter((p) => !ehCartao(p.conta)).map((p) => p.val)).concat(parcelasDeMeta(K).map((p) => p.val));
  const ja = round2(sum(cats(K).filter((c) => !isNeutral(c.tipo)).flatMap((c) => c.transactions).filter((t) => !ehCartao(t.conta)), (t) => t.val));
  const r = { K, entra: rendaDe(K), faturas, nosCartoes, recs, fixas, tFat: round2(sum(faturas, (f) => f.falta)), tPrev: round2(sum(nosCartoes, (f) => f.tRecs)), tTodo: round2(sum(recs, (o) => o.r.val) + sum(fixas, (f) => f.falta)), tParc: round2(sum(parcelas)), ja };
  r.sai = round2(r.tFat + r.tPrev + r.tTodo + r.tParc + r.ja);
  return r;
}
function viewProximo() {
  const K = shiftKey(currentKey(), 1), por = cartoes().map((c) => ({ c, fats: faturasDo(c) })), m = contaDoMes(K, por), mes = mesMin(K);
  const antes = m.entra ? null : incomes(currentKey()).length ? currentKey() : lastIncomeMonth(currentKey()), entra = m.entra || (antes ? incomeTotal(antes) : 0), livre = round2(entra - m.sai);
  if (!entra && !m.sai) return `<section class="empty"><h3>Quanto vai sobrar em ${mes}?</h3><p>Anote o que entra e o que sai todo mês. O app faz a conta.</p><div class="actions"><button class="btn btn-primary" data-act="rec-nova" data-kind="in">O que entra</button><button class="btn btn-secondary" data-act="rec-nova" data-kind="out">O que sai</button></div></section>`;
  const bloco = entra ? `<section class="sobra"><span class="lbl">${livre < 0 ? 'Vai faltar' : 'Livre'} em ${mes}</span><span class="num" style="--n:${fmt(livre).length}">${money(Math.abs(livre))}</span>${livre < 0 ? '' : paredeHTML(livre / entra)}</section>`
    : `<section class="sobra"><span class="lbl">Comprometido em ${mes}</span><span class="num" style="--n:${fmt(m.sai).length}">${money(m.sai)}</span><div class="botoes"><button class="btn" data-act="rec-nova" data-kind="in">Dizer quanto entra</button></div></section>`;
  const linha = (at, n, small, v, cls = '', logo = '') => `<button class="linha" ${at}>${logo}<span class="nome">${n}${small ? `<small>${small}</small>` : ''}</span><span class="val ${cls}">${v}</span></button>`;
  const quem = (l) => { const n = l.slice(0, 3).join(', '); return esc(n + (l.length > 3 ? ` e mais ${l.length - 3}` : '')); };
  const nomes = m.recs.map((o) => o.r.desc).concat(m.fixas.map((f) => f.cat));
  const depois = [2, 3, 4, 5, 6].map((n) => contaDoMes(shiftKey(currentKey(), n), por)), max = Math.max(m.sai, ...depois.map((d) => d.sai), 1);
  return `${bloco}${dobroHTML(K)}${perguntaHTML(por.flatMap(({ c, fats }) => perguntasDoCartao(c, fats)))}
    <section style="margin-top:14px">${entra ? linha(`data-act="${m.entra ? 'ir-todo-mes' : 'rec-repetir'}" data-k="${m.entra ? K : antes}"`, 'Entra', m.entra ? '' : `igual a ${mesMin(antes)}, toque para confirmar`, money(entra), 'forte') : ''}
      ${m.faturas.map((f) => linha(`data-act="fat-ver" data-id="${esc(f.c.id)}" data-f="${K}"`, `Fatura ${esc(f.c.nome)}`, f.vence ? `vence dia ${+f.vence.slice(8)}` : '', `−${money(f.falta)}`, '', logoDe(f.c, 'linha-logo'))).join('')}
      ${m.nosCartoes.map((f) => linha(`data-act="fat-ver" data-id="${esc(f.c.id)}" data-f="${K}"`, `Previsto cair no ${esc(f.c.nome)}`, esc(somaFalada(f.recs)), `−${money(f.tRecs)}`, '', logoDe(f.c, 'linha-logo'))).join('')}
      ${m.tTodo ? linha(`data-act="ir-todo-mes" data-k="${K}"`, 'Contas de todo mês', quem(nomes), `−${money(m.tTodo)}`) : ''}
      ${m.tParc ? linha('data-act="go-cartoes"', 'Parcelas fora do cartão', '', `−${money(m.tParc)}`) : ''}
      ${m.ja ? linha(`data-act="ir-extrato" data-k="${K}"`, 'Já anotado', '', `−${money(m.ja)}`) : ''}
      <div class="linha total"><span class="nome">Comprometido</span><span class="val forte">${money(m.sai)}</span></div></section>
    <section><div class="section-head"><h2 class="section-title">Já comprometido depois</h2></div>${depois.map((d) => `<button class="lugar" data-act="ver-comprometido" data-k="${d.K}"><span class="nome">${mesFalado(d.K).replace(/^./, (a) => a.toUpperCase())}</span><span class="val"><b>${money(d.sai)}</b></span><span class="bar"><span class="bar-fill" style="width:${((d.sai / max) * 100).toFixed(1)}%"></span></span></button>`).join('')}</section>`;
}
/** De onde vem o comprometido de um mês mais para a frente. */
function openComprometido(K) {
  const m = contaDoMes(K), linha = (n, v) => (v ? `<div class="linha"><span class="nome">${n}</span><span class="val">${money(v)}</span></div>` : '');
  openModal({ id: 'comprometido', title: `Comprometido em ${mesFalado(K)}`, width: 420, body: `<div class="abre"><div class="num">${money(m.sai)}</div></div>
    ${m.faturas.map((f) => `<button class="linha" data-act="fat-ver" data-id="${esc(f.c.id)}" data-f="${K}">${logoDe(f.c, 'linha-logo')}<span class="nome">Fatura ${esc(f.c.nome)}${f.parcelas ? `<small>${money(f.parcelas)} em parcelas</small>` : ''}</span><span class="val">${money(f.falta)}</span></button>`).join('')}${m.nosCartoes.map((f) => `<button class="linha" data-act="fat-ver" data-id="${esc(f.c.id)}" data-f="${K}">${logoDe(f.c, 'linha-logo')}<span class="nome">Previsto cair no ${esc(f.c.nome)}<small>${esc(somaFalada(f.recs))}</small></span><span class="val">${money(f.tRecs)}</span></button>`).join('')}${linha('Contas de todo mês', m.tTodo)}${linha('Parcelas fora do cartão', m.tParc)}${linha('Já anotado', m.ja)}` });
}

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  'go-todomes': () => { closeAllModals(); go('todomes'); },
  'go-proximo': () => { closeAllModals(); go('proximo'); },
  'ir-todo-mes': (el) => { closeAllModals(); ui.mes = el.dataset.k; go('todomes'); setMonth(el.dataset.k); },
  'ir-extrato': (el) => { closeAllModals(); go('tx'); setMonth(el.dataset.k); },
  'ver-comprometido': (el) => openComprometido(el.dataset.k),
  'dobro-juntar': (el) => juntarDobro(el.dataset.id, el.dataset.cat, el.dataset.k),
  'dobro-nao': (el) => { data.ignorados.push(`dobro:${el.dataset.id}:${norm(el.dataset.cat)}`); save(); renderAll(); },
  'rec-nova': (el) => { closePopover(); openRecForm('', { kind: el.dataset.kind || 'out' }); },
  'rec-repetir': (el) => { const e = incomes(el.dataset.k).slice().sort((a, b) => b.val - a.val)[0]; openRecForm('', { kind: 'in', desc: e.desc, val: e.val, cat: e.cat || '', conta: e.conta || '', dia: e.date ? +e.date.slice(8) : '' }); },
  'rec-ok': (el) => alternarRec(el.dataset.id, el.dataset.k),
  'rec-ver': (el) => openRecMes(el.dataset.id, el.dataset.k),
  'rec-edit': (el) => { closeModal('recmes'); openRecForm(el.dataset.id); },
  'rec-del': (el) => deleteRec(el.dataset.id),
  'rec-pular': (el) => { const r = recById(el.dataset.id), k = el.dataset.k, snap = snapshot(); if (!r) return; r.pulos.push(k); save(); closeModal('recmes'); renderAll(); refreshOpenModals(); undoToast(`${r.desc} fora de ${mesMin(k)}`, snap); },
  'rec-volta': (el) => { const r = recById(el.dataset.id), k = el.dataset.k, snap = snapshot(); if (!r) return; r.pulos = r.pulos.filter((x) => x !== k); desfazerRec(r, k); save(); closeModal('recmes'); renderAll(); refreshOpenModals(); undoToast(`${r.desc} voltou para previsto`, snap); },
  'rec-seg': (el) => {
    const f = el.closest('form'), campo = el.dataset.campo;
    f[campo].value = el.dataset.value;
    $$(`[data-campo="${campo}"]`, f).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
    const util = !!f.util.value, entra = f.kind.value === 'in';
    $('[data-ate]', f).hidden = util; $('#rcDiaLbl').textContent = util ? 'Qual dia útil' : 'Dia'; f.dia.placeholder = util ? 'Ex.: 5' : 'Ex.: 10';
    f.desc.placeholder = entra ? 'Ex.: salário' : 'Ex.: internet'; f.cat.placeholder = entra ? 'Ex.: Salário' : 'Ex.: Assinaturas'; $('#rcContaLbl').textContent = entra ? 'Cai em' : 'Paga com';
    pintarRec();
  }
});
Object.assign(FORMS, {
  rec: (f) => saveRecForm(f),
  'rec-mes': (f) => saveRecMes(f)
});
Object.assign(INPUTS, {
  'rec-desc': debounce(() => { const f = $('#recForm'); if (!f) return; const g = f.kind.value === 'out' && !f.dataset.id && (!f.cat.value || f.cat.dataset.auto === f.cat.value) && f.desc.value.trim().length > 2 ? guessCategory(f.desc.value) : null; if (g) { f.cat.value = g.cat; f.cat.dataset.auto = g.cat; } }, 200)
});
