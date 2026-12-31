'use strict';
/* =====================================================================
   DINHEIRO — tela Hoje (camadas do mês e registro do dia), raio-x dos
   gastos, plano do próximo mês e leitura de fatura em PDF sem IA.
   Usa as funções e o estado do index.html (scripts no mesmo escopo).
   ===================================================================== */

/* ─── Dias ─────────────────────────────────────────────────────────── */
const isoDe = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const somaDias = (iso, n) => { const d = isoToDate(iso); d.setDate(d.getDate() + n); return isoDe(d); };
/** Segunda-feira da semana do dia. */
const segundaDe = (iso) => somaDias(iso, -((isoToDate(iso).getDay() + 6) % 7));
const semanaDe = (iso) => { const s = segundaDe(iso); return Array.from({ length: 7 }, (_, i) => somaDias(s, i)); };
const DIAS_CURTOS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const valorCurto = (v) => (v >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : String(Math.round(v)));

/** Gasto do dia a dia por data (sem contas fixas, poupança e transferências). */
function gastosPorDia(de, ate) {
  const out = {};
  Object.keys(data.db).forEach((k) => cats(k).forEach((c) => {
    if (c.fixa || c.tipo === 'P' || isNeutral(c.tipo)) return;
    c.transactions.forEach((t) => { if (t.date >= de && t.date <= ate) out[t.date] = round2((out[t.date] || 0) + t.val); });
  }));
  return out;
}
/** Dias com alguma coisa anotada: qualquer lançamento ou "não gastei nada". */
function diasAnotados() {
  const dias = new Set(data.diario);
  Object.values(data.db).forEach((l) => l.forEach((c) => c.transactions.forEach((t) => { if (t.date) dias.add(t.date); })));
  return dias;
}
/** Quantos dias seguidos com registro (hoje ainda em aberto não quebra a sequência). */
function sequenciaDias() {
  const dias = diasAnotados();
  let d = todayISO(), n = 0;
  if (!dias.has(d)) d = somaDias(d, -1);
  while (dias.has(d) && n < 1000) { n++; d = somaDias(d, -1); }
  return n;
}

