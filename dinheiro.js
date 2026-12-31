'use strict';
/* =====================================================================
   DINHEIRO — o mês em camadas, contas fixas com vencimento, onde o
   dinheiro foi, plano do próximo mês e leitura de fatura em PDF sem IA.
   Usa as funções e o estado do index.html (scripts no mesmo escopo).
   ===================================================================== */

/* ─── Dias ─────────────────────────────────────────────────────────── */
const isoDe = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const somaDias = (iso, n) => { const d = isoToDate(iso); d.setDate(d.getDate() + n); return isoDe(d); };
/** Segunda-feira da semana do dia. */
const segundaDe = (iso) => somaDias(iso, -((isoToDate(iso).getDay() + 6) % 7));
const semanaDe = (iso) => { const s = segundaDe(iso); return Array.from({ length: 7 }, (_, i) => somaDias(s, i)); };
const DIAS_CURTOS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
/** Dias com alguma coisa anotada: qualquer lançamento ou "não gastei nada". */
function diasAnotados() {
  const dias = new Set(data.diario);
  Object.values(data.db).forEach((l) => l.forEach((c) => c.transactions.forEach((t) => { if (t.date) dias.add(t.date); })));
  return dias;
}
/* ─── O mês em camadas ─────────────────────────────────────────────── */
function camadasDoMes(k) {
  const s = stats(k), f = monthForecast(k);
  const aPagar = f ? round2(f.fixas + f.recs + f.parcelas) : 0, deRec = idsDeRec(k);
  const fixasPagas = round2(sum(cats(k).filter((c) => c.tipo !== 'P' && !isNeutral(c.tipo)), (c) => (c.fixa ? txTotal(c) : deRec.size ? sum(c.transactions.filter((t) => deRec.has(t.id)), (t) => t.val) : 0)));
  const dia = round2(s.spent - fixasPagas - s.byTipo.P);
  const fixas = round2(fixasPagas + aPagar), guardado = round2(s.byTipo.P + guardadoNoMes(k)), renda = rendaDe(k);
  return { s, renda, aPagar, fixas, guardado, dia, livre: round2(renda - fixas - dia - guardado) };
}
function muroHTML(c) {
  const camada = (cls, act, nome, val) => `<button class="camada ${cls}" data-act="${act}" style="--peso:${Math.max(val, 1).toFixed(0)}"><span>${nome}</span><b>${money(val)}</b></button>`;
  const l = [];
  if (c.renda > 0 && c.livre < 0) l.push(camada('passou', 'ver-plano', 'Passou', -c.livre));
  else if (c.livre > 0) l.push(camada('l4', 'go-budget', 'Sobra', c.livre));
  if (c.guardado > 0) l.push(camada('l3', 'go-goals', 'Guardado', c.guardado));
  if (c.dia > 0) l.push(camada('l2', 'go-raiox', 'Dia a dia', c.dia));
  if (c.fixas > 0) l.push(camada('l1', 'go-todomes', 'Contas fixas', c.fixas));
  return l.length ? `<div class="muro">${l.join('')}</div>` : '';
}
/** A conta do mês: o que entrou e em que camadas foi parar. */
function openMes() {
  const k = ui.month, c = camadasDoMes(k);
  openModal({ id: 'mes', title: `A conta de ${esc(monthName(k).toLowerCase())}`, width: 440,
    body: `<button class="linha" data-act="open-income"><span class="nome">Entrou</span><span class="val forte">${money(c.s.renda)}</span>${icon('chev-r', 'i-sm')}</button>${c.renda > c.s.renda ? `<button class="linha previsto" data-act="go-todomes"><span class="nome">Ainda vai entrar</span><span class="val">${money(c.renda - c.s.renda)}</span>${icon('chev-r', 'i-sm')}</button>` : ''}
      ${muroHTML(c) || '<p class="hint" style="padding:16px 0">Ainda não saiu nada neste mês.</p>'}
      ${c.aPagar ? `<p class="hint" style="margin-top:12px">Nas contas fixas, ${money(c.aPagar)} ainda vão sair.</p>` : ''}` });
}

