'use strict';
/* =====================================================================
   CARTÕES — faturas por dia de fechamento, compras parceladas e
   pagamento. Tudo funciona só com o que a pessoa anota.
   Fatura é o mês em que ela VENCE ('2027-02' = a que vence em fevereiro).
   Parcela que ainda não chegou é conta feita na hora; quando o dia dela
   chega, vira um lançamento de verdade no mês (lancarParcelas).
   ===================================================================== */

/* ─── Dias e faturas ───────────────────────────────────────────────── */
const diaNoMes = (k, d) => `${k}-${pad2(clamp(d, 1, daysInKey(k)))}`;
const somaMeses = (iso, n) => diaNoMes(shiftKey(iso.slice(0, 7), n), +iso.slice(8));
const cartoes = () => data.contas.filter((c) => c.tipo === 'cartao');
const ehCartao = (id) => { const c = contaById(id); return c && c.tipo === 'cartao' ? c : null; };
const temDatas = (c) => !!(c.fecha && c.vence);
const mesMin = (k) => monthName(k).toLowerCase();
/** "fevereiro", com o ano só quando não é o de agora. */
const mesFalado = (k) => mesMin(k) + (k.slice(0, 4) !== todayISO().slice(0, 4) && Math.abs(monthsBetween(currentKey(), k)) > 6 ? ` de ${k.slice(0, 4)}` : '');
/** Fatura em que cai uma compra. No dia do fechamento ela já vai para a seguinte. Cartão sem os dias: a do mês que vem. */
function faturaDe(c, iso) {
  const m = iso.slice(0, 7);
  if (!temDatas(c)) return shiftKey(m, 1);
  const fecha = iso >= diaNoMes(m, c.fecha) ? shiftKey(m, 1) : m;
  return c.vence > c.fecha ? fecha : shiftKey(fecha, 1);
}
const fechaEm = (c, K) => diaNoMes(c.vence > c.fecha ? K : shiftKey(K, -1), c.fecha);
const venceEm = (c, K) => diaNoMes(K, c.vence);
/** Dia que vale para a fatura. Parcela importada pode trazer o dia da compra lá atrás: vale o mês em que ela está. */
const diaDoTx = (t, k) => (!isISO(t.date) ? `${k}-01` : t.parc && t.date.slice(0, 7) !== k ? diaNoMes(k, +t.date.slice(8)) : t.date);
const faturaTx = (c, t, k) => t.fat || faturaDe(c, diaDoTx(t, k));
/** Pagamento sem fatura escolhida: vale para a última que fechou. */
const faturaPaga = (c, t) => t.fat || shiftKey(faturaDe(c, t.date || todayISO()), -1);

/* ─── Compras parceladas ───────────────────────────────────────────── */
const compraById = (id) => data.compras.find((x) => x.id === id);
const novoId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
/** Parcelas que já viraram lançamento: { chave: { t, k, cat } }. */
function parcelasLancadas() {
  const m = new Map();
  if (data.compras.length) Object.keys(data.db).forEach((k) => cats(k).forEach((cat) => cat.transactions.forEach((t) => { if (t.compra) m.set(t.ext || `pc:${t.compra}:${parseInt(t.parc)}`, { t, k, cat }); })));
  return m;
}
/** As parcelas de uma compra. Os centavos que sobram da divisão ficam na primeira. */
function parcelasDe(x, lancadas = parcelasLancadas()) {
  const c = ehCartao(x.conta), cent = Math.round(x.total * 100), base = Math.floor(cent / x.n), f0 = c ? x.fat || faturaDe(c, x.primeira) : '';
  return Array.from({ length: x.n }, (_, i) => {
    const date = somaMeses(x.primeira, i), ext = `pc:${x.id}:${i + 1}`, real = lancadas.get(ext) || null;
    return { x, i: i + 1, ext, val: real ? real.t.val : (base + (i ? 0 : cent - base * x.n)) / 100, date, k: date.slice(0, 7), fat: c ? shiftKey(f0, i) : '', fora: x.fora.includes(i + 1), real };
  });
}
/** Todas as parcelas que ainda vão vir, das compras anotadas aqui. */
function parcelasFuturas() {
  const l = parcelasLancadas();
  return data.compras.flatMap((x) => parcelasDe(x, l).filter((p) => !p.real && !p.fora));
}
/** Campos do lançamento de uma parcela. */
const txDaParcela = (p) => ({ desc: p.x.desc, val: p.val, date: p.date, mao: true, parc: `${p.i}/${p.x.n}`, compra: p.x.id, ext: p.ext, ...(contaById(p.x.conta) ? { conta: p.x.conta } : {}), ...(p.fat ? { fat: p.fat } : {}) });
/** Chegou o dia: a parcela vira lançamento no mês dela. Devolve true se lançou alguma. */
function lancarParcelas() {
  const h = todayISO(), vir = parcelasFuturas().filter((p) => p.date <= h);
  if (!vir.length) return false;
  if (data.prefs.autoPlan) ensureMonthPlanned(currentKey());        // antes, para o mês novo ainda copiar os limites
  vir.forEach((p) => makeCat(p.k, p.x.cat, p.x.tipo).transactions.push({ id: newId(), ...txDaParcela(p) }));
  _memory = null;
  return true;
}
/** A compra mudou: as parcelas já lançadas acompanham. */
function acertarCompra(x) {
  const porExt = new Map(parcelasDe(x, new Map()).map((p) => [p.ext, p]));
  parcelasLancadas().forEach(({ t, k, cat }, ext) => {
    if (t.compra !== x.id) return;
    const p = porExt.get(ext);
    cat.transactions = cat.transactions.filter((y) => y !== t);
    if (!p || p.fora || p.date > todayISO()) { limparCatVazia(k, cat); return; }
    makeCat(p.k, x.cat, x.tipo).transactions.push({ id: t.id, ...txDaParcela(p) });
    limparCatVazia(k, cat);
  });
  lancarParcelas();
}
/** Categoria que só existia por causa do lançamento que saiu. */
function limparCatVazia(k, cat) {
  if (cat.transactions.length || cat.plan != null || cat.fixa || !data.db[k]) return;
  data.db[k] = data.db[k].filter((c) => c !== cat);
  if (!data.db[k].length) delete data.db[k];
}
/** A fatura importada trouxe uma parcela ("3/10") de compra que já está anotada aqui? */
function parcelaAnotada(it) {
  const [i, n] = it.parc.split('/').map(Number);
  return data.compras.some((x) => x.n === n && Math.abs(parcelasDe(x, new Map())[i - 1].val - it.val) < 0.03);
}
/** Lançamentos apagados: a parcela não pode voltar sozinha no dia seguinte. */
function parcelasFora(txs) {
  txs.forEach((t) => { const x = t.compra && compraById(t.compra), n = parseInt(t.parc); if (x && n && !x.fora.includes(n)) x.fora.push(n); });
}

/* ─── As faturas de um cartão ──────────────────────────────────────── */
/** Contas de todo mês que ainda vão cair neste cartão: [fatura, ocorrência]. O banco só mostra quando cobra. */
function recsPorFatura(c) {
  const l = [], cur = currentKey();
  if (data.recorrentes.some((r) => r.conta === c.id)) for (let n = -1; n <= 12; n++) ocorrencias(shiftKey(cur, n)).forEach((o) => { if (o.r.conta === c.id && o.r.kind === 'out' && !o.real && !o.pulo) l.push([faturaDe(c, o.date), o]); });
  return l;
}
/**
 * Mapa fatura → { K, itens, total, previsto, pago, falta, estado, recs, tRecs… }.
 * total é o valor oficial, igual ao do banco: compras e parcelas. As contas de todo mês que ainda não caíram ficam fora dele, em recs.
 * Itens com previsto: true são parcelas de compra já feita. tRecs = quanto as recs ainda somam ao que falta pagar.
 */