/* ─── O mês em camadas ─────────────────────────────────────────────── */
function camadasDoMes(k) {
  const s = stats(k), f = monthForecast(k);
  const aPagar = f ? round2(f.fixas + f.parcelas) : 0;
  const fixasPagas = round2(sum(cats(k).filter((c) => c.fixa && c.tipo !== 'P' && !isNeutral(c.tipo)), txTotal));
  const guardado = s.byTipo.P;
  const dia = round2(s.spent - fixasPagas - guardado);
  const fixas = round2(fixasPagas + aPagar);
  return { s, aPagar, fixas, guardado, dia, livre: round2(s.renda - fixas - dia - guardado) };
}
function muroHTML(c) {
  const passou = c.s.renda > 0 && c.livre < 0 ? -c.livre : 0;
  const camada = (cls, act, nome, sub, val) => `<button class="camada ${cls}" data-act="${act}" style="--peso:${Math.max(val, 1).toFixed(0)}"><span>${nome}${sub ? `<small>${sub}</small>` : ''}</span><b>${money(val)}</b></button>`;
  const l = [];
  if (passou) l.push(camada('passou', 'ver-plano', 'Passou do que entrou', '', passou));
  else if (c.livre > 0) l.push(camada('l4', 'go-budget', 'Livre', '', c.livre));
  if (c.guardado > 0) l.push(camada('l3', 'go-goals', 'Guardado', '', c.guardado));
  if (c.dia > 0) l.push(camada('l2', 'go-raiox', 'Dia a dia', '', c.dia));
  if (c.fixas > 0) l.push(camada('l1', 'go-budget', 'Contas fixas', c.aPagar > 0 ? `${money(c.aPagar)} ainda vão sair` : '', c.fixas));
  if (!l.length) return `<div class="muro"><button class="camada vazia" data-act="open-income">Cada real que entra e sai vira uma camada aqui</button></div>`;
  return `<div class="muro">${l.join('')}</div>`;
}
function aberturaHTML(k) {
  const c = camadasDoMes(k), s = c.s, atual = k === currentKey(), futuro = k > currentKey();
  const nome = fbUser && fbUser.displayName ? fbUser.displayName.trim().split(/\s+/)[0] : '';
  const h = new Date().getHours();
  const oi = atual ? `${h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}${nome ? ', ' + esc(nome) : ''}` : monthLabel(k);
  let pre, val, sub, acao = '';
  if (!s.renda) {
    pre = futuro ? 'Já previstos' : 'Já saíram'; val = futuro ? c.fixas + c.dia : s.spent;
    sub = `Diga quanto entra em ${monthName(k).toLowerCase()} para ver quanto você pode gastar por dia.`;
    acao = `<button class="btn btn-primary" data-act="open-income">${icon('plus')}Cadastrar o que entra</button>`;
  } else if (c.livre < 0) {
    pre = 'Passou do que entrou'; val = -c.livre;
    sub = `Entraram ${money(s.renda)} e ${atual || futuro ? 'a conta já chega a' : 'saíram'} ${money(s.renda - c.livre)}.`;
    acao = `<button class="btn btn-primary" data-act="ver-plano">Montar um plano para voltar ao verde</button>`;
  } else {
    val = c.livre;
    if (atual) {
      const falta = daysInKey(k) - new Date().getDate() + 1;
      pre = 'Você ainda tem';
      sub = falta > 1 ? `Dá <b>${money(c.livre / falta)} por dia</b> até o dia ${daysInKey(k)}${c.aPagar ? ', já separando as contas fixas que faltam pagar' : ''}.` : `Hoje é o último dia de ${monthName(k).toLowerCase()}.`;
    } else { pre = futuro ? 'Devem sobrar' : 'Sobraram'; sub = `Entraram ${money(s.renda)} em ${monthName(k).toLowerCase()}.`; if (futuro) sub = `Contando ${money(s.renda)} de entradas.`; }
  }
  return `<section class="abre no-fundo"><div class="abre-txt">
      <p class="abre-oi">${oi}</p>
      <p class="abre-num"><span class="pre">${pre}</span>${money(val)}</p>
      <p class="abre-sub">${sub}</p>
      ${acao ? `<div class="abre-acoes no-fundo">${acao}</div>` : ''}
    </div>${muroHTML(c)}</section>`;
}