/* ─── Contas fixas: vencimento e pagamento ─────────────────────────── */
/** Dia em que a conta vence: o que a pessoa disse ou o do último pagamento. */
function diaVence(c, k) {
  if (c.dia) return c.dia;
  for (let i = 1; i <= 3; i++) {
    const a = findCatByName(shiftKey(k, -i), c.cat);
    if (a && a.dia) return a.dia;
    const t = a && a.transactions.filter((x) => x.date).sort((x, y) => y.date.localeCompare(x.date))[0];
    if (t) return +t.date.slice(8);
  }
  return 0;
}
/** Contas fixas do mês. Mês que ainda não foi planejado mostra as do último, só para ver. */
function contasFixas(k) {
  const previa = k > currentKey() && mesSemPlano(k), de = previa ? findSourceMonth(k) || k : k;
  return cats(de).filter((c) => c.fixa && c.tipo !== 'P' && !isNeutral(c.tipo)).map((c) => {
    const aqui = previa ? findCatByName(k, c.cat) : c, s = fixaSemRecs(c, k, aqui ? txTotal(aqui) : 0);
    if (!s) return null;
    const { pago, plan } = s, dia = diaVence(c, k);
    return {
      id: c.id, cat: c.cat, k, previa, pago, dia, plan,
      ok: !previa && (c.done || (plan != null ? pago >= plan - 0.004 : pago > 0)),
      falta: plan != null ? Math.max(round2(plan - pago), 0) : 0,
      vence: dia ? `${k}-${pad2(Math.min(dia, daysInKey(k)))}` : ''
    };
  }).filter(Boolean);
}
function contaFixaHTML(f, extra = '', comDia = false) {
  return `<div class="tarefa ${f.ok ? 'feita' : ''}"><button class="quadro" data-act="conta-pagar" data-id="${f.id}" data-k="${f.k}" aria-pressed="${f.ok}" ${f.previa ? 'disabled' : ''} aria-label="${f.ok ? 'Desmarcar' : 'Marcar como paga'}: ${esc(f.cat)}"><i>${icon('check')}</i></button>
    <button class="txt" ${f.previa ? 'disabled' : f.k !== ui.month ? `data-act="ag-dia" data-d="${f.vence}"` : `data-act="cat-tx" data-id="${f.id}"`}>${esc(f.cat)}${comDia && f.vence && !extra ? `<small>dia ${+f.vence.slice(8)}</small>` : ''}</button>
    <span class="lado ${extra ? 'atraso' : 'valor'}">${extra ? extra + ', ' : ''}${f.plan != null || f.pago ? money(f.ok ? f.pago || f.plan : f.falta) : 'pôr valor'}</span></div>`;
}
/** Marcou como paga: o gasto entra sozinho no mês. Desmarcou: ele sai. */
function pagarConta(id, dia, k = ui.month) {
  const c = findCat(k, id);
  if (!c) return;
  const f = contasFixas(k).find((x) => x.id === id), snap = snapshot();
  if (f && f.ok) {
    c.done = false; c.transactions = c.transactions.filter((t) => !t.pg);
    save(); renderAll();
    if (contasFixas(k).find((x) => x.id === id).ok) openCatTx(id);      // o pagamento foi lançado à mão: a pessoa decide o que apagar
    return;
  }
  if (c.plan == null) { openCatModal(id); return; }
  const falta = f ? f.falta : round2(c.plan - txTotal(c)), h = todayISO(), noMes = isISO(dia) && dia.slice(0, 7) === k && dia <= h;
  if (falta > 0) c.transactions.push({ id: newId(), desc: c.cat, val: falta, date: noMes ? dia : k !== currentKey() && f && f.vence ? f.vence : defaultDateFor(k), pg: true });
  c.done = true;
  save(); renderAll();
  undoToast(`${c.cat} paga: ${fmt(f ? f.plan : c.plan)}`, snap);
}

/* ─── Categorias mais usadas no dia a dia ──────────────────────────── */
const CATS_DIA = [['Restaurantes e delivery', 'D'], ['Mercado', 'N'], ['Transporte', 'N'], ['Compras', 'D'], ['Lazer', 'D']];
function catsDoDia() {
  const uso = new Map();
  [currentKey(), shiftKey(currentKey(), -1), shiftKey(currentKey(), -2)].forEach((k) => cats(k).forEach((c) => {
    if (c.fixa || c.tipo === 'P' || isNeutral(c.tipo) || !c.transactions.length) return;
    const e = uso.get(norm(c.cat)) || { nome: c.cat, n: 0 };
    e.n += c.transactions.length; uso.set(norm(c.cat), e);
  }));
  const nomes = [...uso.values()].sort((a, b) => b.n - a.n).map((e) => e.nome);
  CATS_DIA.forEach(([n]) => { if (!uso.has(norm(n))) nomes.push(n); });
  return nomes.slice(0, 5);
}