function faturasDo(c) {
  const m = new Map(), h = todayISO();
  const em = (K) => { if (!m.has(K)) m.set(K, novaFatura(c, K)); return m.get(K); };
  const por = (K, it) => { const f = em(K); f.itens.push(it); f.total += it.val; if (it.previsto) f.previsto += it.val; if (it.parcela) f.parcelas += it.val; };
  Object.keys(data.db).forEach((k) => cats(k).forEach((cat) => cat.transactions.forEach((t) => {
    if (t.conta === c.id) por(faturaTx(c, t, k), { ...t, k, catId: cat.id, cat: cat.cat, tipo: cat.tipo, tx: true, parcela: !!t.parc });
  })));
  Object.keys(data.rendas).forEach((k) => incomes(k).forEach((e) => { if (e.conta === c.id) por(faturaDe(c, diaDoTx(e, k)), { desc: e.desc, val: -e.val, date: e.date || '', k, volta: true }); }));
  parcelasFuturas().forEach((p) => { if (p.x.conta === c.id) por(p.fat, { desc: p.x.desc, val: p.val, date: p.date, k: p.k, cat: p.x.cat, parc: `${p.i}/${p.x.n}`, compra: p.x.id, parcela: true, previsto: true }); });
  // Parcelas que vieram de uma fatura importada ("3/10"): as próximas entram nas faturas seguintes
  parcelGroups(c.id).forEach((p) => { const K0 = faturaTx(c, p.tx, p.k); for (let j = 1; p.n + j <= p.tot; j++) por(shiftKey(K0, j), { desc: p.desc, val: p.val, date: '', k: shiftKey(p.k, j), parc: `${p.n + j}/${p.tot}`, parcela: true, previsto: true }); });
  recsPorFatura(c).forEach(([K, o]) => em(K).recs.push(o));
  Object.entries(c.ajustes || {}).forEach(([K, v]) => { em(K).ajuste = v; em(K).total += v; });
  data.transf.forEach((t) => { if (t.para === c.id) { const f = em(faturaPaga(c, t)); f.pago += t.val; f.pagamentos.push(t); } });
  em(faturaDe(c, h));
  m.forEach((f) => { completarFatura(f, h); });
  return m;
}
function completarFatura(f, h = todayISO()) {
  const c = f.c, aberta = faturaDe(c, h);
  ['total', 'previsto', 'parcelas', 'pago'].forEach((x) => { f[x] = round2(f[x]); });
  const falta = (v) => Math.max(round2(v - f.pago), 0);
  f.falta = falta(f.total);
  if (temDatas(c)) { f.fecha = fechaEm(c, f.K); f.vence = venceEm(c, f.K); }
  f.estado = f.K > aberta ? 'futura' : f.K === aberta ? 'aberta' : f.falta < 0.01 ? 'paga' : !f.vence || !c.desde || f.K < c.desde ? 'antiga' : f.vence < h ? 'atrasada' : 'fechada';
  // Fatura velha ou já paga: o que não caiu nela não vai mais cair
  if (f.estado === 'antiga' || (f.estado === 'paga' && f.pago > 0)) f.recs = [];
  f.recs.sort((a, b) => a.date.localeCompare(b.date));
  f.comRecs = round2(f.total + sum(f.recs, (o) => o.r.val));
  f.tRecs = round2(falta(f.comRecs) - f.falta);
  return f;
}
const novaFatura = (c, K) => ({ K, c, itens: [], total: 0, previsto: 0, parcelas: 0, pago: 0, pagamentos: [], recs: [] });
const faturaVazia = (c, K) => completarFatura(novaFatura(c, K));
/** "Música 22 + Fotos 55" */
const somaFalada = (recs) => recs.slice(0, 4).map((o) => `${o.r.desc} ${fmt(o.r.val).replace(/^R\$\s*/, '').replace(/,00$/, '')}`).join(' + ') + (recs.length > 4 ? ` e mais ${recs.length - 4}` : '');
/** Faturas que pedem pagamento: já fecharam e falta dinheiro nelas. */
const faturasAPagar = () => cartoes().flatMap((c) => [...faturasDo(c).values()].filter((f) => f.estado === 'fechada' || f.estado === 'atrasada')).sort((a, b) => a.vence.localeCompare(b.vence));
/** Quanto do limite está preso: o que já foi comprado e não foi pago, com as parcelas que faltam. Conta de todo mês que ainda não caiu não prende. */
function limiteUsado(c, fats = faturasDo(c)) {
  if (c.saldoBanco != null) return c.saldoBanco;
  return round2(sum([...fats.values()], presoNaFatura));
}
/** Quanto desta fatura prende o limite. */
const presoNaFatura = (f) => (f.estado === 'antiga' || f.estado === 'paga' ? 0 : f.falta);
/** Primeira fatura que o app cobra: a que ainda não venceu quando a pessoa informou os dias. */
function primeiraFatura(c) {
  const h = todayISO();
  for (let K = shiftKey(faturaDe(c, h), -2); ; K = shiftKey(K, 1)) if (venceEm(c, K) >= h) return K;
}

/* ─── Fecha e vence em breve ───────────────────────────────────────── */
const AVISA_VENCE = 5, AVISA_FECHA = 3;
const diasAte = (d) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${todayISO()}T12:00:00Z`)) / 864e5);
const emDias = (d) => { const n = diasAte(d); return n < 0 ? `no dia ${+d.slice(8)}` : n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`; };
/** Faturas que vencem ou fecham nos próximos dias, a mais urgente primeiro: { c, f, tipo, dia }. */
function avisosDeCartao(l = cartoes()) {
  const h = todayISO(), out = [];
  l.filter(temDatas).forEach((c) => {
    const fats = faturasDo(c), a = fats.get(faturaDe(c, h));
    fats.forEach((f) => { if (f.estado === 'atrasada' && f.vence >= somaDias(h, -45)) out.push({ c, f, tipo: 'venceu', dia: f.vence }); else if (f.estado === 'fechada' && diasAte(f.vence) <= AVISA_VENCE) out.push({ c, f, tipo: 'vence', dia: f.vence }); });
    if (a && a.total > 0 && diasAte(a.fecha) <= AVISA_FECHA) out.push({ c, f: a, tipo: 'fecha', dia: a.fecha });
  });
  return out.sort((x, y) => x.dia.localeCompare(y.dia));
}
/** Na tela Hoje: no máximo dois. */
const avisosDeCartaoHTML = () => avisosDeCartao().slice(0, 2).map(({ c, f, tipo, dia }) => `<button class="aviso c2" data-act="${tipo === 'fecha' ? 'fat-ver' : 'fat-pagar'}" data-id="${esc(c.id)}" data-f="${f.K}"><span>${esc(c.nome)} ${tipo} ${emDias(dia)}: ${money(f.falta)}</span>${tipo === 'fecha' ? icon('chev-r', 'i-sm') : '<b>Pagar</b>'}</button>`).join('');