/* ─── Quanto saiu hoje? ────────────────────────────────────────────── */
let diaCat = '';     // categoria escolhida no toque (vazia = adivinhar pela descrição)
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
function diaChipsHTML(desc) {
  const g = !diaCat && str(desc).length >= 2 ? guessCategory(desc) : null;
  const sel = diaCat || (g ? g.cat : '');
  const nomes = catsDoDia();
  if (sel && !nomes.some((n) => norm(n) === norm(sel))) nomes.unshift(sel);
  return nomes.map((n) => `<button type="button" class="chip" data-act="dia-cat" data-name="${esc(n)}" aria-pressed="${norm(n) === norm(sel)}">${esc(n)}</button>`).join('');
}
function diaHTML() {
  const hoje = todayISO(), dias = semanaDe(hoje), g = gastosPorDia(dias[0], dias[6]);
  const anotados = diasAnotados();
  const max = Math.max(...dias.map((d) => g[d] || 0), 1);
  const cols = dias.map((d, i) => {
    const v = g[d] || 0, futuro = d > hoje, zero = data.diario.includes(d), vazio = !futuro && !v && !anotados.has(d);
    const nome = `${DIAS_CURTOS[i]}, ${fmtDateShort(d)}: ${v ? fmt(v) : zero ? 'não gastei nada' : futuro ? 'ainda não chegou' : vazio ? 'nada anotado' : 'só contas fixas'}`;
    return `<button type="button" class="d ${futuro ? 'futuro' : ''} ${vazio ? 'vazio' : ''} ${d === hoje ? 'hoje' : ''}" data-act="dia-abrir" data-d="${d}" ${futuro ? 'disabled' : ''} title="${esc(nome)}" aria-label="${esc(nome)}">
      <span class="col">${v ? `<em class="money">${valorCurto(v)}</em>` : zero ? icon('check', 'i-sm') : ''}<i style="height:${v ? Math.max(Math.round((v / max) * 76), 5) : 0}px"></i></span><span class="rot">${DIAS_CURTOS[i]}</span></button>`;
  }).join('');
  const seq = sequenciaDias(), total = sum(dias, (d) => g[d] || 0), feito = data.diario.includes(hoje), gastouHoje = g[hoje] || 0;
  return `<section class="bloco c2 dia section">
    <form class="dia-form" data-form="dia" autocomplete="off" novalidate>
      <h2>${gastouHoje ? `Hoje já saíram ${money(gastouHoje)}. Teve mais?` : 'Quanto saiu hoje?'}</h2>
      <label class="dia-val"><span>R$</span><input name="val" inputmode="decimal" placeholder="0,00" aria-label="Valor gasto hoje" enterkeyhint="next"></label>
      <div class="dia-que"><input name="desc" maxlength="120" placeholder="Com o quê? Ex.: almoço, 99" aria-label="Com o que foi" data-input="dia-desc" enterkeyhint="done"><button class="btn btn-primary" type="submit">Anotar</button></div>
      <div class="chips" id="diaChips">${diaChipsHTML('')}</div>
    </form>
    <div>
      <div class="semana-leg"><span>Dia a dia desta semana</span><b>${money(total)}</b></div>
      <div class="semana">${cols}</div>
      <div class="dia-pe" style="margin-top:12px"><span>${seq > 1 ? `<b>${seq} dias seguidos</b> anotando` : seq === 1 ? 'Primeiro dia anotado. Amanhã tem mais.' : 'Anote hoje e comece uma sequência'}</span>
        ${gastouHoje ? '' : `<button type="button" class="btn btn-secondary btn-sm" data-act="dia-zero" aria-pressed="${feito}">${feito ? 'Desfazer: dia sem gasto' : 'Hoje não gastei nada'}</button>`}</div>
    </div></section>`;
}
function saveDia(f) {
  const val = parseMoney(f.val.value);
  if (!(val > 0)) { const box = f.val.closest('.dia-val'); box.classList.add('invalid'); f.val.focus(); f.val.addEventListener('input', () => box.classList.remove('invalid'), { once: true }); toast('Digite quanto saiu', 'error'); return; }
  const k = currentKey(), desc = str(f.desc.value);
  const g = desc ? guessCategory(desc) : null;
  const nome = diaCat || (g ? g.cat : 'Dia a dia');
  let c = findCatByName(k, nome);
  if (!c) {
    const known = knownCategories().find((x) => norm(x.name) === norm(nome));
    const pronto = CATS_DIA.find(([n]) => norm(n) === norm(nome));
    c = { id: newId(), cat: nome, plan: null, banco: '', tipo: (known && known.tipo) || (g && !diaCat && g.tipo) || (pronto ? pronto[1] : inferTipo(nome) || 'D'), done: false, fixa: false, transactions: [] };
    catsMut(k).push(c);
  }
  const snap = snapshot();
  c.transactions.push({ id: newId(), desc, val, date: todayISO() });
  data.diario = data.diario.filter((d) => d !== todayISO());
  diaCat = '';
  save(); renderAll();
  const m = camadasDoMes(k), falta = daysInKey(k) - new Date().getDate() + 1, sp = txTotal(c);
  let msg = `${fmt(val)} em ${c.cat}.`;
  if (c.plan != null && c.tipo !== 'P' && sp > c.plan) msg += ` O limite da categoria estourou em ${fmt(sp - c.plan)}.`;
  else if (c.plan > 0 && c.tipo !== 'P') msg += ` Restam ${fmt(c.plan - sp)} do limite.`;
  else if (m.s.renda && m.livre > 0) msg += ` Você ainda tem ${fmt(m.livre)}${falta > 1 ? `, ou ${fmt(m.livre / falta)} por dia` : ''}.`;
  toast(msg, c.plan != null && sp > c.plan ? 'warn' : 'success', { label: 'Desfazer', fn: () => { data = deserialize(JSON.parse(snap)); const cc = findCatByName(k, nome); if (cc && !cc.transactions.length && cc.plan == null) data.db[k] = cats(k).filter((x) => x !== cc); save(); renderAll(); } });
}