/* ─── Onde gastei: para onde o dinheiro foi ─────────────────────────────── */
/* Lojas e apps que aparecem com vários nomes na fatura */
const LUGARES = [
  [/\bi\s?food\b|\bifd\b/, 'iFood'], [/\b99\s*food\b/, '99Food'], [/\b99\s*(app|pop|taxi|tecnologia|corrida|moto)?\b(?![.,\d])/, '99'],
  [/\buber\W*(eats)\b/, 'Uber Eats'], [/\buber\b/, 'Uber'], [/\brappi\b/, 'Rappi'], [/\bze delivery\b/, 'Zé Delivery'], [/\bshopee\b/, 'Shopee'], [/\bshein\b/, 'Shein'],
  [/\bmercado\s?livre\b|\bmeli\b/, 'Mercado Livre'], [/\bamazon\b(?! prime)|\bamzn\b/, 'Amazon'], [/\bnetflix\b/, 'Netflix'], [/\bspotify\b/, 'Spotify'], [/\bgoogle\b/, 'Google'], [/\bapple\b/, 'Apple'],
  [/\bcoco bambu\b/, 'Coco Bambu'], [/\bmc\s?donald/, "McDonald's"], [/\bburger king\b|\bbk brasil\b/, 'Burger King']
];
function lugarDe(t) {
  const p = t.quem && pessoaById(t.quem);
  if (p) return { id: 'quem:' + p.id, nome: p.nome };
  const n = norm(t.desc).replace(/[*_]/g, ' ');
  for (const [re, nome] of LUGARES) if (re.test(n)) return { id: norm(nome), nome };
  const mk = merchantKey(t.desc || '');
  if (mk.length >= 3) return { id: mk, nome: mk.replace(/(^|\s)\S/g, (x) => x.toUpperCase()).replace(/ (D[aeo]s?|E|Em|N[ao]) /g, (x) => x.toLowerCase()) };
  return { id: 'cat:' + norm(t.cat), nome: t.cat, semNome: true };
}
/** Nome para mostrar: "IFD*IFOOD CLUB" vira iFood e "DROGARIA SAO JORGE" perde o grito. */
function nomeTx(t) {
  const p = nomeQuem(t);
  if (p) return p;
  const d = str(t.desc);
  if (!d) return t.cat;
  const n = norm(d).replace(/[*_]/g, ' ');
  if (d === d.toUpperCase() && /[A-Z]{3}/.test(d)) {
    for (const [re, nome] of LUGARES) if (re.test(n)) return nome;
    return d.toLowerCase().replace(/[*_]+/g, ' ').replace(/(^|\s)\S/g, (x) => x.toUpperCase()).replace(/ (D[aeo]s?|E|Em|N[ao]) /g, (x) => x.toLowerCase());
  }
  return d;
}
/** Soma o dia a dia do mês por lugar ou por categoria. */
function raioX(k, modo) {
  const m = new Map();
  let total = 0, fixas = 0;
  cats(k).forEach((c) => {
    if (c.tipo === 'P' || isNeutral(c.tipo)) return;
    if (c.fixa) { fixas += txTotal(c); return; }
    c.transactions.forEach((t) => {
      const l = modo === 'cat' ? { id: norm(c.cat), nome: c.cat } : lugarDe({ ...t, cat: c.cat });
      const e = m.get(l.id) || { ...l, val: 0, n: 0, tipo: c.tipo, txs: [] };
      e.val = round2(e.val + t.val); e.n++; e.txs.push({ ...t, catId: c.id, cat: c.cat, tipo: c.tipo });
      m.set(l.id, e); total += t.val;
    });
  });
  return { total: round2(total), fixas: round2(fixas), lista: [...m.values()].sort((a, b) => b.val - a.val) };
}
const lugarHTML = (e, max) => `<button class="lugar" data-act="rx-abrir" data-id="${esc(e.id)}"><span class="nome">${esc(e.nome)}</span><span class="val">${money(e.val)}</span><span class="bar"><span class="bar-fill" style="width:${((e.val / max) * 100).toFixed(1)}%"></span></span></button>`;
function viewRaioX() {
  const k = ui.month, mes = esc(monthName(k).toLowerCase()), modo = ui.rxModo || 'lugar', r = raioX(k, modo);
  if (!r.lista.length) {
    return `<section class="empty"><h3>Para onde foi o dinheiro de ${mes}?</h3><p>Cada gasto que você anota aparece aqui, por lugar e por categoria. Se preferir, traga a fatura do cartão e entra tudo de uma vez.</p><div class="actions"><button class="btn btn-primary" data-act="gastei">Anotar um gasto</button><button class="btn btn-secondary" data-act="open-import" data-tab="pdf">Trazer a fatura</button></div></section>`;
  }
  const seg = (v, l) => `<button type="button" data-act="rx-modo" data-value="${v}" aria-pressed="${modo === v}">${l}</button>`;
  const N = 6, resto = r.lista.length - N;
  return `<div class="abre"><div class="lbl">Dia a dia de ${mes}</div><div class="num">${money(r.total)}</div></div>
    <div class="toolbar"><div class="seg" role="group" aria-label="Agrupar gastos">${seg('lugar', 'Lugares')}${seg('cat', 'Categorias')}</div></div>
    <div>${r.lista.slice(0, ui.rxTudo ? 60 : N).map((e) => lugarHTML(e, r.lista[0].val)).join('')}</div>
    ${resto > 0 ? `<button class="link-btn" data-act="rx-tudo">${ui.rxTudo ? 'Ver menos' : `Ver mais ${resto}`}</button>` : ''}
    ${planoChamadaHTML(k)}`;
}
function abrirLugar(id) {
  const k = ui.month, modo = ui.rxModo || 'lugar', e = raioX(k, modo).lista.find((x) => x.id === id);
  if (!e) return;
  const antes = shiftKey(k, -1), ra = raioX(antes, modo), a = ra.lista.find((x) => x.id === id), d = a ? round2(e.val - a.val) : 0;
  const cmp = !ra.total ? '' : !a ? `Não apareceu em ${monthName(antes).toLowerCase()}` : Math.abs(d) < 1 ? `Igual a ${monthName(antes).toLowerCase()}` : `${fmt(Math.abs(d))} a ${d > 0 ? 'mais' : 'menos'} que em ${monthName(antes).toLowerCase()}`;
  openModal({ id: 'lugar', title: esc(e.nome), sub: cmp ? fixo(cmp) : '', width: 480,
    body: `<div class="duo" style="margin-bottom:10px"><div><span>${plural(e.n, 'compra', 'compras')}</span><b>${money(e.val)}</b></div><div><span>Cada uma</span><b>${money(e.val / e.n)}</b></div></div>
      ${sortTxRecent(e.txs).map((t) => txRowHTML(t, k, modo === 'lugar' ? { soDia: true } : { showDate: true })).join('')}` });
}