/* ─── A tela Cartões ───────────────────────────────────────────────── */
const ESTADO_FAT = { aberta: 'aberta', fechada: 'fechada', atrasada: 'atrasada', paga: 'paga', antiga: 'já passou', futura: '' };
function viewCartoes() {
  const l = cartoes();
  if (!l.length) return `<section class="empty"><h3>Qual cartão você usa?</h3><p>Diga o dia que fecha e o dia que vence. O app põe cada compra na fatura certa.</p><div class="actions"><button class="btn btn-primary" data-act="cartao-novo">Novo cartão</button></div></section>`;
  const c = l.find((x) => x.id === ui.cartao) || l[0], cur = currentKey();
  const fats = faturasDo(c), aberta = faturaDe(c, todayISO()), f = fats.get(aberta);
  const chips = l.length > 1 ? `<div class="chips" role="group" aria-label="Escolher o cartão" style="margin-bottom:12px">${l.map((x) => `<button class="chip" data-act="cartao-ver" data-id="${esc(x.id)}" aria-pressed="${x === c}">${logoDe(x, 'mini')}${esc(x.nome)}</button>`).join('')}</div>` : '';
  const devendo = [...fats.values()].filter((x) => x.estado === 'fechada' || x.estado === 'atrasada').sort((a, b) => a.K.localeCompare(b.K));
  const pagar = devendo.map((x) => `<button class="aviso c2" data-act="fat-pagar" data-id="${esc(c.id)}" data-f="${x.K}"><span>Fatura de ${mesFalado(x.K)}: ${money(x.falta)}, ${x.estado === 'atrasada' ? `venceu no dia ${+x.vence.slice(8)}` : diasAte(x.vence) <= AVISA_VENCE ? `vence ${emDias(x.vence)}` : `vence dia ${+x.vence.slice(8)}`}</span><b>Pagar</b></button>`).join('');
  const fecha = temDatas(c) && diasAte(f.fecha) <= AVISA_FECHA ? `<div class="aviso"><span>Fecha ${emDias(f.fecha)}. Compra a partir do dia ${+f.fecha.slice(8)} vai para a fatura de ${mesFalado(shiftKey(f.K, 1))}</span></div>` : '';
  // As próximas: até a última parcela, e pelo menos três
  const ult = [...fats.values()].filter((x) => x.parcelas).map((x) => x.K).sort().pop() || '', prox = [];
  for (let K = shiftKey(aberta, 1); prox.length < 3 || K <= ult; K = shiftKey(K, 1)) prox.push(fats.get(K) || faturaVazia(c, K));
  const max = Math.max(...prox.map((x) => x.comRecs), f.comRecs, 1), N = 4, mostra = ui.fatTudo ? prox : prox.slice(0, N), pct = (v) => ((Math.max(v, 0) / max) * 100).toFixed(1);
  const linha = (x) => `<button class="lugar" data-act="fat-ver" data-id="${esc(c.id)}" data-f="${x.K}"><span class="nome">${mesFalado(x.K).replace(/^./, (a) => a.toUpperCase())}</span><span class="val"><b>${money(x.total)}</b></span>${x.tRecs ? `<small class="com-recs">com recorrências ${money(x.comRecs)}</small>` : ''}<span class="bar">${x.tRecs ? `<span class="bar-recs" style="width:${pct(x.comRecs)}%"></span>` : ''}<span class="bar-fill" style="width:${pct(x.total)}%"></span></span></button>`;
  const compras = comprasDoCartao(c.id);
  return `${chips}${cartaoHTML(c, f, fats)}${perguntaHTML(perguntasDoCartao(c, fats))}${pagar}${fecha}
    <div class="acoes duas"><button data-act="compra-nova" data-id="${esc(c.id)}">${icon('menos')}Nova compra</button><button data-act="cartao-novo">${icon('plus')}Novo cartão</button></div>
    <section><div class="section-head"><h2 class="section-title">Próximas faturas</h2></div>${mostra.map(linha).join('')}${prox.length > N ? `<button class="link-btn" data-act="fat-tudo">${ui.fatTudo ? 'Ver menos' : `Ver mais ${prox.length - N}`}</button>` : ''}</section>
    ${compras ? `<section><div class="section-head"><h2 class="section-title">Compras parceladas</h2></div>${compras}</section>` : ''}`;
}
/** O cartão desenhado: fatura aberta e quanto do limite ainda está livre. */
function cartaoHTML(c, f, fats) {
  const editar = `<button class="icon-btn" data-act="cartao-edit" data-id="${esc(c.id)}" aria-label="Editar ${esc(c.nome)}">${icon('edit')}</button>`;
  if (!temDatas(c)) {
    const v = contaValor(c);
    return `<section ${placaDoCartao(c)}><div class="cartao-cab">${logoDaPlaca(c)}<b>${esc(c.nome)}</b>${editar}</div><span class="lbl">${v.lbl}</span><span class="num">${money(v.val)}</span>
      <button class="btn" data-act="cartao-edit" data-id="${esc(c.id)}">Pôr o dia que fecha e vence</button></section>`;
  }
  const usado = c.limite ? limiteUsado(c, fats) : 0, livre = round2(c.limite - usado);
  return `<section ${placaDoCartao(c)}><div class="cartao-cab">${logoDaPlaca(c)}<b>${esc(c.nome)}</b>${editar}</div>
    <button class="cartao-fat" data-act="fat-ver" data-id="${esc(c.id)}" data-f="${f.K}"><span class="lbl">Fatura ${f.tRecs ? 'oficial ' : ''}de ${mesFalado(f.K)}${icon('chev-r', 'i-sm')}</span><span class="num">${money(f.total)}</span>${f.tRecs ? `<span class="recs">Com recorrências previstas <b>${money(f.comRecs)}</b></span>` : ''}<span class="sub">Fecha ${fmtDateShort(f.fecha)}, vence ${fmtDateShort(f.vence)}</span></button>
    ${c.limite ? `${paredeHTML(clamp(livre / c.limite, 0, 1))}<button class="cartao-pe" data-act="limite-ver" data-id="${esc(c.id)}"><span>${livre < 0 ? 'Passou do limite' : 'Limite livre'} <b>${money(Math.abs(livre))}</b></span><span>de ${money(c.limite)}${icon('chev-r', 'i-sm')}</span></button>` : ''}</section>`;
}
/** De onde sai o limite livre: o total menos o que cada fatura ainda prende. */
function limiteCorpoHTML(c) {
  const fats = [...faturasDo(c).values()].sort((a, b) => a.K.localeCompare(b.K)), usado = limiteUsado(c), livre = round2(c.limite - usado), l = [];
  const linha = (n, sub, v, at) => `<${at ? 'button' : 'div'} class="linha" ${at || ''}><span class="nome">${n}${sub ? `<small>${sub}</small>` : ''}</span><span class="val">−${money(v)}</span></${at ? 'button' : 'div'}>`;
  if (c.saldoBanco != null) l.push(linha('Usado', 'segundo o banco', usado));
  else {
    fats.filter((f) => f.estado !== 'futura' && presoNaFatura(f)).forEach((f) => l.push(linha(`Fatura de ${mesFalado(f.K)}`, ESTADO_FAT[f.estado], presoNaFatura(f), `data-act="fat-ver" data-id="${esc(c.id)}" data-f="${f.K}"`)));
    const vem = fats.filter((f) => f.estado === 'futura' && presoNaFatura(f)), v = round2(sum(vem, presoNaFatura));
    if (v) l.push(linha('Parcelas das próximas', vem.length > 1 ? `de ${mesFalado(vem[0].K)} até ${mesFalado(vem[vem.length - 1].K)}` : mesFalado(vem[0].K), v));
  }
  return `<div class="abre"><div class="lbl">${livre < 0 ? 'Passou do limite' : 'Limite livre'}</div><div class="num ${livre < 0 ? 'neg' : ''}">${money(Math.abs(livre))}</div></div>
    <div class="linha"><span class="nome">Limite total</span><span class="val forte">${money(c.limite)}</span></div>${l.join('')}
    ${c.saldoBanco == null && fats.some((f) => f.recs.length) ? '<p class="hint" style="padding:12px 0">Recorrência só ocupa o limite quando é cobrada.</p>' : ''}`;
}
function openLimite(id) {
  const c = ehCartao(id);
  if (c && c.limite) openModal({ id: 'limite', title: 'Limite', sub: esc(c.nome), width: 460, body: `<div data-limite="${esc(id)}">${limiteCorpoHTML(c)}</div>` });
}
/** Compras parceladas que ainda não acabaram. As que vieram de fatura importada aparecem só para ver. */
function comprasDoCartao(id) {
  const l = parcelasLancadas(), vem = (ps) => ps.filter((p) => !p.real && !p.fora);
  const minhas = data.compras.filter((x) => (id === null ? !ehCartao(x.conta) : x.conta === id)).map((x) => ({ x, ps: parcelasDe(x, l) })).filter((y) => vem(y.ps).length).map(({ x, ps }) => {
    const falta = vem(ps), n = x.n - falta.length;
    return { fim: falta[falta.length - 1].k, html: `<button class="linha" data-act="compra-ver" data-id="${esc(x.id)}"><span class="nome">${esc(x.desc)}<small>${n} de ${x.n}, faltam ${money(sum(falta, (p) => p.val))}</small></span><span class="val">${money(falta[0].val)}</span></button>` };
  });
  const fora = id === null ? [] : parcelGroups(id).filter((p) => p.n < p.tot).map((p) => ({ fim: shiftKey(p.k, p.tot - p.n), html: `<div class="linha"><span class="nome">${esc(nomeTx({ desc: p.desc, cat: '' }))}<small>${p.n} de ${p.tot}, faltam ${money((p.tot - p.n) * p.val)}</small></span><span class="val">${money(p.val)}</span></div>` }));
  return minhas.concat(fora).sort((a, b) => a.fim.localeCompare(b.fim)).map((y) => y.html).join('');
}

