/* =====================================================================
   GRÁFICOS — três perguntas: quanto entrou e saiu, o que mudou de um mês
   para o outro, e quanto do futuro já está comprometido.

   Desenho próprio, sem biblioteca: colunas por mês (colunasHTML) e barras por categoria.
   Mês sem dado aparece vazio, com o trilho tracejado. Zero de verdade tem uma linha no chão.
   A soma de cada mês (extrato ou histórico) vem de mesTotal, em historico.js.
   ===================================================================== */
'use strict';

/* ─── Colunas por mês ──────────────────────────────────────────────── */
/** Teto redondo do eixo: 1, 2, 2,5 ou 5 vezes uma potência de dez. */
function tetoDoEixo(v) { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= v - 1e-9); }
/**
 * cols: [{ k, v: [{ val, cls }], vazio, fala }]. pilha: um valor em cima do outro. sel: o mês aberto.
 * Tocar em um mês chama a ação gr-mes com o id do gráfico; no computador basta passar por cima.
 */
function colunasHTML({ id, cols, sel, pilha = false, nome }) {
  const alto = Math.max(0, ...cols.filter((c) => !c.vazio).map((c) => (pilha ? sum(c.v, (x) => x.val) : Math.max(0, ...c.v.map((x) => x.val || 0))))), teto = alto > 0 ? tetoDoEixo(alto) : 0;
  const eixo = (v) => fmtCompact(v).replace(/^R\$\s/, ''), h = (v) => (teto ? ((v / teto) * 100).toFixed(2) : 0);
  return `<div class="gr ${pilha ? 'pilha' : ''} ${cols.length > 8 ? 'muitas' : ''} ${cols.length > 14 ? 'demais' : ''}" role="group" aria-label="${esc(nome)}">
    <div class="gr-eixo" aria-hidden="true">${teto ? [1, 0.5, 0].map((p) => `<span style="bottom:${p * 100}%"><b class="money">${p ? eixo(teto * p) : '0'}</b></span>`).join('') : '<span style="bottom:0"></span>'}</div>
    <div class="gr-cols">${cols.map((c, i) => `<button type="button" class="gr-col ${c.vazio ? 'vazio' : ''}" data-act="gr-mes" data-gr="${id}" data-k="${c.k}" aria-pressed="${c.k === sel}" aria-label="${esc(c.vazio ? `${mesFalado(c.k)}: sem dados` : c.fala)}"><span class="gr-area">${c.vazio ? '<i class="nada"></i>' : (pilha ? c.v.filter((x) => x.val > 0).reverse() : c.v.filter((x) => x.val != null)).map((x) => `<i class="${x.cls}" style="height:${h(Math.max(x.val, 0))}%"></i>`).join('') || '<i class="zero"></i>'}</span><span class="gr-mes"><span class="gr-l">${monthShortName(c.k)}</span><span class="gr-c">${monthShortName(c.k)[0]}</span>${i === 0 || c.k.endsWith('-01') ? `<small>${c.k.slice(0, 4)}</small>` : ''}</span></button>`).join('')}</div></div>`;
}
const mesTitulo = (k) => mesFalado(k).replace(/^./, (a) => a.toUpperCase());
const legendaHTML = (l) => `<div class="gr-leg">${l.filter(Boolean).map(([cls, t]) => `<span><i class="${cls}"></i>${t}</span>`).join('')}</div>`;
const segGraf = (act, l, sel, rotulo) => `<div class="seg" role="group" aria-label="${rotulo}">${l.map(([v, t]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${String(v) === String(sel)}">${t}</button>`).join('')}</div>`;

/* ─── A tela ───────────────────────────────────────────────────────── */
const gr = { mes: { per: '6', ano: 0, sel: '' }, cat: { k: '', tudo: false }, comp: { n: 6, sel: '' } };
const GRAFICOS = { mes: grafMesHTML, cat: grafCatHTML, comp: grafCompHTML };
function viewGraficos() {
  if (!isPremium) return `<section class="card locked"><div class="locked-preview" aria-hidden="true">${[40, 65, 52, 80, 45, 70, 90, 60, 75, 55, 85, 68].map((h) => `<i style="height:${h}%"></i>`).join('')}</div><div class="locked-overlay"><div><h3>Gráficos</h3><button class="btn btn-primary" data-act="premium">Ver o Premium</button></div></div></section>`;
  return Object.keys(GRAFICOS).map((id) => `<section class="grafico" data-grafico="${id}">${GRAFICOS[id]()}</section>`).join('');
}
/** Redesenha só um gráfico, sem perder o foco nem o lugar da página. */
function pintarGraf(id) {
  const el = $(`[data-grafico="${id}"]`), a = document.activeElement, eu = el && el.contains(a) ? ['data-act', 'data-k', 'data-v'].map((n) => (a.getAttribute(n) ? `[${n}="${CSS.escape(a.getAttribute(n))}"]` : '')).join('') : '';
  if (!el) return;
  el.innerHTML = GRAFICOS[id]();
  const f = eu && $(eu, el);
  if (f) f.focus({ preventScroll: true });
}

/* ─── 1. Entrou e saiu, mês a mês ──────────────────────────────────── */
function grafMesHTML() {
  const g = gr.mes, cur = currentKey(), ano = g.per === 'ano' ? g.ano || parseKey(cur).y : 0;
  const ks = ano ? yearKeys(ano) : Array.from({ length: +g.per }, (_, i) => shiftKey(cur, i - (+g.per - 1))), l = ks.map(mesTotal), com = l.filter((m) => m.fonte);
  if (!ks.includes(g.sel)) g.sel = (com.filter((m) => m.k <= cur).pop() || com[0] || { k: ks[ks.length - 1] }).k;
  const T = somaPeriodo(l, ano), m = l.find((x) => x.k === g.sel), hist = l.some((x) => x.fonte === 'historico');
  const cols = l.map((x) => ({ k: x.k, vazio: !x.fonte, v: [{ val: x.entrou, cls: `entrou ${x.fonte === 'historico' ? 'h' : ''}` }, { val: x.saiu, cls: `saiu ${x.fonte === 'historico' ? 'h' : ''}` }], fala: `${mesFalado(x.k)}: entrou ${x.entrou == null ? 'não sei' : fmt(x.entrou)}, saiu ${x.saiu == null ? 'não sei' : fmt(x.saiu)}` }));
  const cab = `<div class="section-head"><h2 class="section-title">Entrou e saiu, mês a mês</h2></div>
    <div class="toolbar">${segGraf('gr-per', [['6', '6 meses'], ['12', '12 meses'], ['ano', 'Ano']], g.per, 'Período')}${ano ? `<span class="gr-ano"><button class="icon-btn" data-act="gr-ano" data-v="-1" aria-label="Ano anterior">${icon('chev-l')}</button><b>${ano}</b><button class="icon-btn" data-act="gr-ano" data-v="1" aria-label="Próximo ano">${icon('chev-r')}</button></span>` : ''}</div>`;
  if (!com.length && !T.anual.length) return `${cab}<p class="gr-nada">Sem dados ${ano ? `em ${ano}` : 'neste período'}. Traga o extrato do banco ou anote o que entra e o que sai.</p><button class="btn btn-secondary btn-sm" data-act="open-import" data-tab="file">Trazer extrato</button>`;
  const nada = (v, cls = '') => (v == null ? '<span class="muted">não sei</span>' : money(v, cls)), sobrou = m.entrou != null && m.saiu != null ? round2(m.entrou - m.saiu) : null;
  const ler = `<div><b>${mesTitulo(m.k)}</b>${m.fonte ? `<button class="link-btn" data-act="og-abrir" data-k="${m.k}">De onde vem</button>` : ''}${m.fonte === 'misto' ? `<span class="muted">extrato e histórico ${esc([...new Set(m.hs.map((h) => h.nome))].join(' e '))}</span>` : m.fonte === 'historico' ? '<span class="muted">do histórico do banco</span>' : ''}</div><div>${!m.fonte ? '<span class="muted">sem dados</span>' : `<span>entrou ${nada(m.entrou)}</span><span>saiu ${nada(m.saiu)}</span>${sobrou == null ? '' : `<span>${sobrou < 0 ? 'faltou' : 'sobrou'} ${money(Math.abs(sobrou), sobrou < 0 ? 'neg' : '')}</span>`}${m.investiu ? `<span>investido ${money(m.investiu)}</span>` : ''}`}</div>${foraHTML(m)}`;
  const ver = paraConferir(ks), conferir = ver.length ? `<button class="linha prox arrumar" data-act="og-ver"><span class="nome">${fmt(round2(sum(ver, (g) => g.veio + g.foi)))} para conferir<small>Estão fora da soma, e podem ser entrada ou gasto de verdade</small></span>${icon('chev-r', 'i-sm')}</button>` : '';
  return `${cab}${totaisHTML(T)}${conferir}
    <div class="gr-ler" aria-live="polite">${ler}</div>
    ${colunasHTML({ id: 'mes', cols, sel: g.sel, nome: 'Entrou e saiu, mês a mês' })}
    ${legendaHTML([['entrou', 'Entrou'], ['saiu', 'Saiu'], hist && ['saiu h', 'Do histórico do banco'], com.length < l.length && ['nada', 'Sem dados']])}
    ${notaHistHTML(T, ano)}`;
}
/** O que passou pelas contas no mês e não soma. O caminho para ver cada um é "De onde vem". */
function foraHTML(m) {
  if (!m.fonte || m.fonte === 'historico') return '';
  const f = movimentosDoMes(m.k).fora, v = [['entrou', 'in'], ['saiu', 'out']].map(([t, d]) => [t, somaMov(doLado(f, d))]).filter(([, x]) => x);
  return v.length ? `<div class="gr-fora"><span>fora da soma: ${v.map(([t, x]) => `${t} ${money(x)}`).join(', ')}</span></div>` : '';
}
/** Entrou, Saiu e Sobrou do período. Os mesmos números em Gráficos e em O ano. */
const totaisHTML = (T) => `<div class="duo tres"><div><span>Entrou</span><b>${money(T.entrou)}</b></div><div><span>Saiu</span><b>${money(T.saiu)}</b></div><div><span>${T.sobrou < 0 ? 'Faltou' : 'Sobrou'}</span><b class="${T.sobrou < 0 ? 'neg' : ''}">${money(Math.abs(T.sobrou))}</b></div></div>${T.investiu ? `<p class="hint">Investido: ${money(T.investiu)}, separado do que saiu.</p>` : ''}`;
/** De onde vieram os números que não são do extrato, e o caminho para descontar as transferências. */
function notaHistHTML(T, ano) {
  if (!T.hist.length && !T.anual.length) return '';
  const n = T.hist.length, so = T.hist.filter((m) => m.fonte === 'historico').length, quem = [so ? `${plural(so, 'mês vem', 'meses vêm')} do histórico do banco` : '', n > so ? `${plural(n - so, 'mês soma', 'meses somam')} o histórico de um banco sem extrato` : '', T.anual.length ? `${T.anual.map(nomeHist).map(esc).join(' e ')} só ${T.anual.length === 1 ? 'tem' : 'têm'} o total do ano` : ''].filter(Boolean).join(', ');
  return `<div class="gr-nota"><p>${quem}.${T.comTransf ? ' Inclui transferências entre contas suas.' : ''}</p><button class="link-btn" data-act="open-import" data-tab="file">Trazer o extrato</button> <button class="link-btn" data-act="hist-descontar" data-de="${T.ks[0]}" data-ate="${T.ks[T.ks.length - 1]}" data-ano="${ano || ''}">${T.comTransf ? 'Descontar transferências' : 'Transferências descontadas'}</button></div>`;
}

/* ─── 2. Categorias, este mês e o anterior ─────────────────────────── */
/**
 * Mês em andamento compara com o anterior até o mesmo dia: metade de um mês contra um inteiro sempre pareceria economia.
 * Lançamento sem dia conta inteiro. Transferência fica fora.
 */
function compararCats(k) {
  const a = shiftKey(k, -1), h = todayISO(), dia = k === currentKey() && +h.slice(8) < daysInKey(k) ? +h.slice(8) : 0, m = new Map();
  const soma = (mes, campo) => cats(mes).forEach((c) => {
    if (isNeutral(c.tipo)) return;
    const l = c.transactions.filter((t) => !dia || !t.date || t.date <= `${mes}-${pad2(dia)}`), v = sum(l, (t) => t.val), id = norm(c.cat);
    if (!l.length) return;
    const e = m.get(id) || { nome: c.cat, tipo: c.tipo, agora: 0, antes: 0 };
    e[campo] = round2(e[campo] + v); if (campo === 'agora') { e.nome = c.cat; e.tipo = c.tipo; }
    m.set(id, e);
  });
  soma(a, 'antes'); soma(k, 'agora');
  return { k, a, dia, temAntes: temExtrato(a), tem: temExtrato(k), lista: [...m.values()].filter((e) => e.agora || e.antes).sort((x, y) => y.agora - x.agora || y.antes - x.antes) };
}
function grafCatHTML() {
  const g = gr.cat, cur = currentKey(), k = g.k || cur, c = compararCats(k), N = 8, l = g.tudo ? c.lista : c.lista.slice(0, N), max = Math.max(1, ...c.lista.map((e) => Math.max(e.agora, c.temAntes ? e.antes : 0)));
  const nm = monthName, cab = `<div class="section-head"><h2 class="section-title">Categorias, este mês e o anterior</h2></div>
    <div class="toolbar"><span class="gr-ano"><button class="icon-btn" data-act="gr-cat-mes" data-v="-1" aria-label="Mês anterior">${icon('chev-l')}</button><b>${nm(k)}${k.slice(0, 4) !== cur.slice(0, 4) ? ` ${k.slice(0, 4)}` : ''}</b><button class="icon-btn" data-act="gr-cat-mes" data-v="1" ${k >= cur ? 'disabled' : ''} aria-label="Próximo mês">${icon('chev-r')}</button></span>${c.dia && c.temAntes ? `<span class="muted">os dois até o dia ${c.dia}</span>` : ''}</div>`;
  if (!c.lista.length) return `${cab}<p class="gr-nada">Sem gastos anotados em ${mesFalado(k)}${c.temAntes ? '' : ` nem em ${mesFalado(c.a)}`}.</p>`;
  const linha = (e) => {
    const d = round2(e.agora - e.antes), bom = e.tipo === 'P' ? d > 0 : d < 0, cls = Math.abs(d) < 1 ? 'muted' : bom ? 'pos' : 'neg';
    const dif = !c.temAntes ? '' : `<small class="${cls}">${Math.abs(d) < 1 ? 'igual' : `${d > 0 ? '▲' : '▼'} ${money(Math.abs(d))}`}</small>`;
    return `<button class="compara" data-act="cat-ver" data-nome="${esc(e.nome)}" aria-label="${esc(`${e.nome}: ${fmt(e.agora)} em ${mesFalado(k)}${c.temAntes ? `, ${fmt(e.antes)} em ${mesFalado(c.a)}` : ''}`)}"><span class="nome">${esc(e.nome)}</span><span class="val">${money(e.agora)}${dif}</span>
      <span class="trilhos">${e.agora ? `<i class="agora" style="width:${((e.agora / max) * 100).toFixed(1)}%"></i>` : ''}${c.temAntes && e.antes ? `<i class="antes" style="width:${((e.antes / max) * 100).toFixed(1)}%"></i>` : ''}</span></button>`;
  };
  return `${cab}${legendaHTML([['agora', nm(k)], c.temAntes && ['antes', nm(c.a)]])}${c.temAntes ? '' : `<p class="hint">${nm(c.a)} está sem dados, então não dá para comparar.</p>`}
    ${l.map(linha).join('')}${c.lista.length > N ? `<button class="link-btn" data-act="gr-cat-tudo">${g.tudo ? 'Ver menos' : `Ver todas (${c.lista.length})`}</button>` : ''}`;
}

/* ─── 3. Já comprometido ───────────────────────────────────────────── */
/** O comprometido de um mês em partes. É a mesma conta de Mês que vem: fatura é o valor do banco, o previsto fica à parte. */
function partesDoMes(K, por) {
  const m = contaDoMes(K, por), fixas = round2(sum(m.fixas, (f) => f.falta)), prev = round2(m.tPrev + sum(m.recs, (o) => o.r.val));
  return { k: K, total: m.sai, fat: m.tFat, fixas, prev, resto: round2(m.sai - m.tFat - fixas - prev) };
}
function grafCompHTML() {
  const g = gr.comp, por = cartoes().map((c) => ({ c, fats: faturasDo(c) })), l = Array.from({ length: g.n }, (_, i) => partesDoMes(shiftKey(currentKey(), i + 1), por));
  const cab = `<div class="section-head"><h2 class="section-title">Já comprometido</h2></div><div class="toolbar">${segGraf('gr-n', [[3, '3 meses'], [6, '6 meses'], [12, '12 meses']], g.n, 'Período')}</div>`;
  if (!l.some((m) => m.total > 0)) return `${cab}<p class="gr-nada">Nada comprometido nos próximos meses. Cadastre o que sai todo mês, e as faturas dos cartões.</p><button class="btn btn-secondary btn-sm" data-act="rec-nova" data-kind="out">O que sai todo mês</button>`;
  if (!l.some((m) => m.k === g.sel)) g.sel = l[0].k;
  const S = [['fat', 'Fatura do cartão'], ['fixas', 'Contas fixas'], ['prev', 'Recorrências previstas'], ['resto', 'Outras parcelas e já anotado']], m = l.find((x) => x.k === g.sel);
  const cols = l.map((x) => ({ k: x.k, v: S.map(([c]) => ({ val: x[c], cls: c })), fala: `${mesFalado(x.k)}: ${fmt(x.total)}. ${S.filter(([c]) => x[c] > 0).map(([c, t]) => `${t} ${fmt(x[c])}`).join(', ')}` }));
  return `${cab}<div class="gr-ler" aria-live="polite"><div><b>${mesTitulo(m.k)}</b>${m.total ? `<button class="link-btn" data-act="ver-comprometido" data-k="${m.k}">De onde vem</button>` : ''}</div><div>${m.total ? `<span class="forte">${money(m.total)}</span>` : '<span class="muted">nada comprometido</span>'}</div></div>
    ${colunasHTML({ id: 'comp', cols, sel: g.sel, pilha: true, nome: 'Já comprometido por mês' })}
    <div class="gr-partes">${S.filter(([c]) => l.some((x) => x[c] > 0)).map(([c, t]) => `<div><i class="${c}"></i><span>${t}</span><b>${m[c] ? money(m[c]) : '<span class="muted">nada</span>'}</b></div>`).join('')}</div>`;
}

/* ─── Ligações com a página ────────────────────────────────────────── */
function abrirMesGraf(id, k) {
  if (id === 'catver') { if (catVer.k !== k) { catVer.k = k; refreshCatVer(); const b = $(`[data-catver] [data-k="${k}"].gr-col`); if (b) b.focus({ preventScroll: true }); } return; }
  if (id === 'quem') { quemVer.k = quemVer.k === k ? '' : k; refreshQuem(); return; }
  if (gr[id].sel === k) return;
  gr[id].sel = k; pintarGraf(id);
}
Object.assign(ACTIONS, {
  'gr-mes': (el) => abrirMesGraf(el.dataset.gr, el.dataset.k),
  'gr-per': (el) => { gr.mes.per = el.dataset.v; gr.mes.sel = ''; if (el.dataset.v === 'ano') gr.mes.ano = parseKey(currentKey()).y; pintarGraf('mes'); },
  'gr-ano': (el) => { gr.mes.ano += +el.dataset.v; gr.mes.sel = ''; pintarGraf('mes'); },
  'gr-cat-mes': (el) => { gr.cat.k = shiftKey(gr.cat.k || currentKey(), +el.dataset.v); pintarGraf('cat'); },
  'gr-cat-tudo': () => { gr.cat.tudo = !gr.cat.tudo; pintarGraf('cat'); },
  'gr-n': (el) => { gr.comp.n = +el.dataset.v; pintarGraf('comp'); },
  'ir-graficos': () => { closeAllModals(); go('graficos'); }
});
// No computador, passar por cima de um mês já mostra os valores dele. Dentro da categoria não: lá o mês também troca a lista
document.addEventListener('pointerover', (e) => {
  const c = e.pointerType === 'mouse' && e.target.closest && e.target.closest('.gr-col');
  if (c && !['catver', 'quem'].includes(c.dataset.gr)) abrirMesGraf(c.dataset.gr, c.dataset.k);
});