/* ─── Plano do próximo mês: quanto segurar para fechar no verde ─────── */
const CORTES = [0, 10, 20, 30, 50];
let cortes = null;      // { para: mês, base: mês olhado, pct: { categoria: % } }
/** Quanto a categoria costuma custar: o maior entre o mês olhado e a média dos 3 anteriores. */
function custoNormal(nome, k) {
  const ant = [1, 2, 3].map((i) => shiftKey(k, -i)).filter((m) => cats(m).length).map((m) => { const c = findCatByName(m, nome); return c ? gastoSolto(c, m) : 0; });
  const c = findCatByName(k, nome);
  return round2(Math.max(c ? gastoSolto(c, k) : 0, ant.length ? sum(ant) / ant.length : 0));
}
function planoDados(k) {
  const base = k >= currentKey() ? currentKey() : k, para = shiftKey(base, 1);
  const renda = rendaDe(para) || rendaDe(base) || (lastIncomeMonth(base) ? incomeTotal(lastIncomeMonth(base)) : 0);
  const fixas = round2(sum(cats(base).filter((c) => c.fixa && c.tipo !== 'P' && !isNeutral(c.tipo)), (c) => { const s = fixaSemRecs(c, base); return s ? Math.max(s.plan || 0, s.pago) : 0; })
    + sum(ocorrencias(para).filter((o) => !o.pulo && o.r.kind === 'out' && !isNeutral(o.r.tipo)), (o) => o.r.val) + sum(parcelasFuturas().filter((p) => p.k === para && !isNeutral(p.x.tipo)), (p) => p.val));
  const vistos = new Set(), vari = [];
  [base, shiftKey(base, -1), shiftKey(base, -2)].forEach((m) => cats(m).forEach((c) => {
    if (c.fixa || c.tipo === 'P' || isNeutral(c.tipo) || vistos.has(norm(c.cat))) return;
    vistos.add(norm(c.cat));
    const v = custoNormal(c.cat, base);
    if (v >= 5) vari.push({ cat: c.cat, tipo: c.tipo, val: v });
  }));
  // Desejos primeiro: é onde segurar dói menos
  vari.sort((a, b) => (a.tipo === 'N') - (b.tipo === 'N') || b.val - a.val);
  const metas = round2(sum(data.objetivos.map(goalMonthlyPlan).filter((p) => p && p.perMonth), (p) => p.perMonth));
  return { base, para, renda, fixas, vari, metas, semMudar: round2(renda - fixas - sum(vari, (v) => v.val)) };
}
/** Cortes sugeridos: começa nos desejos maiores e para quando fecha a conta. */
function sugerirCortes(p) {
  const pct = {};
  let falta = p.metas - p.semMudar;
  for (const v of p.vari) {
    if (falta <= 0) break;
    if (/saude|farmacia|remedio|medic|educa|faculdade|escola/.test(norm(v.cat))) continue;     // nisso o app não sugere cortar
    const c = CORTES.slice(1, v.tipo === 'N' ? 3 : 5).find((x) => (v.val * x) / 100 >= falta) || (v.tipo === 'N' ? 10 : 30);
    pct[norm(v.cat)] = c; falta -= (v.val * c) / 100;
  }
  return pct;
}
/** Lembra os cortes escolhidos; na primeira vez, sugere. */
function prepararCortes(p) {
  if (cortes && cortes.para === p.para) return;
  const feito = data.combinados[p.para], pct = {};
  if (feito) feito.forEach((c) => { const v = p.vari.find((x) => norm(x.cat) === norm(c.cat)); if (v) pct[norm(c.cat)] = CORTES.reduce((a, b) => (Math.abs(b - (1 - c.para / v.val) * 100) < Math.abs(a - (1 - c.para / v.val) * 100) ? b : a)); });
  cortes = { para: p.para, pct: feito ? pct : sugerirCortes(p) };
  // Aparecem as 6 maiores e qualquer outra que já tenha corte: nada é combinado escondido
  cortes.ver = new Set(p.vari.slice(0, 6).map((v) => norm(v.cat)).concat(Object.keys(cortes.pct)));
}
function planoChamadaHTML(k) {
  const p = planoDados(k);
  if (!p.vari.length) return '';
  const mes = esc(monthName(p.para).toLowerCase());
  const txt = !p.renda ? 'Primeiro diga quanto entra' : p.semMudar < 0 ? `Do jeito que está, faltam ${money(-p.semMudar)}` : `Do jeito que está, sobram ${money(p.semMudar)}`;
  return `<button class="chamada c1" data-act="ver-plano"><span>Onde segurar em ${mes}<small>${txt}</small></span>${icon('chev-r')}</button>`;
}
function planoCorpoHTML(p) {
  const segura = round2(sum(p.vari, (v) => (v.val * (cortes.pct[norm(v.cat)] || 0)) / 100)), fecha = round2(p.semMudar + segura);
  const linhas = p.vari.filter((v) => cortes.ver.has(norm(v.cat))).map((v) => {
    const c = cortes.pct[norm(v.cat)] || 0;
    return `<div class="plano-linha"><div class="nome">${esc(v.cat)}<span>${money(v.val)}${c ? ` ${icon('chev-r', 'i-xs')} <b>${money(limiteCom(v.val, c))}</b>` : ''}</span></div>
      <div class="plano-corte" role="group" aria-label="Quanto segurar em ${esc(v.cat)}">${CORTES.map((x) => `<button type="button" data-act="corte" data-cat="${esc(norm(v.cat))}" data-v="${x}" aria-pressed="${c === x}">${x ? '−' + x + '%' : 'Igual'}</button>`).join('')}</div></div>`;
  }).join('');
  const metas = !p.metas || fecha < 0 ? '' : fecha >= p.metas ? 'Dá para as suas metas do mês' : `Faltam ${money(p.metas - fecha)} para as suas metas do mês`;
  return `<div class="plano-res ${fecha < 0 ? 'c2' : 'c3'}"><span>${fecha < 0 ? 'Ainda faltam' : 'Vão sobrar'}</span><b>${money(Math.abs(fecha))}</b>${metas ? `<span>${metas}</span>` : ''}</div>${linhas}`;
}
const planoPe = (p) => `<button type="button" class="btn btn-primary" data-act="combinar" ${Object.values(cortes.pct).some(Boolean) || data.combinados[p.para] ? '' : 'disabled'}>${data.combinados[p.para] ? 'Salvar' : `Combinar para ${esc(monthName(p.para).toLowerCase())}`}</button>`;
function openPlano() {
  const p = planoDados(ui.month);
  if (!p.renda) { openIncome(); return; }
  if (!p.vari.length) { toast('Anote alguns gastos primeiro', 'info'); return; }
  prepararCortes(p);
  openModal({ id: 'plano', title: `Onde segurar em ${esc(monthName(p.para).toLowerCase())}`, width: 480, body: planoCorpoHTML(p), foot: planoPe(p) });
}
const limiteCom = (v, c) => Math.max(Math.round((v * (1 - c / 100)) / 5) * 5, 5);
function combinar() {
  const p = planoDados(ui.month), snap = snapshot(), feito = data.combinados[p.para] || [], mes = monthName(p.para).toLowerCase();
  const lista = p.vari.filter((v) => cortes.pct[norm(v.cat)]).map((v) => ({ cat: v.cat, tipo: v.tipo, de: v.val, para: limiteCom(v.val, cortes.pct[norm(v.cat)]) }));
  if (!lista.length && !feito.length) return;
  ensureMonthPlanned(p.para);
  // Saiu do combinado: o limite volta a ser o de antes, se a pessoa não mexeu nele depois
  feito.filter((f) => !lista.some((l) => norm(l.cat) === norm(f.cat))).forEach((f) => { const c = findCatByName(p.para, f.cat); if (c && c.plan === f.para) c.plan = f.antes === undefined ? null : f.antes; });
  lista.forEach((l) => {
    const ja = feito.find((f) => norm(f.cat) === norm(l.cat));
    let c = findCatByName(p.para, l.cat);
    if (!c) { c = { id: newId(), cat: l.cat, plan: null, banco: '', tipo: l.tipo, done: false, fixa: false, transactions: [] }; catsMut(p.para).push(c); }
    l.antes = ja && ja.antes !== undefined ? ja.antes : ja ? null : c.plan;
    c.plan = l.para;
  });
  if (lista.length) data.combinados[p.para] = lista.map(({ cat, de, para, antes }) => ({ cat, de, para, antes })); else delete data.combinados[p.para];
  save(); renderAll();
  closeModal('plano');
  undoToast(lista.length ? `Combinado para ${mes}` : `${mes[0].toUpperCase()}${mes.slice(1)} ficou sem combinado`, snap);
}
/** O limite desta categoria foi combinado em "Onde segurar"? Diz qual era antes. */
function combinadoFalado(k, c) {
  const x = (data.combinados[k] || []).find((y) => norm(y.cat) === norm(c.cat) && y.para === c.plan);
  return x ? `combinado${x.antes != null && x.antes !== x.para ? `, era ${money(x.antes)}` : ''}` : '';
}
/** Barra do limite. Quando passa, mostra o limite e, ao lado, o tanto que passou. */
function barraHTML(foi, max, bom) {
  const p = max > 0 ? (foi / max) * 100 : foi > 0 ? 101 : 0, passou = !bom && foi > max + 0.004;
  return passou ? `<span class="bar estourou" role="img" aria-label="${fmtPct(p)} do limite"><span class="bar-fill" style="width:${((max / foi) * 100).toFixed(1)}%"></span><span class="bar-fill over"></span></span>`
    : `<span class="bar" role="img" aria-label="${fmtPct(p)} do limite"><span class="bar-fill ${bom ? 'good' : p >= 80 ? 'warn' : ''}" style="width:${clamp(p, 0, 100).toFixed(1)}%"></span></span>`;
}
/** Linha com barra: quanto foi e qual é o limite. */
function limiteHTML({ nome, foi, max, act, bom, nota = '' }) {
  const passou = !bom && max != null && foi > max + 0.004;
  return `<button class="lugar lim" ${act}><span class="nome">${esc(nome)}${nota ? `<small>${nota}</small>` : ''}</span><span class="val ${passou ? 'neg' : ''}">${passou ? `passou <b>${money(foi - max)}</b>` : `<b>${money(foi)}</b>${max != null ? ` de ${money(max)}` : ''}`}</span>
    ${max != null ? barraHTML(foi, max, bom) : ''}</button>`;
}