/* ─── Uma fatura ───────────────────────────────────────────────────── */
function faturaCorpoHTML(c, K) {
  const fats = faturasDo(c), f = fats.get(K) || faturaVazia(c, K), rot = ESTADO_FAT[f.estado === 'paga' && f.recs.length ? 'fechada' : f.estado];
  const linha = (i) => (i.tx ? txRowHTML(i, i.k, { showDate: true }) : `<div class="linha ${i.previsto ? 'previsto' : ''}" ${i.compra ? `data-act="compra-ver" data-id="${esc(i.compra)}" role="button" tabindex="0"` : ''}><span class="nome">${esc(nomeTx({ desc: i.desc, cat: '' }))}<small>${[i.date ? fmtDay(i.date) : '', i.parc ? `parcela ${i.parc}` : ''].filter(Boolean).join(', ')}</small></span><span class="val ${i.volta ? 'pos' : ''}">${i.volta ? '+' : ''}${money(Math.abs(i.val))}</span></div>`);
  const ord = (a, b) => (b.date || '').localeCompare(a.date || ''), feitos = f.itens.filter((i) => !i.previsto).sort(ord), vem = f.itens.filter((i) => i.previsto).sort(ord);
  return `<div class="abre"><div class="lbl">${f.falta && f.pago ? `Faltam ${money(f.falta)} de` : f.tRecs ? 'Fatura oficial' : 'Total'}</div><div class="num">${money(f.total)}</div>${f.tRecs ? `<div class="recs">Com recorrências previstas <b>${money(f.comRecs)}</b></div>` : ''}
      ${f.vence ? `<div class="hint" style="font-size:15px">${rot ? `<span class="tag ${f.estado === 'atrasada' ? 'neg' : f.estado === 'paga' ? 'pos' : ''}">${rot}</span> ` : ''}Fecha ${fmtDateShort(f.fecha)}, vence ${fmtDateShort(f.vence)}</div>` : ''}</div>${perguntaHTML(perguntasDoCartao(c, fats).filter((p) => p.f.K === K))}
    ${feitos.map(linha).join('')}
    ${f.ajuste ? `<div class="linha"><span class="nome">Não lançado<small>diferença para o valor da fatura</small></span><span class="val">${money(f.ajuste)}</span></div>` : ''}
    ${vem.length ? `<div class="section-label previsto-cab">Ainda vai entrar</div>${vem.map(linha).join('')}` : ''}
    ${!f.itens.length && !f.ajuste ? '<p class="hint" style="padding:14px 0">Nada nesta fatura ainda.</p>' : ''}
    ${f.recs.length ? `<div class="section-label previsto-cab">Recorrências previstas, fora da fatura</div>${f.recs.map((o) => `<button class="linha previsto" data-act="rec-ver" data-id="${esc(o.r.id)}" data-k="${o.k}"><span class="nome">${esc(o.r.desc)}<small>${fmtDay(o.date)}</small></span><span class="val">${money(o.r.val)}</span></button>`).join('')}` : ''}
    ${f.pagamentos.length ? `<div class="section-label previsto-cab">Pagamentos</div>${f.pagamentos.map((t) => `<button class="linha" data-act="tf-edit" data-id="${t.id}"><span class="nome">${esc(contaNome(t.de) || 'Pago')}<small>${esc(fmtDay(t.date))}</small></span><span class="val pos">${money(t.val)}</span></button>`).join('')}` : ''}`;
}
function faturaPeHTML(c, K) {
  const f = faturasDo(c).get(K) || faturaVazia(c, K);
  return `<button type="button" class="btn btn-secondary" data-act="fat-acertar" data-id="${esc(c.id)}" data-f="${K}">Acertar o valor</button>${f.falta && f.estado !== 'futura' ? `<button type="button" class="btn btn-primary" data-act="fat-pagar" data-id="${esc(c.id)}" data-f="${K}">Pagar</button>` : ''}`;
}
function openFatura(id, K) {
  const c = ehCartao(id);
  if (!c) return;
  openModal({ id: 'fatura', title: `Fatura de ${mesFalado(K)}`, sub: esc(c.nome), width: 480, body: `<div data-fatura="${esc(id)}" data-k="${K}">${faturaCorpoHTML(c, K)}</div>`, foot: faturaPeHTML(c, K) });
}
function refreshFatura() {
  const el = $('[data-fatura]'), c = el && ehCartao(el.dataset.fatura);
  if (!c) { closeModal('fatura'); return; }
  el.innerHTML = faturaCorpoHTML(c, el.dataset.k);
  $('#m-fatura .modal-foot').innerHTML = faturaPeHTML(c, el.dataset.k);
}
/** Quem não lança tudo digita o total que o banco mostra: o app guarda a diferença. */
function openAcertarFatura(id, K) {
  const c = ehCartao(id), f = faturasDo(c).get(K) || faturaVazia(c, K), h = todayISO(), ja = f.recs.filter((o) => o.date <= h);
  openModal({ id: 'acertar', title: 'Acertar o valor', sub: `Fatura de ${mesFalado(K)}`, width: 420, body: `<form data-form="fat-acertar" id="acertarForm" data-id="${esc(id)}" data-k="${K}" data-base="${round2(f.total - (f.ajuste || 0))}" autocomplete="off" novalidate>
      <div class="field"><label for="faVal">Quanto o banco mostra?</label><input class="input input-money" id="faVal" name="val" inputmode="decimal" placeholder="R$ 0,00" value="${f.total ? moneyInput(f.total) : ''}" data-input="fat-acertar" autofocus><span class="hint">O que você já lançou continua. O app guarda só a diferença.</span></div>
      ${ja.length ? `<div class="field"><span class="label">Já está nesse valor?</span>${ja.map((o) => chaveHTML(esc(o.r.desc), `${money(o.r.val)}, ${fmtDay(o.date).toLowerCase()}`, `name="rec" value="${esc(o.r.id)}" data-k="${o.k}" data-val="${o.r.val}" data-change="fat-rec"`)).join('')}</div>` : ''}</form>`,
    foot: '<button type="submit" class="btn btn-primary" form="acertarForm">Salvar</button>' });
}
/** Enquanto a pessoa não mexe nas chaves, elas acompanham o valor: o que cabe na diferença já deve ter caído. */
function pintarAcertar() {
  const f = $('#acertarForm'), v = parseMoney(f.val.value);
  let sobra = round2((v >= 0 ? v : 0) - f.dataset.base);
  $$('[name="rec"]', f).forEach((x) => { if (f.dataset.mexeu) return; x.checked = sobra >= x.dataset.val * 0.75; if (x.checked) sobra = round2(sobra - x.dataset.val); });
}
function saveAcertarFatura(f) {
  const c = ehCartao(f.dataset.id), K = f.dataset.k, v = parseMoney(f.val.value);
  if (!c) return;
  if (!(v >= 0)) return markInvalid(f.val, 'Informe o valor da fatura');
  const snap = snapshot();
  $$('[name="rec"]', f).filter((x) => x.checked).forEach((x) => { const o = acharOc(x.value, x.dataset.k); if (o && falta(o)) confirmarRec(o.r, o.k, { date: o.date }); });
  acertarFatura(c, K, v);
  save(); closeModal('acertar'); renderAll(); refreshOpenModals();
  undoToast(`Fatura de ${mesFalado(K)}: ${fmt(v)}`, snap);
}
/** Leva o total da fatura para o valor dado, guardando a diferença. */
function acertarFatura(c, K, v) {
  const fat = faturasDo(c).get(K) || faturaVazia(c, K);
  porAcerto(c, K, round2(v - (fat.total - (fat.ajuste || 0))));
  conferida(c, K);
}
function porAcerto(c, K, v) {
  c.ajustes = { ...(c.ajustes || {}), [K]: v };
  if (!v) delete c.ajustes[K];
  if (!Object.keys(c.ajustes).length) delete c.ajustes;
}
function conferida(c, K) {
  if (c.conferir) c.conferir = c.conferir.filter((x) => x !== K);
  if (c.conferir && !c.conferir.length) delete c.conferir;
}