/* ─── Raio-x: para onde o dinheiro foi ─────────────────────────────── */
/* Lojas e apps que aparecem com vários nomes na fatura */
const LUGARES = [
  [/\bi\s?food\b|\bifd\b/, 'iFood'], [/\b99\s*food\b/, '99Food'], [/\b99\s*(app|pop|taxi|tecnologia|corrida|moto)?\b(?![.,\d])/, '99'],
  [/\buber\W*(eats)\b/, 'Uber Eats'], [/\buber\b/, 'Uber'], [/\brappi\b/, 'Rappi'], [/\bze delivery\b/, 'Zé Delivery'], [/\bshopee\b/, 'Shopee'], [/\bshein\b/, 'Shein'],
  [/\bmercado\s?livre\b|\bmeli\b/, 'Mercado Livre'], [/\bamazon\b(?! prime)|\bamzn\b/, 'Amazon'], [/\bnetflix\b/, 'Netflix'], [/\bspotify\b/, 'Spotify'], [/\bgoogle\b/, 'Google'], [/\bapple\b/, 'Apple'],
  [/\bcoco bambu\b/, 'Coco Bambu'], [/\bmc\s?donald/, "McDonald's"], [/\bburger king\b|\bbk brasil\b/, 'Burger King']
];
function lugarDe(t) {
  const n = norm(t.desc).replace(/[*_]/g, ' ');
  for (const [re, nome] of LUGARES) if (re.test(n)) return { id: norm(nome), nome };
  const mk = merchantKey(t.desc || '');
  if (mk.length >= 3) return { id: mk, nome: mk.replace(/(^|\s)\S/g, (x) => x.toUpperCase()).replace(/ (D[aeo]s?|E|Em|N[ao]) /g, (x) => x.toLowerCase()) };
  return { id: 'cat:' + norm(t.cat), nome: t.cat, semNome: true };
}
/** Soma o dia a dia do mês por lugar ou por categoria. */
function raioX(k, modo) {
  const m = new Map();
  let total = 0, fixas = 0;
  cats(k).forEach((c) => {
    if (c.tipo === 'P' || isNeutral(c.tipo)) return;
    if (c.fixa) { fixas += txTotal(c); return; }
    c.transactions.forEach((t) => {
      const l = modo === 'cat' ? { id: norm(c.cat), nome: c.cat } : lugarDe({ desc: t.desc, cat: c.cat });
      const e = m.get(l.id) || { ...l, val: 0, n: 0, tipo: c.tipo, txs: [] };
      e.val = round2(e.val + t.val); e.n++; e.txs.push({ ...t, catId: c.id, cat: c.cat, tipo: c.tipo });
      m.set(l.id, e); total += t.val;
    });
  });
  return { total: round2(total), fixas: round2(fixas), lista: [...m.values()].sort((a, b) => b.val - a.val) };
}
function viewRaioX() {
  const k = ui.month, modo = ui.rxModo || 'lugar', r = raioX(k, modo);
  const antes = shiftKey(k, -1), ra = raioX(antes, modo), temAntes = ra.total > 0;
  if (!r.lista.length) {
    return `<section class="card empty"><h3>Ainda não dá para ver nada em ${esc(monthName(k).toLowerCase())}</h3><p>Anote seus gastos ou jogue a fatura do cartão aqui. O app soma tudo por lugar e mostra onde está pesando.</p><div class="actions"><button class="btn btn-primary" data-act="open-import" data-tab="pdf">${icon('upload')}Importar a fatura</button><button class="btn btn-secondary" data-act="quick">Anotar um gasto</button></div></section>${planoHTML(k)}`;
  }
  const top = r.lista[0], max = top.val;
  const ant = (id) => { const e = ra.lista.find((x) => x.id === id); return e ? e.val : 0; };
  const atual = k === currentKey(), dAnt = ant(top.id);
  const manchete = `<h2 class="manchete">${esc(top.nome)} levou ${money(top.val)} ${atual ? 'até agora' : 'em ' + monthName(k).toLowerCase()}
    <small>É ${fmtPct((top.val / r.total) * 100)} do seu dia a dia${top.n > 1 ? `: ${top.n} compras de ${money(top.val / top.n)} em média` : ''}.${temAntes ? (dAnt ? ` Em ${monthName(antes).toLowerCase()} foram ${money(dAnt)}.` : ` Em ${monthName(antes).toLowerCase()} não apareceu.`) : ''}</small></h2>`;
  const seg = (v, l) => `<button type="button" data-act="rx-modo" data-value="${v}" aria-pressed="${modo === v}">${l}</button>`;
  const linhas = r.lista.slice(0, ui.rxTudo ? 60 : 8).map((e) => {
    const a = ant(e.id), d = e.val - a;
    const cmp = !temAntes ? '' : !a ? `<span>novo neste mês</span>` : Math.abs(d) < 1 ? `<span>igual a ${esc(monthShortName(antes).toLowerCase())}</span>` : `<span class="${d > 0 ? 'subiu' : 'caiu'}">${money(Math.abs(d))} a ${d > 0 ? 'mais' : 'menos'} que ${esc(monthShortName(antes).toLowerCase())}</span>`;
    return `<div class="lugar"><button class="rank-item" data-act="rx-abrir" data-id="${esc(e.id)}" style="display:block"><span class="lugar-top"><span class="lugar-nome">${esc(e.nome)}</span><span class="lugar-val">${money(e.val)}</span>
      <span class="lugar-meta"><span>${plural(e.n, 'compra', 'compras')}${e.n > 1 ? `, <b>${money(e.val / e.n)}</b> cada` : ''}, ${fmtPct((e.val / r.total) * 100)} do total</span>${cmp}</span></span>
      <span class="bar" style="display:block"><span class="bar-fill ${bucketOf(e.tipo)}" style="display:block;width:${(e.val / max) * 100}%"></span></span></button></div>`;
  }).join('');
  const resto = r.lista.length - 8;
  return `${manchete}
    <div class="toolbar" style="margin-top:0"><div class="seg" role="group" aria-label="Agrupar gastos">${seg('lugar', 'Por lugar')}${seg('cat', 'Por categoria')}</div></div>
    <div class="grid-2" style="align-items:start">
      <section class="card card-pad"><div class="card-head"><div><div class="card-title">Dia a dia: ${money(r.total)}</div><div class="card-sub">${r.fixas ? `Contas fixas (${money(r.fixas)}) ficam fora desta lista.` : 'Marque aluguel, internet e afins como fixas no orçamento para tirar daqui.'}</div></div></div>
        ${linhas}
        ${resto > 0 ? `<button class="btn btn-secondary btn-block" style="margin-top:14px" data-act="rx-tudo">${ui.rxTudo ? 'Mostrar menos' : `Ver mais ${resto}`}</button>` : ''}
        <div class="chips" style="margin-top:16px;font-size:14px;color:var(--text-2)">${['N', 'D'].map((b) => `<span style="display:inline-flex;gap:6px;align-items:center;margin-right:8px"><i class="dot dot-${b}"></i>${TIPOS[b].label}</span>`).join('')}<span style="display:inline-flex;gap:6px;align-items:center"><i class="dot dot-O"></i>Sem tipo</span></div>
      </section>
      ${planoHTML(k)}
    </div>`;
}
function abrirLugar(id) {
  const e = raioX(ui.month, ui.rxModo || 'lugar').lista.find((x) => x.id === id);
  if (!e) return;
  openModal({ id: 'lugar', title: esc(e.nome), sub: `${plural(e.n, 'compra', 'compras')} somando ${fmt(e.val)} em ${monthName(ui.month).toLowerCase()}`, width: 520,
    body: sortTxRecent(e.txs).map((t) => txRowHTML(t, ui.month, { showDate: true })).join('') });
}