/* ─── Fatura em PDF, lida no próprio aparelho ──────────────────────── */
const MES_ABREV = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
const RE_MES = '(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\\.?';
/**
 * Faturas com duas listas lado a lado: devolve onde cada coluna começa.
 * Só divide se houver datas alinhadas nas duas e valores dos dois lados do corte.
 */
function colunasDaPagina(pedacos) {
  const reData = new RegExp(`^\\s*\\d{1,2}\\s*(/\\s*\\d{1,2}\\b|(de\\s+)?${RE_MES})`, 'i'), reValor = /\d,\d{2}\s*[-−]?\s*$/;
  const xs = pedacos.filter((q) => reData.test(q.t)).map((q) => q.x).sort((a, b) => a - b);
  const grupos = [];
  xs.forEach((x) => { const g = grupos[grupos.length - 1]; if (g && x - g.fim < 12) { g.fim = x; g.n++; } else grupos.push({ ini: x, fim: x, n: 1 }); });
  const cols = [0];
  let ant = null;
  grupos.filter((g) => g.n >= 2).forEach((g) => {
    if (ant && pedacos.filter((q) => q.x > ant.ini && q.x < g.ini - 1 && reValor.test(q.t)).length >= 2 && pedacos.filter((q) => q.x > g.ini && reValor.test(q.t)).length >= 2) { cols.push(g.ini - 2); ant = g; }
    else if (!ant) ant = g;
  });
  return cols;
}
/** Linhas da página, juntando pedaços na mesma altura (mesmo fora de ordem no arquivo). */
async function linhasDoPdf(files, onStatus) {
  await loadScript(PDFJS_URL);
  const pdfjs = window.pdfjsLib;
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const linhas = [];
  for (let i = 0; i < files.length; i++) {
    if (onStatus) onStatus(`Lendo ${files[i].name}…`);
    let pdf;
    try { pdf = await pdfjs.getDocument({ data: new Uint8Array(await files[i].arrayBuffer()) }).promise; }
    catch (e) { throw new Error(e && e.name === 'PasswordException' ? `${files[i].name} tem senha. Abra no celular ou computador, salve uma cópia sem senha e tente de novo.` : `Não consegui abrir ${files[i].name}. O arquivo é mesmo um PDF?`); }
    for (let p = 1; p <= pdf.numPages; p++) {
      const tc = await (await pdf.getPage(p)).getTextContent();
      const pedacos = tc.items.filter((it) => it.str.trim()).map((it) => ({ x: it.transform[4], y: it.transform[5], w: it.width, t: it.str })).sort((a, b) => b.y - a.y || a.x - b.x);
      const cols = colunasDaPagina(pedacos);
      cols.forEach((x0, c) => {
        const x1 = c + 1 < cols.length ? cols[c + 1] : Infinity;
        linhas.push(null);                 // começo de coluna ou página
        let cur = null;
        pedacos.forEach((q) => { if (q.x < x0 || q.x >= x1) return; if (cur && Math.abs(cur.y - q.y) <= 3) cur.q.push(q); else { cur = { y: q.y, q: [q] }; linhas.push(cur); } });
      });
    }
  }
  return linhas.map((l) => {
    if (!l) return '\f';
    let out = '', fim = null;
    l.q.sort((a, b) => a.x - b.x).forEach((q) => { out += (fim !== null && q.x - fim > 1 ? ' ' : '') + q.t; fim = q.x + q.w; });
    return out.replace(/\s+/g, ' ').trim();
  }).filter(Boolean);
}
const temTexto = (linhas) => linhas.some((l) => l !== '\f');
/**
 * Lê as compras de uma fatura ou extrato: cada linha com data no começo e valor no fim.
 * Aceita "28 DEZ", "28/12", "28/12/2026" e "28 de dez. 2026", com parcela "3/10".
 */