/* ─── O que só a pessoa sabe responder ─────────────────────────────── */
/**
 * Perguntas sobre as faturas de um cartão: { tipo, c, f, o, t }.
 * sobra = ficou um acerto que nada explica; esta = uma cobrança parecida com a conta de todo mês;
 * caiu = a fatura fechou sem ela aparecer; confere = o total mudou de jeito de contar e vale olhar no banco.
 */
function perguntasDoCartao(c, fats = faturasDo(c)) {
  const out = [], aberta = faturaDe(c, todayISO()), ate = somaDias(todayISO(), 5), ids = new Map();
  (c.conferir || []).forEach((K) => { const f = fats.get(K); if (f && f.estado !== 'antiga' && f.estado !== 'paga') out.push({ tipo: f.ajuste < 0 ? 'sobra' : 'confere', c, f }); });
  [...fats.values()].sort((a, b) => a.K.localeCompare(b.K)).forEach((f) => f.recs.filter((o) => o.date <= ate).forEach((o) => {
    const t = cobrancaParecida(o, ids);
    if (t) out.push({ tipo: 'esta', c, f, o, t }); else if (f.K < aberta) out.push({ tipo: 'caiu', c, f, o });
  }));
  const ordem = ['sobra', 'esta', 'caiu', 'confere'];
  return out.sort((a, b) => ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo));
}
/** Uma por vez. */
function perguntaHTML([p]) {
  if (!p) return '';
  const { tipo, c, f, o, t } = p, at = `data-id="${esc(c.id)}" data-f="${f.K}"${o ? ` data-rec="${esc(o.r.id)}" data-k="${o.k}"` : ''}${t ? ` data-tx="${t.id}"` : ''}`, bt = (act, l) => `<button class="btn btn-secondary btn-sm" data-act="${act}" ${at}>${l}</button>`;
  const txt = {
    sobra: () => [`Na fatura de ${mesFalado(f.K)} sobrou um acerto de −${money(Math.abs(f.ajuste))} que nada explica.`, bt('acerto-tirar', 'Tirar') + bt('fat-confere', 'Manter')],
    esta: () => [`<b>${esc(nomeTx({ desc: t.desc, cat: t.cat }))}</b>, ${money(t.val)}, ${fmtDay(t.date).toLowerCase()}. É a cobrança de <b>${esc(o.r.desc)}</b>?`, bt('cobranca-sim', 'É') + bt('cobranca-nao', 'Não é')],
    caiu: () => [`A cobrança de <b>${esc(o.r.desc)}</b>, ${money(o.r.val)}, já caiu na fatura de ${mesFalado(f.K)}?`, bt('cobranca-caiu', 'Caiu') + bt('cobranca-pular', 'Não veio')],
    confere: () => [`No banco, a fatura de ${mesFalado(f.K)} está em <b>${money(f.total)}</b>?`, bt('fat-confere', 'Está') + bt('fat-acertar', 'Outro valor')]
  }[tipo]();
  return `<section class="dobro"><p>${txt[0]}</p><div class="hist-pe">${txt[1]}</div></section>`;
}
/** Responde e deixa o "Desfazer" à mão. */
function responder(el, msg, fazer) {
  const c = ehCartao(el.dataset.id), snap = snapshot();
  if (!c || fazer(c, el.dataset) === false) return;
  save(); renderAll(); refreshOpenModals(); undoToast(msg, snap);
}

/* ─── Acertos feitos quando a recorrência entrava no total ─────────── */
/** Sobras que quem usa já explicou: foi valor digitado errado, saem inteiras. { fatura: quanto } */
const SOBRA_EXPLICADA = { '2027-02': 60 };
/**
 * Até a versão 4 dos dados, a conta de todo mês que ainda ia cair somava na fatura, e o acerto guardado descontava isso.
 * Agora ela fica fora, então sai do acerto a parte que era dela, e o total continua o que a pessoa digitou.
 * Acerto para mais não muda. Onde não dá para ter certeza, a fatura entra em c.conferir e o app pergunta. Nenhum lançamento é tocado.
 * quais = { cartão: [faturas] }: só estas. Sem ele, todas.
 */
function separarAcertos(d, quais) {
  const era = data;
  data = d;
  try {
    cartoes().filter((c) => c.ajustes).forEach((c) => {
      const vem = recsPorFatura(c), fats = faturasDo(c), h = todayISO();
      Object.entries(c.ajustes).filter(([K]) => !quais || (quais[c.id] || []).includes(K)).forEach(([K, v]) => {
        const f = fats.get(K), recs = vem.filter(([x]) => x === K).map(([, o]) => o), previsto = round2(sum(recs, (o) => o.r.val));
        let novo = v, duvida = previsto > 0;
        if (v < 0) {
          novo = round2(v + previsto);
          duvida = novo > 0 && recs.some((o) => o.date <= h);
          if (novo < 0) {
            // A que já foi cobrada também podia estar no desconto
            const de = new Set([-2, -1, 0, 1].flatMap((n) => [...idsDeRec(shiftKey(currentKey(), n))])), caiu = round2(sum(f.itens.filter((i) => i.tx && de.has(i.id)), (i) => i.val));
            if (caiu) novo = Math.min(round2(novo + caiu), 0);
            duvida = !!(previsto || caiu);
            if (duvida && novo && Math.abs(novo + (SOBRA_EXPLICADA[K] || 0)) <= 1) { novo = 0; duvida = !!caiu; }
          }
        }
        porAcerto(c, K, novo);
        if (duvida && !['antiga', 'paga'].includes(f.estado)) c.conferir = [...new Set((c.conferir || []).concat(K))].sort();
      });
    });
  } finally { data = era; }
  return d;
}

/** Pagar a fatura: com ou sem conta cadastrada. Não vira gasto de novo, as compras já contaram. */
function openPagarFatura(id, K, tfId) {
  const t = tfId ? data.transf.find((x) => x.id === tfId) : null, c = ehCartao(t ? t.para : id);
  if (!c) return;
  const Kf = t ? faturaPaga(c, t) : K, f = faturasDo(c).get(Kf) || faturaVazia(c, Kf), opcoes = lugaresOptions(t ? t.de : c.debita || '', { none: 'Não informar', cartao: false });
  openModal({ id: 'pagarfat', title: t ? 'Pagamento da fatura' : 'Pagar fatura', sub: `${esc(c.nome)}, ${mesFalado(Kf)}`, width: 420, body: `<form data-form="fat-pagar" id="pagarForm" data-id="${esc(c.id)}" data-k="${Kf}" data-tf="${t ? t.id : ''}" autocomplete="off" novalidate>
      <div class="field"><label for="pfVal">Quanto</label><input class="input input-money" id="pfVal" name="val" inputmode="decimal" placeholder="R$ 0,00" value="${moneyInput(t ? t.val : f.falta)}" autofocus></div>
      <div class="field"><label for="pfDate">Dia</label><input class="input" type="date" id="pfDate" name="date" value="${t ? esc(t.date) : todayISO()}"></div>
      ${data.contas.some((x) => x.tipo !== 'cartao') ? `<div class="field"><label for="pfDe">Saiu de <span class="opt">(opcional)</span></label><select class="input" id="pfDe" name="de">${opcoes}</select></div>` : ''}</form>`,
    foot: `${t ? `<button type="button" class="btn btn-danger shrink" data-act="tf-del" data-id="${t.id}" aria-label="Excluir pagamento" title="Excluir">${icon('trash', 'i-sm')}</button>` : ''}<button type="submit" class="btn btn-primary" form="pagarForm">${t ? 'Salvar' : 'Paguei'}</button>` });
}
function savePagarFatura(f) {
  const c = ehCartao(f.dataset.id), val = parseMoney(f.val.value), K = f.dataset.k;
  if (!c) return;
  if (!(val > 0)) return markInvalid(f.val, 'Informe um valor maior que zero');
  const t = data.transf.find((x) => x.id === +f.dataset.tf), de = f.de ? f.de.value : '', nao = faltaDinheiro(de, val, t);
  if (nao) return markInvalid(f.val, nao);
  const snap = snapshot();
  pagarFatura(c, K, { t, date: isISO(f.date.value) ? f.date.value : todayISO(), de, val });
  save(); closeModal('pagarfat'); renderAll(); refreshOpenModals();
  undoToast(t ? 'Pagamento atualizado' : `Fatura de ${mesFalado(K)}: ${fmt(val)} pagos`, snap);
}