/* ─── Plano do próximo mês: quanto segurar para fechar no verde ─────── */
const CORTES = [0, 10, 20, 30, 50];
let cortes = null;      // { para: mês, base: mês olhado, pct: { categoria: % } }
/** Quanto a categoria costuma custar: o maior entre o mês olhado e a média dos 3 anteriores. */
function custoNormal(nome, k) {
  const ant = [1, 2, 3].map((i) => shiftKey(k, -i)).filter((m) => cats(m).length).map((m) => { const c = findCatByName(m, nome); return c ? txTotal(c) : 0; });
  const c = findCatByName(k, nome);
  return round2(Math.max(c ? txTotal(c) : 0, ant.length ? sum(ant) / ant.length : 0));
}
function planoDados(k) {
  const base = k >= currentKey() ? currentKey() : k, para = shiftKey(base, 1);
  const renda = incomeTotal(para) || incomeTotal(base) || (lastIncomeMonth(base) ? incomeTotal(lastIncomeMonth(base)) : 0);
  const fixas = round2(sum(cats(base).filter((c) => c.fixa && c.tipo !== 'P' && !isNeutral(c.tipo)), (c) => Math.max(c.plan || 0, txTotal(c))));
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
function planoHTML(k) {
  const p = planoDados(k);
  if (!p.vari.length || !p.renda) {
    return p.vari.length ? `<section class="bloco bloco-pad c1" id="plano"><div class="card-title">Quanto segurar no próximo mês</div><p style="margin:8px 0 16px">Diga quanto entra por mês e o app calcula onde segurar para fechar no verde.</p><button class="btn btn-primary" data-act="open-income">Cadastrar o que entra</button></section>` : '';
  }
  if (!cortes || cortes.para !== p.para) {
    const feito = data.combinados[p.para];
    const pct = {};
    if (feito) feito.forEach((c) => { const v = p.vari.find((x) => norm(x.cat) === norm(c.cat)); if (v) pct[norm(c.cat)] = CORTES.reduce((a, b) => (Math.abs(b - (1 - c.para / v.val) * 100) < Math.abs(a - (1 - c.para / v.val) * 100) ? b : a)); });
    cortes = { para: p.para, pct: feito ? pct : sugerirCortes(p) };
  }
  const mes = monthName(p.para).toLowerCase();
  const segura = round2(sum(p.vari, (v) => (v.val * (cortes.pct[norm(v.cat)] || 0)) / 100));
  const fecha = round2(p.semMudar + segura);
  const linhas = p.vari.slice(0, 6).map((v) => {
    const c = cortes.pct[norm(v.cat)] || 0;
    return `<div class="plano-linha"><div class="nome">${esc(v.cat)}<small>${c ? `de ${money(v.val)} para no máximo ${money(limiteCom(v.val, c))}` : `costuma dar ${money(v.val)}`}</small></div>
      <div class="plano-corte" role="group" aria-label="Quanto segurar em ${esc(v.cat)}">${CORTES.map((x) => `<button type="button" data-act="corte" data-cat="${esc(norm(v.cat))}" data-v="${x}" aria-pressed="${c === x}">${x ? '−' + x + '%' : 'Igual'}</button>`).join('')}</div></div>`;
  }).join('');
  const intro = p.semMudar < 0 ? `Do jeito que está, ${mes} fecha <b>${money(-p.semMudar)} no vermelho</b>. Escolha onde segurar.`
    : p.metas > p.semMudar ? `Do jeito que está, sobram ${money(p.semMudar)} em ${mes}, e suas metas pedem ${money(p.metas)}. Escolha onde segurar.`
    : `Do jeito que está, ${mes} fecha com ${money(p.semMudar)} sobrando. Quer que sobre mais?`;
  const metaTxt = p.metas ? (fecha >= p.metas ? `Dá para as metas do mês (${money(p.metas)}).` : `Faltam ${money(p.metas - fecha)} para as metas do mês.`) : segura ? `${money(segura)} a mais do que sem o plano.` : 'Contando as contas fixas e o que você costuma gastar.';
  return `<section class="bloco bloco-pad c1" id="plano"><div class="card-title" style="font-size:24px">Onde segurar em ${mes}</div>
    <p style="margin:6px 0 8px;font-size:16px">${intro}</p>${linhas}
    <div class="plano-soma"><div><b class="g">${fecha < 0 ? `Ainda faltam ${money(-fecha)}` : `Sobram ${money(fecha)}`}</b><span style="font-size:15px">${metaTxt}</span></div>
    <button class="btn btn-primary" data-act="combinar" ${segura ? '' : 'disabled'}>${data.combinados[p.para] ? 'Atualizar o combinado' : `Combinar para ${mes}`}</button></div></section>`;
}
const limiteCom = (v, c) => Math.max(Math.round((v * (1 - c / 100)) / 5) * 5, 5);
function combinar() {
  const p = planoDados(ui.month), snap = snapshot();
  const lista = p.vari.filter((v) => cortes.pct[norm(v.cat)]).map((v) => ({ cat: v.cat, tipo: v.tipo, de: v.val, para: limiteCom(v.val, cortes.pct[norm(v.cat)]) }));
  if (!lista.length) return;
  ensureMonthPlanned(p.para);
  lista.forEach((l) => {
    let c = findCatByName(p.para, l.cat);
    if (!c) { c = { id: newId(), cat: l.cat, plan: null, banco: '', tipo: l.tipo, done: false, fixa: false, transactions: [] }; catsMut(p.para).push(c); }
    c.plan = l.para;
  });
  data.combinados[p.para] = lista.map(({ cat, de, para }) => ({ cat, de, para }));
  save(); renderAll();
  undoToast(`Combinado! ${plural(lista.length, 'limite entrou', 'limites entraram')} no orçamento de ${monthName(p.para).toLowerCase()}.`, snap);
}
/** Acompanhamento do que foi combinado para o mês na tela. */
function combinadoHTML(k) {
  const l = data.combinados[k];
  if (!l || !l.length) return '';
  const itens = l.map((c) => { const x = findCatByName(k, c.cat); return { ...c, foi: x ? txTotal(x) : 0 }; });
  const ok = itens.filter((i) => i.foi <= i.para).length;
  return `<section class="bloco bloco-pad c3 section"><div class="card-head"><div><div class="card-title">O combinado de ${esc(monthName(k).toLowerCase())}</div><div class="card-sub">${ok === itens.length ? 'Tudo dentro do limite até aqui.' : `${ok} de ${itens.length} dentro do limite.`}</div></div><button class="link-btn" data-act="go-raiox">Ver raio-x</button></div>
    <div class="combinado">${itens.map((i) => `<div><div class="goal-mini-top"><b>${esc(i.cat)}</b><span>${i.foi > i.para ? `passou ${money(i.foi - i.para)}` : `restam ${money(i.para - i.foi)}`} de ${money(i.para)}</span></div><div class="bar"><div class="bar-fill" style="width:${clamp((i.foi / i.para) * 100, 0, 100)}%"></div></div></div>`).join('')}</div></section>`;
}

/* ─── Tela Hoje ────────────────────────────────────────────────────── */
function raioXMiniHTML(k) {
  const r = raioX(k, 'lugar');
  const corpo = r.lista.length ? `<div class="rank-list">${r.lista.slice(0, innerWidth > 900 ? 7 : 5).map((e) => `<button class="rank-item" data-act="rx-abrir" data-id="${esc(e.id)}"><span class="rank-name"><span>${esc(e.nome)}</span></span><span class="rank-val">${money(e.val)}<small>${fmtPct((e.val / r.total) * 100)}</small></span><span class="bar"><span class="bar-fill ${bucketOf(e.tipo)}" style="display:block;width:${(e.val / r.lista[0].val) * 100}%"></span></span></button>`).join('')}</div>`
    : `<p class="muted" style="margin-bottom:16px">Jogue a fatura do cartão aqui e veja quanto foi para delivery, 99, mercado…</p><button class="btn btn-soft" data-act="open-import" data-tab="pdf">${icon('upload', 'i-sm')}Importar a fatura</button>`;
  return `<section class="card card-pad"><div class="card-head"><div><div class="card-title">Onde está indo</div><div class="card-sub">Dia a dia de ${esc(monthName(k).toLowerCase())}, sem as contas fixas</div></div><button class="link-btn" data-act="go-raiox">Ver raio-x</button></div>${corpo}</section>`;
}
function viewHome() {
  const k = ui.month, s = stats(k), atual = k === currentKey();
  const avisos = buildInsights(s, k).filter((a) => !(atual && a.act === 'open-income' && !s.renda) && !(a.act === 'ver-plano' && camadasDoMes(k).livre < 0));
  return `${aberturaHTML(k)}
    ${atual ? diaHTML() : ''}
    <div class="section">${pendingBannerHTML()}</div>
    ${avisos.length ? `<div class="section">${insightHTML(avisos)}</div>` : ''}
    ${combinadoHTML(k)}
    ${atual && temModulo('rotina') ? rotinaHojeHTML() : ''}
    <div class="grid-2 section">
      ${raioXMiniHTML(k)}
      <section class="card card-pad"><div class="card-head"><div><div class="card-title">Últimos lançamentos</div><div class="card-sub">${plural(s.txCount, 'lançamento', 'lançamentos')} no mês</div></div><button class="link-btn" data-act="go-tx">Ver todos</button></div>${recentTxHTML(k)}</section>
    </div>
    ${goalsMiniHTML(k)}
    ${contasMiniHTML()}
    ${ruleSection(s)}`;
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
    if (entrou) { i.kind = 'in'; if (!extrato) i.cat = 'Reembolso'; }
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
  if (Math.abs(lido - imp.totalPdf) < 0.02) return `<div class="notice">${icon('check')}<div>O que foi lido bate com o total da fatura: <b>${money(lido)}</b>.</div></div>`;
  return `<div class="notice">${icon('info')}<div>A fatura diz <b>${money(imp.totalPdf)}</b> e o que foi lido soma <b>${money(lido)}</b>. Pode ser juros, saldo anterior ou pagamento, mas confira se não ficou nenhuma compra de fora.</div></div>`;
}

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  'go-raiox': () => go('raiox'),
  'ver-plano': () => { go('raiox'); const p = $('#plano'); if (p) p.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  'rx-modo': (el) => { ui.rxModo = el.dataset.value; ui.rxTudo = false; renderView(); },
  'rx-tudo': () => { ui.rxTudo = !ui.rxTudo; renderView(); },
  'rx-abrir': (el) => { if (ui.view === 'home') ui.rxModo = 'lugar'; abrirLugar(el.dataset.id); },
  corte: (el) => { cortes.pct[el.dataset.cat] = +el.dataset.v; const p = $('#plano'); if (p) p.outerHTML = planoHTML(ui.month); const b = $(`[data-act="corte"][data-cat="${CSS.escape(el.dataset.cat)}"][data-v="${el.dataset.v}"]`); if (b) b.focus({ preventScroll: true }); },
  combinar: () => combinar(),
  'dia-cat': (el) => { const f = el.closest('form'); diaCat = el.getAttribute('aria-pressed') === 'true' ? '' : el.dataset.name; $('#diaChips').innerHTML = diaChipsHTML(f.desc.value); },
  'dia-zero': () => { const h = todayISO(); if (data.diario.includes(h)) data.diario = data.diario.filter((d) => d !== h); else data.diario.push(h); save(); renderView(); if (data.diario.includes(h)) toast('Anotado: dia sem gasto'); },
  'dia-abrir': (el) => openQuick({ date: el.dataset.d, k: el.dataset.d.slice(0, 7) })
});
Object.assign(FORMS, { dia: (f) => saveDia(f) });
Object.assign(INPUTS, { 'dia-desc': debounce((el) => { const b = $('#diaChips'); if (b) b.innerHTML = diaChipsHTML(el.value); }, 120) });