function lerFatura(linhas) {
  const hoje = new Date(), txt = norm(linhas.join('\n').slice(0, 20000));
  // O vencimento diz o ano: compra de dezembro numa fatura de janeiro é do ano anterior
  let vAno = hoje.getFullYear(), vMes = hoje.getMonth() + 1;
  const v = txt.match(/venc\w*[^0-9]{0,40}(\d{1,2})[/. ](?:de )?(\d{1,2}|[a-z]{3,9})\.?[/. ]*(?:de )?(\d{4}|\d{2})?/);
  if (v) { const m = /^\d/.test(v[2]) ? +v[2] : MES_ABREV[v[2].slice(0, 3)]; if (m >= 1 && m <= 12) { vMes = m; if (v[3]) vAno = v[3].length === 2 ? 2000 + +v[3] : +v[3]; } }
  const anoDe = (m) => (m > vMes ? vAno - 1 : vAno);
  const DATA = `(?:(\\d{1,2})\\s*(?:de\\s+)?${RE_MES}(?:\\s*(?:de\\s+)?(20\\d{2}))?|(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?)`;
  const VALOR = '([-+−]?\\s*(?:r\\$\\s*)?[-−]?\\s*\\d{1,3}(?:\\.\\d{3})*,\\d{2}|[-+−]?\\s*(?:r\\$\\s*)?[-−]?\\s*\\d+,\\d{2})\\s*([-−]|d\\b|c\\b)?';
  const RE = new RegExp(`(?:^|\\s)${DATA}(?=\\s)(.+?)\\s${VALOR}(?=\\s|$)`, 'gi');
  const PULAR = /^(saldo|total|subtotal|limite|valor (total|minimo|da fatura)|fatura anterior|vencimento|resumo|proxim|encargos? (a|para) )|pagamento (recebido|em \d|efetuado|de fatura|on ?line|debito autom)|pagto|saldo (do dia|anterior|final|inicial|em)|lancamentos futuros/;
  const out = [];
  let futuras = false;
  const SO_VALOR = new RegExp(`^${DATA}\\s+${VALOR}$`, 'i'), solta = (l) => !!l && l !== '\f' && !/\d,\d{2}|r\$/i.test(l) && l.length < 60;
  linhas.forEach((linha, n) => {
    if (linha === '\f') { futuras = false; return; }
    // Nome comprido quebrado em duas linhas, com a data e o valor no meio
    if (SO_VALOR.test(linha) && solta(linhas[n - 1]) && /[a-z]{3}/i.test(linhas[n - 1])) {
      const p = linha.match(/^(\S+(?:\s+(?:de\s+)?[a-zç]{3,}\.?(?:\s+(?:de\s+)?20\d{2})?)?)\s+(.+)$/i);
      if (p) linha = `${p[1]} ${linhas[n - 1]} ${/^\d{1,2}\/\d{1,2}$/.test(linhas[n + 1] || '') ? linhas[n + 1] + ' ' : ''}${p[2]}`;
    }
    const nl = norm(linha);
    if (/(compras parceladas|parcelas?|lancamentos).{0,12}(proximas faturas|futur)/.test(nl)) futuras = true;       // fatura que lista o que ainda vai vir
    else if (/^(lancamentos|transacoes|compras)\b.{0,30}(atuais|nacionais|do mes|de \d|: ?)/.test(nl)) futuras = false;
    if (futuras) return;
    RE.lastIndex = 0;
    let m;
    while ((m = RE.exec(linha))) {
      const dia = +(m[1] || m[4]), mes = m[2] ? MES_ABREV[norm(m[2]).slice(0, 3)] : +m[5];
      if (!(dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12)) continue;
      const anoTxt = m[3] || m[6];
      const ano = anoTxt ? (anoTxt.length === 2 ? 2000 + +anoTxt : +anoTxt) : anoDe(mes);
      // "02/12 05/12 LOJA": duas datas seguidas, vale a que está colada na compra
      if (/^\s*\d{1,2}\/\d{1,2}\s+\D/.test(m[7])) { RE.lastIndex = m.index + m[0].indexOf(m[7]); continue; }
      const val = parseNumberBR(m[8].replace(/r\$/i, '').replace(/[−]/g, '-').replace(/\s/g, ''));
      if (!isFinite(val) || !val) continue;
      const negativo = val < 0 || /^[-−]$/.test(m[9] || '');
      let desc = m[7].replace(/r\$\s*$/i, '').replace(/^\s*(?:final\s+|[•·*x.\s]{2,})\d{4}\s+/i, '').replace(/^\s*[-–—•·*.]*\s*/, '').replace(/^\d{2}:\d{2}\s+/, '').replace(/[\s-]+$/, '').trim();
      let parc = '';
      const pm = desc.match(/(?:^|\s|-|\()(?:parc(?:ela)?\.?\s*)?(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\)?\s*$/i);
      if (pm && +pm[2] >= 2 && +pm[1] >= 1 && +pm[1] <= +pm[2]) { parc = `${+pm[1]}/${+pm[2]}`; desc = desc.slice(0, pm.index).replace(/[\s(-]+$/, '').replace(/\s*[-–]?\s*parcela$/i, ''); }
      const nd = norm(desc);
      if (desc.length < 2 || !/[a-z]/i.test(desc) || PULAR.test(nd)) continue;
      const it = { kind: 'out', desc, val: Math.abs(val), date: `${ano}-${pad2(mes)}-${pad2(dia)}`, sinal: negativo ? -1 : 1, marca: norm(m[9] || '') };
      if (parc) it.parc = parc;
      out.push(it);
    }
  });
  // Parcelas das próximas faturas repetem a mesma compra com número maior: fica só a deste mês
  const menor = {};
  const chave = (i) => `${i.date}|${norm(i.desc)}|${i.parc.split('/')[1]}|${i.val}`;
  out.forEach((i) => { if (i.parc) menor[chave(i)] = Math.min(menor[chave(i)] || 99, +i.parc.split('/')[0]); });
  for (let n = out.length - 1; n >= 0; n--) if (out[n].parc && +out[n].parc.split('/')[0] > menor[chave(out[n])]) out.splice(n, 1);
  // Parcela aparece com a data da compra lá atrás: traz para o período desta fatura
  const ultima = out.reduce((a, i) => (i.date > a ? i.date : a), '');
  const desde = v ? somaDias(`${vAno}-${pad2(vMes)}-${pad2(Math.min(+v[1] || 1, 28))}`, -40) : ultima ? somaDias(ultima, -31) : '';
  out.forEach((i) => {
    for (let n = 0; i.parc && !i.parc.startsWith('1/') && i.date < desde && n < 60; n++) { const k = shiftKey(i.date.slice(0, 7), 1); i.date = `${k}-${pad2(Math.min(+i.date.slice(8), daysInKey(k)))}`; }
  });
  // Fatura: compras positivas e estornos negativos. Extrato: o contrário (ou letras D/C).
  const negs = out.filter((i) => i.sinal < 0).length, letras = out.some((i) => i.marca === 'c' || i.marca === 'd');
  const extrato = letras || negs > out.length / 2 || (negs > 0 && /\bextrato\b/.test(txt) && !/fatura/.test(txt));
  out.forEach((i) => {
    const entrou = letras && i.marca ? i.marca === 'c' : extrato ? i.sinal > 0 : i.sinal < 0;
    if (entrou) { i.kind = 'in'; if (!extrato) i.cat = 'Reembolso'; } else if (v && !extrato) i.fat = `${vAno}-${pad2(vMes)}`;      // o PDF diz de que fatura é
    delete i.sinal; delete i.marca;
  });
  return out;
}

/** Total que a própria fatura informa, para conferir com o que foi lido (0 = não achou). */
function totalDaFatura(linhas) {
  const n = norm(linhas.join(' ').slice(0, 30000));
  const m = n.match(/(?:total (?:da|desta|dessa|de sua) (?:sua )?fatura(?: atual)?|total a pagar|valor (?:total )?d[ae] (?:sua )?fatura|fatura de [a-z]+, no valor de|valor total)\D{0,30}?r?\$?\s*(\d{1,3}(?:\.\d{3})*,\d{2})/);
  return m ? parseNumberBR(m[1]) : 0;
}
/** Lê cada PDF por vez (cada fatura tem seu vencimento e seu total). */
async function lerFaturasPdf(files, onStatus) {
  const items = [];
  let total = 0, semTexto = 0;
  for (const f of files) {
    const linhas = await linhasDoPdf([f], onStatus);
    if (!temTexto(linhas)) semTexto++;
    const l = lerFatura(linhas);
    if (l.length) { items.push(...l); const t = totalDaFatura(linhas); total = t && total !== null ? round2(total + t) : null; }
  }
  if (semTexto === files.length) throw new Error('Esse PDF não tem texto, parece foto ou escaneado. Tente o arquivo OFX ou CSV do banco.');
  if (!items.length) throw new Error('Não reconheci as compras desse PDF. Tente o arquivo OFX ou CSV do banco, ou a leitura com IA em Configurações.');
  return { items, total: total || 0 };
}
/** Aviso na revisão: o que foi lido bate com o total da fatura? */
function conferenciaFaturaHTML() {
  if (imp.tab !== 'pdf' || !imp.totalPdf) return '';
  const lido = round2(sum(imp.items.filter((i) => i.kind === 'out'), (i) => i.val) - sum(imp.items.filter((i) => i.kind === 'in'), (i) => i.val));
  if (Math.abs(lido - imp.totalPdf) < 0.02) return `<div class="notice">${icon('check')}<div>Bate com o total da fatura: <b>${money(lido)}</b></div></div>`;
  return `<div class="notice">${icon('info')}<div>A fatura diz <b>${money(imp.totalPdf)}</b>, mas a lista soma <b>${money(lido)}</b>. Veja se faltou alguma compra.</div></div>`;
}

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  'go-raiox': () => { closeAllModals(); go('raiox'); },
  'ver-mes': () => openMes(),
  'ver-plano': () => { closeAllModals(); openPlano(); },
  'rx-modo': (el) => { ui.rxModo = el.dataset.value; ui.rxTudo = false; renderView(); },
  'rx-tudo': () => { ui.rxTudo = !ui.rxTudo; renderView(); },
  'rx-abrir': (el) => { if (ui.view === 'home') ui.rxModo = 'lugar'; abrirLugar(el.dataset.id); },
  corte: (el) => {
    cortes.pct[el.dataset.cat] = +el.dataset.v;
    const p = planoDados(ui.month), corpo = $('#m-plano .modal-body'), topo = corpo.scrollTop;
    corpo.innerHTML = planoCorpoHTML(p); corpo.scrollTop = topo; $('#m-plano .modal-foot').innerHTML = planoPe(p);
    const b = $(`[data-act="corte"][data-cat="${CSS.escape(el.dataset.cat)}"][data-v="${el.dataset.v}"]`); if (b) b.focus({ preventScroll: true });
  },
  combinar: () => combinar(),
  'conta-pagar': (el) => pagarConta(idOf(el), ui.view === 'home' ? ui.dia : '', el.dataset.k)
});