const pagarFatura = (c, K, { t = null, date, de, val }) => Object.assign(gravarTransf(t, { date, de, para: c.id, val, desc: `Fatura de ${mesMin(K)}` }), { fat: K });

/* ─── Cadastro do cartão ───────────────────────────────────────────── */
function openCartaoForm(id) {
  const c = ehCartao(id), dia = (n, l, v, ex) => `<div class="field"><label for="ca-${n}">${l}</label><input class="input" id="ca-${n}" name="${n}" type="number" inputmode="numeric" min="1" max="31" placeholder="${ex}" value="${v || ''}"></div>`;
  openModal({ id: 'cartao', title: c ? 'Editar cartão' : 'Novo cartão', width: 440, body: `<form data-form="cartao" id="cartaoForm" data-id="${c ? esc(c.id) : ''}" data-banco="${c ? esc(c.banco || '') : ''}" data-cor="${c ? esc(c.cor || '') : ''}" ${c ? '' : 'data-escolhe="1"'} autocomplete="off" novalidate>
      <div data-placa></div>
      <div class="field"><label for="ca-nome">Nome</label><input class="input" id="ca-nome" name="nome" data-input="cartao-nome" maxlength="40" value="${esc(c ? c.nome : '')}" placeholder="Ex.: Nubank"></div>
      <div class="row-2 keep">${dia('fecha', 'Fecha no dia', c && c.fecha, 'Ex.: 28')}${dia('vence', 'Vence no dia', c && c.vence, 'Ex.: 5')}</div>
      <div class="field"><label for="ca-lim">Limite <span class="opt">(opcional)</span></label><div class="input-wrap"><span class="prefix">R$</span><input class="input" id="ca-lim" name="limite" inputmode="decimal" placeholder="0,00" value="${c && c.limite ? moneyInput(c.limite) : ''}"></div></div>
      ${data.contas.filter((x) => x.tipo === 'conta').length > 1 || (c && c.debita) ? `<div class="field"><label for="ca-deb">Paga com qual conta? <span class="opt">(opcional)</span></label><select class="input" id="ca-deb" name="debita"><option value="">Não informar</option>${data.contas.filter((x) => x.tipo === 'conta').map((x) => `<option value="${esc(x.id)}" ${c && c.debita === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></div>` : ''}
      ${c && temDatas(c) ? '' : `<div class="field"><label for="ca-ja">Já tem na fatura aberta <span class="opt">(opcional)</span></label><div class="input-wrap"><span class="prefix">R$</span><input class="input" id="ca-ja" name="ja" inputmode="decimal" placeholder="0,00" value="${c && c.saldoIni ? moneyInput(c.saldoIni) : ''}"></div><span class="hint">Só o que ainda não está lançado aqui.</span></div>`}</form>`,
    foot: `${c ? `<button type="button" class="btn btn-danger shrink" data-act="conta-del" data-id="${esc(c.id)}" title="Excluir cartão" aria-label="Excluir cartão">${icon('trash', 'i-sm')}</button>` : ''}<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="cartaoForm">Salvar</button>` });
  pintarPlaca();
}
/** Em cima do cadastro: a escolha do banco ou, com ele escolhido, o cartão como vai ficar. */
function pintarPlaca() {
  const f = $('#cartaoForm'), box = f && $('[data-placa]', f);
  if (!box) return;
  const c = { nome: f.nome.value, banco: f.dataset.banco, cor: f.dataset.cor }, id = bancoDe(c);
  if (f.dataset.escolhe) {
    const tile = (x) => `<button type="button" class="banco-op" data-act="banco-escolher" data-banco="${x}" data-nome="${esc(norm(`${BANCOS[x].nome} ${BANCOS[x].ap || ''}`))}" aria-pressed="${x === id}">${logoImg(x)}<span>${esc(BANCOS[x].nome)}</span></button>`;
    const todos = f.dataset.escolhe === '2', ordem = Object.keys(BANCOS).sort((a, b) => BANCOS[a].nome.localeCompare(BANCOS[b].nome, 'pt-BR'));
    box.innerHTML = `<div class="field"><span class="label">De qual banco?</span>${todos ? `<input class="input" type="search" name="busca" data-input="banco-busca" placeholder="Buscar" aria-label="Buscar o banco" style="margin-bottom:10px">` : ''}
      <div class="bancos ${todos ? 'todos' : ''}">${(todos ? ordem : BANCOS_COMUNS).map(tile).join('')}${todos ? '' : `<button type="button" class="banco-op" data-act="banco-todos"><span class="banco mais-bancos">${icon('search')}</span><span>Outro</span></button>`}</div>
      ${todos ? '<button type="button" class="link-btn" data-act="banco-escolher" data-banco="-">Não está na lista</button>' : ''}</div>`;
    return;
  }
  const atual = corDoCartao(c), base = BANCOS[id] ? BANCOS[id].cor : '';
  const cores = [[base, base ? `Cor do ${BANCOS[id].nome}` : 'Cor do app']].concat(CORES_CARTAO.filter(([x]) => x !== base));
  box.innerHTML = `<div ${placaDoCartao(c, 'previa')}><div class="cartao-cab">${logoDaPlaca(c)}<b data-nome-placa>${esc(c.nome.trim() || 'Seu cartão')}</b></div><button type="button" class="btn" data-act="banco-trocar">${id ? 'Trocar banco' : 'Escolher banco'}</button></div>
    <div class="cores" role="group" aria-label="Cor do cartão">${cores.map(([x, n]) => `<button type="button" data-act="cartao-cor" data-cor="${x}" aria-pressed="${(x || '') === atual}" aria-label="${esc(n)}" title="${esc(n)}" style="--h:${x || 'var(--h)'};--on-h:${x ? tintaDe(x) : 'var(--on-h)'}">${icon('check', 'i-sm')}</button>`).join('')}</div>`;
}
function escolherBanco(id) {
  const f = $('#cartaoForm'), antes = BANCOS[bancoDe({ nome: f.nome.value, banco: f.dataset.banco })], n = f.nome.value.trim();
  // O nome acompanha o banco enquanto a pessoa não escreveu o dela
  if (BANCOS[id] && (!n || (antes && norm(n).replace(/ \d+$/, '') === norm(antes.nome)))) {
    const usado = (x) => cartoes().some((y) => y.id !== f.dataset.id && norm(y.nome) === norm(x));
    let nome = BANCOS[id].nome; for (let i = 2; usado(nome); i++) nome = `${BANCOS[id].nome} ${i}`;
    f.nome.value = nome;
  }
  f.dataset.banco = id; f.dataset.cor = ''; delete f.dataset.escolhe;
  pintarPlaca();
  if (!BANCOS[id]) f.nome.focus();
}
function saveCartaoForm(f) {
  const nome = str(f.nome.value).slice(0, 40), id = f.dataset.id;
  if (!nome) return markInvalid(f.nome, 'Dê um nome para o cartão');
  if (cartoes().some((x) => x.id !== id && norm(x.nome) === norm(nome))) return markInvalid(f.nome, 'Já existe um cartão com esse nome');
  const [fecha, vence] = [f.fecha, f.vence].map((i) => Math.round(+i.value || 0));
  if (!ehDia(fecha)) return markInvalid(f.fecha, 'Diga o dia que fecha, de 1 a 31');
  if (!ehDia(vence)) return markInvalid(f.vence, 'Diga o dia que vence, de 1 a 31');
  const valor = (i) => (i && i.value.trim() ? parseMoney(i.value) : 0), limite = valor(f.limite), ja = valor(f.ja);
  if (!(limite >= 0)) return markInvalid(f.limite, 'Valor inválido');
  if (!(ja >= 0)) return markInvalid(f.ja, 'Valor inválido');
  let c = ehCartao(id);
  if (!c) { c = { id: novoId('ct'), nome, tipo: 'cartao', ext: [] }; data.contas.push(c); }
  Object.assign(c, { nome, fecha, vence });
  const { banco, cor } = f.dataset;
  if (banco) c.banco = banco; else delete c.banco;
  if (cor) c.cor = cor; else delete c.cor;
  if (limite) c.limite = limite; else delete c.limite;
  if (f.debita) { if (f.debita.value) c.debita = f.debita.value; else delete c.debita; }
  if (!c.desde) c.desde = primeiraFatura(c);
  if (ja) c.ajustes = { ...(c.ajustes || {}), [faturaDe(c, todayISO())]: ja };
  data.compras.filter((x) => x.conta === c.id).forEach(acertarCompra);        // mudou o fechamento: as parcelas trocam de fatura junto
  ui.cartao = c.id;
  save(); closeModal('cartao'); renderAll(); if (isOpen('settings')) reopenSettings(); refreshOpenModals();
  toast(`${c.nome} salvo`);
}

/* ─── Parcelado dentro do "Gastei" ─────────────────────────────────── */
/** Escolheu um cartão: pergunta se é parcelado e mostra em que fatura cai. */
function pintarPagamento() {
  const f = $('#quickForm'), box = f && $('[data-pagamento]', f);
  if (!box) return;
  const c = quickKind === 'out' && f.conta ? ehCartao(f.conta.value) : null, date = isISO(f.date.value) ? f.date.value : todayISO();
  if (!c) { box.innerHTML = ''; return; }
  const parc = box.dataset.modo === 'parc', n = f.parcelas ? f.parcelas.value : '', prim = f.primeira && f.primeira.dataset.mexeu ? f.primeira.value : date;
  if (box.dataset.pintado !== (parc ? 'parc' : 'vista')) {
    const seg = (v, l) => `<button type="button" data-act="pag-modo" data-value="${v}" aria-pressed="${parc === (v === 'parc')}">${l}</button>`;
    box.innerHTML = `<div class="seg block" role="group" aria-label="Forma de pagamento">${seg('vista', 'À vista')}${seg('parc', 'Parcelado')}</div>
      ${parc ? `<div class="row-2 keep" style="margin-top:12px"><div class="field"><label for="qParc">Parcelas</label><input class="input" id="qParc" name="parcelas" type="number" inputmode="numeric" min="2" max="120" placeholder="Ex.: 10" value="${esc(n)}" data-input="pagamento"></div>
      <div class="field"><label for="qPrim">Primeira parcela</label><input class="input" type="date" id="qPrim" name="primeira" value="${prim}" data-input="pag-primeira"></div></div><div data-passadas></div>` : ''}<p class="hint" data-previa aria-live="polite"></p>`;
    box.dataset.pintado = parc ? 'parc' : 'vista';
  } else if (f.primeira && !f.primeira.dataset.mexeu) f.primeira.value = date;
  $('[data-previa]', box).innerHTML = parc ? previaParcelas(c, parseMoney(f.val.value), +f.parcelas.value, f.primeira.value) : `Cai na fatura de <b>${mesFalado(faturaDe(c, date))}</b>`;
  if (parc) pintarPassadas(f, f.primeira.value);
}
/** Compra que começou antes deste mês: pergunta se as parcelas que já passaram entram nos meses delas. */
function pintarPassadas(f, primeira, marcado) {
  const box = $('[data-passadas]', f), sim = isISO(primeira) && primeira.slice(0, 7) < currentKey();
  if (!sim) box.innerHTML = ''; else if (!box.firstChild) box.innerHTML = chaveHTML('Lançar as que já passaram', 'Elas entram nos meses anteriores', `name="passadas" ${marcado ? 'checked' : ''}`);
}
function previaParcelas(c, total, n, primeira) {
  if (!(total > 0) || !(n >= 2) || !isISO(primeira)) return 'O app divide e põe cada parcela na fatura certa.';
  const x = { id: '', total, n: Math.min(Math.round(n), 120), primeira, conta: c ? c.id : '', fora: [] }, ps = parcelasDe(x, new Map()), a = ps[0], b = ps[ps.length - 1], ig = a.val === b.val;
  const onde = c ? `da fatura de <b>${mesFalado(a.fat)}</b> à de <b>${mesFalado(b.fat)}</b>` : `de <b>${mesFalado(a.k)}</b> a <b>${mesFalado(b.k)}</b>`;
  return `<b>${x.n}x de ${esc(fmt(b.val))}</b>${ig ? '' : `, a primeira de ${esc(fmt(a.val))}`}, ${onde}`;
}
/** Parcelas de meses que já fecharam: fora da conta, a não ser que a pessoa queira. */
const passadasFora = (x) => parcelasDe({ ...x, fora: [] }, new Map()).filter((p) => p.k < currentKey()).map((p) => p.i);
function criarCompra(o) {
  const x = { id: novoId('cp'), desc: o.desc || o.cat, total: o.total, n: o.n, conta: o.conta || '', cat: o.cat, tipo: o.tipo || '', data: o.data, primeira: o.primeira, fora: [] };
  if (!o.passadas) x.fora = passadasFora(x);
  data.compras.push(x);
  lancarParcelas();
  return x;
}

/* ─── Ver e mudar uma compra parcelada ─────────────────────────────── */
function openCompra(id, preset = {}) {
  const x = compraById(id), v = x || { desc: '', total: 0, n: '', conta: preset.conta || '', cat: '', data: todayISO(), primeira: todayISO(), fora: [] };
  const ps = x ? parcelasDe(x) : [], h = todayISO(), known = knownCategories(), passou = x && passadasFora(x), lancou = passou && passou.length && !passou.every((i) => x.fora.includes(i));
  const linha = (p) => `<div class="linha ${p.real ? '' : 'previsto'}"><span class="nome">${p.i} de ${x.n}<small>${p.fat ? `fatura de ${mesFalado(p.fat)}` : mesFalado(p.k)}</small></span><span class="val">${p.fora ? 'antes do app' : money(p.val)}</span></div>`;
  openModal({ id: 'compra', title: x ? esc(x.desc) : 'Compra parcelada', width: 460, body: `<form data-form="compra" id="compraForm" data-id="${x ? esc(x.id) : ''}" autocomplete="off" novalidate>
      <div class="field"><label for="coVal">Valor total</label><input class="input input-money" id="coVal" name="total" inputmode="decimal" placeholder="R$ 0,00" value="${v.total ? moneyInput(v.total) : ''}" data-input="compra" ${x ? '' : 'autofocus'}></div>
      <div class="field"><label for="coDesc">O que foi</label><input class="input" id="coDesc" name="desc" maxlength="120" value="${esc(v.desc)}" placeholder="Ex.: celular"></div>
      <div class="row-2 keep"><div class="field"><label for="coN">Parcelas</label><input class="input" id="coN" name="parcelas" type="number" inputmode="numeric" min="2" max="120" placeholder="Ex.: 10" value="${v.n}" data-input="compra"></div>
        <div class="field"><label for="coPrim">Primeira parcela</label><input class="input" type="date" id="coPrim" name="primeira" value="${v.primeira}" data-input="compra"></div></div>
      <div class="row-2 keep"><div class="field"><label for="coConta">Cartão</label><select class="input" id="coConta" name="conta" data-change="compra-conta">${contaOptions(v.conta, { none: 'Boleto ou carnê' })}</select></div>
        <div class="field"><label for="coCat">Categoria</label><input class="input" id="coCat" name="cat" list="coCatList" maxlength="60" value="${esc(v.cat)}" placeholder="Ex.: Compras"><datalist id="coCatList">${known.map((c) => `<option value="${esc(c.name)}"></option>`).join('')}</datalist></div></div>
      <div data-passadas></div><p class="hint" data-previa aria-live="polite"></p>
      ${x ? `<details class="mais"><summary>Parcelas${icon('chev-d')}</summary>${ps.map(linha).join('')}</details>` : ''}</form>`,
    foot: `${x ? `<button type="button" class="btn btn-danger shrink" data-act="compra-del" data-id="${esc(x.id)}" aria-label="Excluir compra" title="Excluir compra">${icon('trash', 'i-sm')}</button>` : ''}<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="compraForm">Salvar</button>` });
  pintarCompra(lancou);
}
function pintarCompra(marcado) {
  const f = $('#compraForm');
  if (!f) return;
  $('[data-previa]', f).innerHTML = previaParcelas(ehCartao(f.conta.value), parseMoney(f.total.value), +f.parcelas.value, f.primeira.value);
  pintarPassadas(f, f.primeira.value, marcado);
}
/** Confere os campos de parcela. Devolve null se algo está errado (e marca o campo). */
function lerParcelas(f, total) {
  const n = Math.round(+f.parcelas.value || 0), primeira = f.primeira.value;
  if (!(n >= 2 && n <= 120)) { markInvalid(f.parcelas, 'De 2 a 120 parcelas'); return null; }
  if (total * 100 < n) { markInvalid(f.parcelas, 'Parcelas demais para esse valor'); return null; }
  if (!isISO(primeira)) { markInvalid(f.primeira, 'Diga o dia da primeira parcela'); return null; }
  return { n, primeira, passadas: !!(f.passadas && f.passadas.checked) };
}
function saveCompraForm(f) {
  const total = parseMoney(f.total.value);
  if (!(total > 0)) return markInvalid(f.total, 'Informe um valor maior que zero');
  const p = lerParcelas(f, total);
  if (!p) return;
  const desc = str(f.desc.value), g = !str(f.cat.value) && desc ? guessCategory(desc) : null, cat = str(f.cat.value) || (g ? g.cat : '');
  if (!cat) return markInvalid(f.cat, 'Escolha uma categoria');
  const conhecida = knownCategories().find((c) => norm(c.name) === norm(cat)), snap = snapshot();
  const campos = { desc: desc || cat, total, conta: contaById(f.conta.value) ? f.conta.value : '', cat: conhecida ? conhecida.name : cat, tipo: conhecida ? conhecida.tipo : g ? g.tipo : inferTipo(cat) };
  let x = compraById(f.dataset.id);
  if (x) {
    const antes = passadasFora(x), apagadas = x.fora.filter((i) => !antes.includes(i));      // parcela que a pessoa tirou continua fora
    if (x.conta !== campos.conta) delete x.fat;
    Object.assign(x, campos, { n: p.n, primeira: p.primeira });
    x.fora = [...new Set(apagadas.concat(p.passadas ? [] : passadasFora(x)))].filter((i) => i <= x.n).sort((a, b) => a - b);
    acertarCompra(x);
  } else x = criarCompra({ ...campos, ...p, data: todayISO() });
  save(); closeModal('compra'); renderAll(); refreshOpenModals();
  undoToast(`${x.desc}: ${x.n}x de ${fmt(parcelasDe(x, new Map())[x.n - 1].val)}`, snap);
}
async function deleteCompra(id) {
  const x = compraById(id);
  if (!x) return;
  const l = [...parcelasLancadas().values()].filter((p) => p.t.compra === id);
  const ok = await confirmDialog({ title: `Excluir ${x.desc}?`, text: `As parcelas que ainda vêm somem${l.length ? `, e ${l.length === 1 ? 'a que já entrou' : `as ${l.length} que já entraram`} também` : ''}.`, confirm: 'Excluir', danger: true });
  if (!ok) return;
  const snap = snapshot();
  l.forEach(({ t, k, cat }) => { cat.transactions = cat.transactions.filter((y) => y !== t); limparCatVazia(k, cat); });
  data.compras = data.compras.filter((y) => y !== x);
  save(); closeModal('compra'); closeModal('tx'); renderAll(); refreshOpenModals();
  undoToast(`${x.desc} excluída`, snap);
}

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  'go-cartoes': () => { closeAllModals(); go('cartoes'); },
  'cartao-novo': () => { closePopover(); openCartaoForm(); },
  'cartao-edit': (el) => openCartaoForm(el.dataset.id),
  'banco-escolher': (el) => escolherBanco(el.dataset.banco),
  'banco-todos': () => { const f = $('#cartaoForm'); f.dataset.escolhe = '2'; pintarPlaca(); f.busca.focus(); },
  'banco-trocar': () => { $('#cartaoForm').dataset.escolhe = '1'; pintarPlaca(); },
  'cartao-cor': (el) => { $('#cartaoForm').dataset.cor = el.dataset.cor === (BANCOS[bancoDe({ nome: $('#ca-nome').value, banco: $('#cartaoForm').dataset.banco })] || {}).cor ? '' : el.dataset.cor; pintarPlaca(); },
  'cartao-ver': (el) => { ui.cartao = el.dataset.id; ui.fatTudo = false; renderView(); },
  'limite-ver': (el) => openLimite(el.dataset.id),
  'fat-ver': (el) => openFatura(el.dataset.id, el.dataset.f),
  'fat-tudo': () => { ui.fatTudo = !ui.fatTudo; renderView(); },
  'fat-acertar': (el) => openAcertarFatura(el.dataset.id, el.dataset.f),
  'fat-pagar': (el) => openPagarFatura(el.dataset.id, el.dataset.f),
  'acerto-tirar': (el) => responder(el, 'Acerto tirado', (c, d) => { porAcerto(c, d.f, 0); conferida(c, d.f); }),
  'fat-confere': (el) => responder(el, 'Conferida', (c, d) => conferida(c, d.f)),
  'cobranca-sim': (el) => responder(el, 'Anotado', (c, d) => ligarCobranca(d.rec, d.k, +d.tx)),
  'cobranca-nao': (el) => responder(el, 'Continua prevista', (c, d) => { data.ignorados.push(`rec:${d.rec}:${d.tx}`); }),
  'cobranca-caiu': (el) => openRecMes(el.dataset.rec, el.dataset.k),
  'cobranca-pular': (el) => responder(el, 'Fora desta fatura', (c, d) => { const r = recById(d.rec); if (!r) return false; r.pulos.push(d.k); }),
  'compra-carne': () => openCompra(''),
  'compra-nova': (el) => openQuick({ kind: 'out', conta: el.dataset.id, date: todayISO() }),
  'compra-ver': (el) => openCompra(el.dataset.id),
  'compra-del': (el) => deleteCompra(el.dataset.id),
  'pag-modo': (el) => { const b = el.closest('[data-pagamento]'); b.dataset.modo = el.dataset.value; pintarPagamento(); const n = $('#qParc'); if (n) n.focus(); }
});
Object.assign(FORMS, {
  cartao: (f) => saveCartaoForm(f),
  compra: (f) => saveCompraForm(f),
  'fat-acertar': (f) => saveAcertarFatura(f),
  'fat-pagar': (f) => savePagarFatura(f)
});
Object.assign(INPUTS, {
  pagamento: () => pintarPagamento(),
  'fat-acertar': () => pintarAcertar(),
  'cartao-nome': () => { const f = $('#cartaoForm'); if (!f.dataset.escolhe) pintarPlaca(); },
  'banco-busca': (el) => { const q = norm(el.value); $$('.banco-op', $('#cartaoForm')).forEach((b) => { b.hidden = !!q && !b.dataset.nome.includes(q); }); },
  'pag-primeira': (el) => { el.dataset.mexeu = '1'; pintarPagamento(); },
  compra: () => pintarCompra()
});
CHANGES['compra-conta'] = () => pintarCompra();
CHANGES['fat-rec'] = (el) => { el.form.dataset.mexeu = '1'; };
