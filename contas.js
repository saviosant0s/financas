'use strict';
/* =====================================================================
   CONTAS — onde o dinheiro está e por onde ele anda: a tela Dinheiro,
   o histórico de cada conta, a transferência (um movimento só, que sai
   de um lugar e entra no outro), o saldo previsto e o gráfico no tempo.
   ===================================================================== */

/* ─── Movimentos ───────────────────────────────────────────────────── */
const ehGuardado = (id) => { const c = contaById(id); return c && c.tipo === 'invest' ? c : null; };
/**
 * Tudo o que mexeu no saldo de uma conta, do mais antigo para o mais novo: { date, val (com sinal), saldo, desc… }.
 * ini = o que já tinha; t = transferência, depósito ou acerto; tx/e = gasto ou entrada; banco = diferença para o saldo do banco.
 * É a única fonte do histórico, do gráfico e da API.
 */
function movimentosDe(c) {
  const l = [], dia = (x, k) => (isISO(x.date) ? x.date : k ? `${k}-01` : '');
  if (c.saldoIni) l.push({ ini: true, id: 0, date: c.iniEm || '', val: c.tipo === 'cartao' ? -c.saldoIni : c.saldoIni, desc: c.iniDesc || '' });
  data.transf.forEach((t) => {
    if (t.de === c.id) l.push({ t, id: t.id, date: t.date, val: -t.val, outra: t.para, desc: t.desc, q: t.qs ? -t.qs : 0 });
    if (t.para === c.id) l.push({ t, id: t.id, date: t.date, val: t.val, outra: t.de, desc: t.desc, q: t.qe || 0 });
  });
  Object.entries(data.rendas).forEach(([k, es]) => es.forEach((e) => { if (e.conta === c.id) l.push({ e, k, id: e.id, date: dia(e, k), val: e.val, desc: nomeQuem(e) || e.desc }); }));
  Object.entries(data.db).forEach(([k, cs]) => cs.forEach((cat) => cat.transactions.forEach((x) => { if (x.conta === c.id) l.push({ tx: x, k, cat, id: x.id, date: dia(x, k), val: -x.val, desc: x.desc }); })));
  l.sort((a, b) => a.date.localeCompare(b.date) || (b.ini ? 1 : 0) - (a.ini ? 1 : 0) || a.id - b.id);
  if (c.saldoBanco != null && c.tipo !== 'cartao') {
    const h = todayISO(), dif = round2(c.saldoBanco - sum(l.filter((m) => m.date <= h), (m) => m.val));
    if (dif) l.push({ banco: true, id: 0, date: c.saldoEm || h, val: dif, desc: '' });
  }
  let s = 0;
  l.forEach((m) => { s = round2(s + m.val); m.saldo = s; });
  return l;
}
/** Como o movimento se chama quando a pessoa não escreveu o motivo. */
function nomeMov(c, m) {
  if (m.ini) return m.desc || 'Saldo inicial';
  if (m.banco) return 'Acerto do banco';
  if (m.tx) return nomeTx({ ...m.tx, cat: m.cat.cat });
  if (m.desc) return m.desc;
  if (m.e) return 'Entrada';
  if (m.t.aj) return c.tipo === 'invest' && m.val > 0 ? 'Rendimento' : 'Ajuste';
  const mais = m.val > 0;
  const g = c.tipo === 'invest' ? c : ehGuardado(m.outra), entrou = g === c ? mais : !mais;        // vale o que aconteceu com o cofrinho
  return g ? (g.inv ? (entrou ? 'Aplicou' : 'Resgatou') : entrou ? 'Guardou' : 'Tirou') : m.t.fat ? 'Pagou a fatura' : mais ? 'Recebeu' : 'Transferiu';
}
function movLinhaHTML(c, m) {
  const mais = m.val > 0, outra = m.outra ? contaNome(m.outra) : '';
  const sub = [m.date ? fmtDay(m.date) : '', outra ? `${mais ? 'de' : 'para'} ${outra}` : ''].filter(Boolean).join(', ');
  const at = m.t ? `data-act="tf-edit" data-id="${m.t.id}"` : m.ini ? `data-act="ini-edit" data-id="${esc(c.id)}"` : m.tx ? `data-act="edit-tx" data-k="${m.k}" data-cat="${m.cat.id}" data-tx="${m.tx.id}"` : '';
  const dentro = `<span class="nome">${esc(nomeMov(c, m))}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="val ${mais ? 'pos' : ''}">${mais ? '+' : '−'}${money(Math.abs(m.val))}${m.q ? `<small>${fmtTitulos(Math.abs(m.q))}</small>` : ''}</span>`;
  const futuro = m.date > todayISO() ? ' previsto' : '';
  return at ? `<button class="linha${futuro}" ${at}>${dentro}</button>` : `<div class="linha${futuro}">${dentro}</div>`;
}
/** Histórico, do mais novo para o mais antigo. Mostra os primeiros e deixa abrir o resto. */
function historicoHTML(c, l, vazio) {
  const N = 12, todos = ui.movTudo === c.id;
  if (!l.length) return `<p class="hint" style="padding:10px 0">${vazio}</p>`;
  return `<div class="section-label previsto-cab">Movimentos</div>${l.slice(0, todos ? l.length : N).map((x) => x.h).join('')}${l.length > N && !todos ? `<button class="link-btn" data-act="mov-tudo" data-id="${esc(c.id)}">Ver mais ${l.length - N}</button>` : ''}`;
}
const linhasMov = (c, filtro = () => true) => movimentosDe(c).filter(filtro).reverse().map((m) => ({ d: m.date, h: movLinhaHTML(c, m) }));

/* ─── Gráfico de um valor no tempo ─────────────────────────────────── */
const GRAFS = new Map();
const diaN = (d) => Math.round(Date.parse(`${d}T12:00:00Z`) / 864e5);
/** Valores redondos para as linhas do fundo. */
function marcasDe(lo, hi) {
  const bruto = (hi - lo) / 3 || 1, p = 10 ** Math.floor(Math.log10(bruto)), passo = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= bruto - 1e-9), l = [];
  for (let v = Math.floor(lo / passo + 1e-9) * passo; ; v += passo) { l.push(round2(v)); if (v >= hi - 1e-9) return l; }
}
/** pts: [[dia, valor]], do mais antigo para o mais novo. degrau: o valor muda de uma vez, como um saldo. base: segunda linha, tracejada. */
function graficoHTML(id, { pts, base = null, degrau = false, nome = 'Saldo', nomeBase = '' }) {
  const x0 = pts.length && diaN(pts[0][0]), x1 = pts.length && diaN(pts[pts.length - 1][0]);
  if (pts.length < 2 || x1 - x0 < 1) return '';
  const todos = pts.concat(base || []).map((p) => p[1]), hi = Math.max(...todos), lo = degrau ? Math.min(0, ...todos) : Math.min(...todos), m = marcasDe(lo, hi === lo ? lo + 1 : hi), y0 = m[0], y1 = m[m.length - 1];
  const X = (d) => ((diaN(d) - x0) / (x1 - x0)) * 100, Y = (v) => 100 - ((v - y0) / (y1 - y0)) * 100, n = (v) => v.toFixed(2);
  const traco = (l, deg) => l.map(([d, v], i) => (i ? (deg ? `H${n(X(d))}V${n(Y(v))}` : `L${n(X(d))} ${n(Y(v))}`) : `M${n(X(d))} ${n(Y(v))}`)).join('');
  const linha = traco(pts, degrau), fim = pts[pts.length - 1];
  GRAFS.set(id, { pts, base, degrau, X, Y, nome, nomeBase });
  return `<figure class="graf" data-graf="${esc(id)}" tabindex="0" aria-label="${esc(nome)}: ${esc(fmt(pts[0][1]))} em ${fmtDateShort(pts[0][0])}, ${esc(fmt(fim[1]))} em ${fmtDateShort(fim[0])}">
    <div class="graf-area">${m.map((v) => `<i style="top:${n(Y(v))}%"><span class="money">${fmtCompact(v).slice(3)}</span></i>`).join('')}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${degrau ? `<path class="graf-cheio" d="${linha}V${n(Y(Math.max(0, y0)))}H0Z"/>` : ''}${base ? `<path class="graf-base" d="${traco(base, true)}"/>` : ''}<path class="graf-linha" d="${linha}"/></svg>
      <b class="graf-ponto" style="left:100%;top:${n(Y(fim[1]))}%"></b><div class="graf-cruz" hidden><b class="graf-ponto"></b></div><div class="graf-dica" hidden></div></div>
    <figcaption>${base ? `<span class="graf-leg"><i></i>${esc(nome)}</span><span class="graf-leg base"><i></i>${esc(nomeBase)}</span>` : `<span>${fmtDiaAno(pts[0][0])}</span><span>${fim[0] === todayISO() ? 'hoje' : fmtDiaAno(fim[0])}</span>`}</figcaption></figure>`;
}
const fmtDiaAno = (d) => `${fmtDateShort(d)}${d.slice(0, 4) !== todayISO().slice(0, 4) ? `/${d.slice(2, 4)}` : ''}`;
/** Passou o dedo ou o mouse: mostra o dia e o valor daquele ponto. */
function apontarGrafico(fig, i) {
  const g = GRAFS.get(fig.dataset.graf), cruz = $('.graf-cruz', fig), dica = $('.graf-dica', fig);
  if (!g || i == null) { cruz.hidden = dica.hidden = true; return; }
  const [d, v] = g.pts[i], x = g.X(d), b = g.base && g.base.filter((p) => p[0] <= d).pop();
  fig.dataset.i = i; cruz.hidden = dica.hidden = false;
  cruz.style.left = `${x}%`; cruz.firstChild.style.top = `${g.Y(v)}%`;
  dica.innerHTML = `<b>${money(v)}</b><span>${fmtDiaAno(d)}</span>${b ? `<span>${esc(g.nomeBase)} ${money(b[1])}</span>` : ''}`;
  dica.style.left = `clamp(0px, calc(${x}% - ${dica.offsetWidth / 2}px), calc(100% - ${dica.offsetWidth}px))`;
}
function pontoEm(fig, clientX) {
  const g = GRAFS.get(fig.dataset.graf), r = $('.graf-area', fig).getBoundingClientRect();
  if (!g) return null;
  const x = clamp((clientX - r.left) / r.width, 0, 1) * 100;
  if (g.degrau) return Math.max(g.pts.findLastIndex((p) => g.X(p[0]) <= x + 0.01), 0);
  return g.pts.reduce((m, p, i) => (Math.abs(g.X(p[0]) - x) < Math.abs(g.X(g.pts[m][0]) - x) ? i : m), 0);
}
['pointerdown', 'pointermove'].forEach((ev) => document.addEventListener(ev, (e) => {
  const fig = e.target.closest && e.target.closest('.graf');
  $$('.graf[data-i]').forEach((f) => { if (f !== fig && f !== document.activeElement) { apontarGrafico(f, null); delete f.dataset.i; } });
  if (fig) apontarGrafico(fig, pontoEm(fig, e.clientX));
}));
document.addEventListener('keydown', (e) => {
  const fig = e.target.matches && e.target.matches('.graf') ? e.target : null, g = fig && GRAFS.get(fig.dataset.graf);
  if (!g || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  apontarGrafico(fig, clamp((fig.dataset.i == null ? g.pts.length : +fig.dataset.i) + (e.key === 'ArrowLeft' ? -1 : 1), 0, g.pts.length - 1));
});
/** Um ponto por dia com o saldo no fim dele, até hoje. */
function saldoNoTempo(c) {
  const h = todayISO(), por = new Map();
  movimentosDe(c).filter((m) => m.date && m.date <= h).forEach((m) => por.set(m.date, m.saldo));
  const pts = [...por];
  if (pts.length && pts[pts.length - 1][0] < h) pts.push([h, pts[pts.length - 1][1]]);
  return pts;
}

/* ─── A tela Dinheiro ──────────────────────────────────────────────── */
/** Tudo do dinheiro em uma tela, com o valor de cada lugar. É por aqui que se entra nas outras. */
function viewDinheiro() {
  const k = currentKey(), r = contasResumo(), s = stats(k), K = shiftKey(k, 1), temConta = data.contas.some((c) => c.tipo === 'conta');
  const fat = sum(cartoes(), (c) => { if (!temDatas(c)) return Math.max(-contaSaldo(c).val, 0); const f = [...faturasDo(c).values()]; return sum(f.filter((x) => ['aberta', 'fechada', 'atrasada'].includes(x.estado)), (x) => x.falta); });
  const prox = contaDoMes(K), livre = round2(prox.entra - prox.sai), rx = raioX(k, 'lugar').lista[0];
  const falta1 = round2(sum(ocorrencias(k).filter((o) => falta(o) && o.r.kind === 'out'), (o) => o.r.val) + sum(contasFixas(k).filter((f) => !f.ok), (f) => f.falta));
  const bloco = (v, n, val, ic) => `<button data-act="ir" data-v="${v}"><span>${n}${icon(ic, 'i-sm')}</span><b>${val}</b></button>`;
  const linha = (v, n, ic, val) => `<button class="linha" data-act="ir" data-v="${v}">${icon(ic)}<span class="nome">${n}</span><span class="val">${val}</span>${icon('chev-r', 'i-sm')}</button>`;
  return `<div class="duo lugares">${bloco('contas', 'Contas', temConta ? money(r.contas) : 'Cadastrar', 'bank')}${bloco('cartoes', 'Cartões', cartoes().length ? money(fat) : 'Cadastrar', 'cartao')}${bloco('goals', 'Guardado', cofrinhos().length ? money(r.guardado) : 'Começar', 'coins')}${bloco('invest', 'Investimentos', investimentos().length ? money(r.investido) : 'Começar', 'trend-up')}</div>
    <div class="destinos">${linha('proximo', 'Mês que vem', 'calendar', prox.entra ? `${livre < 0 ? 'faltam' : 'livres'} ${money(Math.abs(livre))}` : prox.sai ? `saem ${money(prox.sai)}` : '')}${linha('todomes', 'Todo mês', 'repeat', falta1 ? `faltam ${money(falta1)}` : '')}${linha('budget', 'Limites', 'wallet', s.plan ? `${fmtPct((s.spent / s.plan) * 100)} usado` : '')}${linha('raiox', 'Onde gastei', 'raiox', rx ? esc(rx.nome) : '')}${linha('graficos', 'Gráficos', 'chart', '')}${linha('categorias', 'Categorias', 'tag', '')}${linha('destinatarios', 'Destinatários', 'pessoa', '')}${linha('tx', 'Extrato', 'list', s.spent ? `saiu ${money(s.spent)}` : '')}${linha('reports', 'O ano', 'clock', '')}</div>`;
}

/* ─── Contas ───────────────────────────────────────────────────────── */
/** Veio do extrato e só diz um lado: vale o nome que o banco escreveu. */
const deUmLado = (t) => !t.aj && !!t.desc && !(contaById(t.de) && contaById(t.para));
const nomeTransf = (t) => (deUmLado(t) ? nomeQuem(t) || t.desc : t.aj ? `Ajuste em ${contaNome(t.para || t.de)}` : `${contaNome(t.de) || 'Fora do app'} para ${contaNome(t.para) || 'fora do app'}`);
function viewContas() {
  const k = ui.month, contas = data.contas.filter((c) => c.tipo === 'conta');
  if (!contas.length) {
    return `<section class="empty"><h3>Quanto tem em cada conta?</h3><p>Cadastre o banco ou a carteira e veja o saldo de cada um.</p><div class="actions"><button class="btn btn-primary" data-act="conta-new">Nova conta</button><button class="btn btn-secondary" data-act="open-import" data-tab="bank">Conectar o banco</button></div></section>`;
  }
  const r = contasResumo(), ate = projAte(), p = projecao(ate);
  const linhas = contas.map((c) => { const v = contaValor(c); return `<button class="linha" data-act="conta-ver" data-id="${esc(c.id)}"><span class="nome">${esc(c.nome)}</span><span class="val forte ${v.val < 0 ? 'neg' : ''}">${money(v.val)}</span></button>`; }).join('');
  const tfs = data.transf.filter((t) => (t.date || '').slice(0, 7) === k).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id);
  return `<div class="duo"><div><span>Hoje</span><b class="${r.contas < 0 ? 'neg' : ''}">${money(r.contas)}</b></div><button data-act="proj-ver"><span>Em ${fmtDateShort(ate)}${icon('chev-r', 'i-sm')}</span><b class="${p.final < 0 ? 'neg' : ''}">${money(p.final)}</b></button></div>
    <div style="margin-top:14px">${linhas}</div>
    <div class="toolbar"><button class="btn btn-secondary btn-sm" data-act="conta-new">Nova conta</button><button class="btn btn-secondary btn-sm" data-act="transfer">Transferir</button><button class="btn btn-secondary btn-sm" data-act="open-import" data-tab="file">Trazer extrato</button></div>
    ${tfs.length ? `<details class="mais section" data-lembrar="transf" ${ui.transfAberta ? 'open' : ''}><summary>Transferências de ${esc(monthName(k).toLowerCase())}${icon('chev-d')}</summary>${tfs.map((t) => `<button class="linha" data-act="tf-edit" data-id="${t.id}"><span class="nome">${esc(nomeTransf(t))}<small>${esc([fmtDay(t.date), deUmLado(t) ? '' : t.desc].filter(Boolean).join(', '))}</small></span><span class="val">${money(t.val)}</span></button>`).join('')}</details>` : ''}`;
}
function contaCorpoHTML(c) {
  const v = contaValor(c), ate = projAte(), p = projecao(ate, c);
  return `<div class="abre"><div class="lbl">Saldo de hoje</div><div class="num ${v.val < 0 ? 'neg' : ''}">${money(v.val)}</div></div>
    <button class="linha prox" data-act="proj-ver" data-id="${esc(c.id)}"><span class="nome">Em ${fmtDateShort(ate)}</span><span class="val forte ${p.final < 0 ? 'neg' : ''}">${money(p.final)}</span>${icon('chev-r', 'i-sm')}</button>
    ${historicoHTML(c, linhasMov(c), 'Nada passou por esta conta ainda. Ao anotar um gasto ou uma entrada, escolha ela.')}`;
}
function openConta(id) {
  const c = contaById(id);
  if (!c) return;
  if (c.tipo === 'invest') { openCofre(id); return; }
  if (c.tipo === 'cartao') { ui.cartao = id; go('cartoes'); return; }
  const at = `data-id="${esc(c.id)}"`;
  openModal({ id: 'contaver', title: esc(c.nome), sub: c.saldoBanco != null ? `Saldo do banco${c.saldoEm ? `, ${esc(fmtDateShort(c.saldoEm))}` : ''}` : '', width: 460, body: `<div data-contaver="${esc(id)}">${contaCorpoHTML(c)}</div>`,
    foot: `<button type="button" class="btn btn-ghost" data-act="conta-edit" ${at}>Editar</button>${c.saldoBanco == null ? `<button type="button" class="btn btn-secondary" data-act="acertar-saldo" ${at}>Acertar</button>` : ''}<button type="button" class="btn btn-primary" data-act="transfer" data-de="${esc(c.id)}">Transferir</button>` });
}

/* ─── Acertar o saldo ──────────────────────────────────────────────── */
/** A pessoa diz quanto tem de verdade. A diferença entra no histórico, nada é apagado. */
function openAcerto(id) {
  const c = contaById(id);
  if (!c || c.saldoBanco != null || c.inv) return;
  openModal({ id: 'ajuste', title: 'Acertar o saldo', sub: esc(c.nome), width: 420, body: `<form data-form="acerto" id="acertoForm" data-id="${esc(id)}" autocomplete="off" novalidate>
      <div class="field"><label for="acVal">Quanto tem agora?</label><input class="input input-money" id="acVal" name="val" inputmode="decimal" placeholder="R$ 0,00" value="${moneyInput(contaSaldo(c).val)}" data-input="acerto" autofocus><span class="hint" data-previa aria-live="polite">A diferença entra no histórico.</span></div></form>`,
    foot: '<button type="submit" class="btn btn-primary" form="acertoForm">Salvar</button>' });
}
function pintarAcerto() {
  const f = $('#acertoForm'), c = f && contaById(f.dataset.id), v = f ? parseMoney(f.val.value) : NaN, dif = c && !isNaN(v) ? round2(v - contaSaldo(c).val) : 0;
  if (c) $('[data-previa]', f).textContent = dif ? `Entra como ${c.tipo === 'invest' && dif > 0 ? 'rendimento' : 'ajuste'} de ${dif > 0 ? '+' : '−'}${fmt(Math.abs(dif))}.` : 'A diferença entra no histórico.';
}
/** Leva o saldo de uma conta para um valor. Devolve o movimento criado, ou null se já estava certo. */
function acertarSaldo(c, novo, desc = '', date = todayISO()) {
  const dif = round2(novo - contaSaldo(c).val);
  if (!dif) return null;
  const t = { id: newId(), date, de: dif < 0 ? c.id : '', para: dif > 0 ? c.id : '', val: Math.abs(dif), desc, aj: true };
  data.transf.push(t);
  return t;
}
function saveAcerto(f) {
  const c = contaById(f.dataset.id), v = parseMoney(f.val.value);
  if (!c) return;
  if (isNaN(v)) return markInvalid(f.val, 'Informe quanto tem agora');
  const snap = snapshot(), t = acertarSaldo(c, v);
  closeModal('ajuste');
  if (!t) { toast('O saldo já estava certo'); return; }
  save(); renderAll(); refreshOpenModals();
  undoToast(`${c.nome}: ${fmt(v)}`, snap);
}
/** O que a conta já tinha antes do primeiro movimento. */
function openSaldoIni(id) {
  const c = contaById(id);
  if (!c) return;
  openModal({ id: 'ajuste', title: 'Saldo inicial', sub: esc(c.nome), width: 420, body: `<form data-form="saldo-ini" id="iniForm" data-id="${esc(id)}" autocomplete="off" novalidate>
      <div class="field"><label for="siVal">Quanto já tinha</label><input class="input input-money" id="siVal" name="val" inputmode="decimal" placeholder="R$ 0,00" value="${moneyInput(c.saldoIni || 0)}" autofocus></div>
      ${c.tipo === 'invest' ? `<div class="field"><label for="siDate">Desde quando</label><input class="input" type="date" id="siDate" name="date" max="${todayISO()}" value="${esc(c.iniEm || todayISO())}"></div>` : ''}</form>`,
    foot: `<button type="button" class="btn btn-danger shrink" data-act="ini-del" data-id="${esc(id)}" aria-label="Excluir" title="Excluir">${icon('trash', 'i-sm')}</button><button type="submit" class="btn btn-primary" form="iniForm">Salvar</button>` });
}
function saveSaldoIni(f, apagar) {
  const c = contaById(f.dataset.id), v = apagar ? 0 : parseMoney(f.val.value);
  if (!c) return;
  if (isNaN(v)) return markInvalid(f.val, 'Valor inválido');
  if (!apagar && f.date && isISO(f.date.value) && f.date.value > todayISO()) return markInvalid(f.date, 'Esse dia ainda não chegou');
  const snap = snapshot();
  if (v) { c.saldoIni = v; if (f.date && isISO(f.date.value)) c.iniEm = f.date.value; } else { delete c.saldoIni; delete c.iniEm; delete c.iniDesc; }
  save(); closeModal('ajuste'); renderAll(); refreshOpenModals();
  undoToast(v ? 'Saldo inicial atualizado' : 'Saldo inicial excluído', snap);
}

/* ─── Transferir: um movimento que sai de um lugar e entra no outro ── */
/** Contas, cofrinhos, investimentos e cartões, cada um no seu grupo. */
function lugaresOptions(sel, { none = '', fora = '', cartao = true } = {}) {
  const g = (rot, l) => { l = l.filter((c) => c.id !== fora); return l.length ? `<optgroup label="${rot}">${l.map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</optgroup>` : ''; };
  return `${none ? `<option value="">${none}</option>` : ''}${g('Contas', data.contas.filter((c) => c.tipo === 'conta'))}${g('Cofrinhos', cofrinhos())}${g('Investimentos', investimentos())}${cartao ? g('Cartões', cartoes()) : ''}`;
}
/** O dinheiro está saindo do bolso para guardar, ou voltando? Só aí faz sentido mexer na sobra do mês. */
const mexeNaSobra = (de, para) => !!ehGuardado(de) !== !!ehGuardado(para) && !ehCartao(de) && !ehCartao(para);
const campoTitulos = (c, q, qa) => (ehTesouro(c) ? `<div class="field"><label for="mvQ">Quantos títulos <span class="opt">(opcional)</span></label><input class="input" id="mvQ" name="q" inputmode="decimal" placeholder="Pelo preço do dia" value="${q && !qa ? String(q).replace('.', ',') : ''}"></div>` : '');
/** Lê a quantidade digitada: número, 0 se vazio, null se inválida. */
function lerTitulos(f) {
  const s = f.q ? f.q.value.trim().replace(/\./g, '').replace(',', '.') : '';
  return !s ? 0 : +s > 0 ? round6(+s) : null;
}
/**
 * Grava um movimento entre dois lugares (um deles pode ficar vazio: dinheiro de fora do app).
 * É o único caminho para criar ou mudar transferência, depósito, retirada, aporte e resgate.
 */
function gravarTransf(t, { date, de = '', para = '', val, desc = '', cof = false, q = 0 }) {
  const novo = !t, antes = t && { de: t.de, para: t.para, val: t.val, date: t.date };
  if (novo) { t = { id: newId() }; data.transf.push(t); }
  Object.assign(t, { date, de, para, val, desc });
  if (cof && mexeNaSobra(de, para)) t.cof = true; else delete t.cof;
  if (t.fat && !ehCartao(para)) delete t.fat;
  const mudou = novo || antes.de !== de || antes.para !== para || antes.val !== val || antes.date !== date;
  if (q) { delete t.qa; delete t.qs; delete t.qe; if (ehTesouro(contaById(para))) t.qe = q; else if (ehTesouro(contaById(de))) t.qs = q; }
  else if (mudou || t.qa || t.qe || t.qs) { delete t.qs; delete t.qe; delete t.qa; }
  [de, para].map(contaById).filter(ehTesouro).forEach((c) => completarTitulos(c));
  return t;
}
/** O lugar tem esse dinheiro? Vale para cofrinho e investimento; conta pode ficar negativa. */
function faltaDinheiro(de, val, t) {
  const c = ehGuardado(de);
  if (!c) return '';
  const tem = round2(contaSaldo(c).val + (t && t.de === de && t.date <= todayISO() ? t.val : 0));
  return val > tem + 0.004 ? `${c.nome} só tem ${fmt(tem)}` : '';
}
function openTransfer(opts = {}) {
  if (data.contas.length < 2) { toast('Cadastre pelo menos dois lugares para transferir', 'warn'); openContaForm(); return; }
  const t = opts.id ? data.transf.find((x) => x.id === opts.id) : null, de = t ? t.de : opts.de || '', para = t ? t.para : opts.para || '';
  openModal({
    id: 'transf', title: t ? 'Editar transferência' : 'Transferir', width: 460, body: `<form data-form="transf" id="transfForm" data-id="${t ? t.id : ''}" autocomplete="off" novalidate>
      <div class="field"><label for="tfVal">Quanto</label><input class="input input-money" id="tfVal" name="val" inputmode="decimal" placeholder="R$ 0,00" value="${t ? moneyInput(t.val) : ''}" autofocus></div>
      <div class="field"><label for="tfDe">Sai de</label><select class="input" id="tfDe" name="de" data-change="tf-lado">${lugaresOptions(de, { none: 'Escolha', cartao: !!ehCartao(de) })}</select></div>
      <div class="field"><label for="tfPara">Vai para</label><select class="input" id="tfPara" name="para" data-change="tf-lado">${lugaresOptions(para, { none: 'Escolha' })}</select></div>
      <div class="row-2 keep"><div class="field"><label for="tfDate">Dia</label><input class="input" type="date" id="tfDate" name="date" value="${t ? esc(t.date) : todayISO()}"></div>
        <div class="field"><label for="tfDesc">Motivo <span class="opt">(opcional)</span></label><input class="input" id="tfDesc" name="desc" maxlength="80" value="${esc(t ? t.desc : '')}"></div></div>
      <div data-extra></div></form>`,
    foot: `${t ? `<button type="button" class="btn btn-danger shrink" data-act="tf-del" data-id="${t.id}" title="Excluir" aria-label="Excluir transferência">${icon('trash', 'i-sm')}</button>` : ''}<button type="submit" class="btn btn-primary" form="transfForm">${t ? 'Salvar' : 'Transferir'}</button>`
  });
  pintarTransf();
}
/** Escolheu os dois lados: aparece só o que faz sentido para eles. */
function pintarTransf() {
  const f = $('#transfForm'), box = f && $('[data-extra]', f);
  if (!box) return;
  const de = f.de.value, para = f.para.value, t = data.transf.find((x) => x.id === +f.dataset.id), tes = [para, de].map(contaById).find(ehTesouro), chave = `${tes ? tes.id : ''}|${mexeNaSobra(de, para)}`;
  if (box.dataset.chave === chave) return;
  box.dataset.chave = chave;
  box.innerHTML = `${tes ? campoTitulos(tes, t && (t.qe || t.qs), t && t.qa) : ''}${de && para && mexeNaSobra(de, para) ? chaveHTML(ehGuardado(para) ? 'Tirar da sobra do mês' : 'Volta para a sobra do mês', '', `name="cof" ${!t || t.cof ? 'checked' : ''}`) : ''}`;
}
function saveTransfForm(f) {
  const de = f.de.value, para = f.para.value, val = parseMoney(f.val.value), t = data.transf.find((x) => x.id === +f.dataset.id), q = lerTitulos(f);
  if (!(val > 0)) return markInvalid(f.val, 'Informe um valor maior que zero');
  if (!contaById(de)) return markInvalid(f.de, 'Escolha de onde sai');
  if (!contaById(para)) return markInvalid(f.para, 'Escolha para onde vai');
  if (de === para) return markInvalid(f.para, 'Escolha um lugar diferente');
  if (q === null) return markInvalid(f.q, 'Quantidade inválida');
  const nao = faltaDinheiro(de, val, t);
  if (nao) return markInvalid(f.val, nao);
  const snap = snapshot();
  gravarTransf(t, { date: isISO(f.date.value) ? f.date.value : todayISO(), de, para, val, desc: str(f.desc.value), cof: !!(f.cof && f.cof.checked), q });
  save(); closeModal('transf'); renderAll(); refreshOpenModals(); atualizarTesouro();
  undoToast(`${fmt(val)} de ${contaNome(de)} para ${contaNome(para)}`, snap);
}
/** Cada movimento abre no formulário dele: pagamento de fatura, cofrinho, acerto ou entre dois lugares. */
function editarTransf(id) {
  const t = data.transf.find((x) => x.id === id);
  if (!t) return;
  const a = contaById(t.de), b = contaById(t.para);
  if (t.fat && ehCartao(t.para)) openPagarFatura(t.para, t.fat, id);
  else if (a && b) openTransfer({ id });
  else if ((a || b).tipo === 'conta' && !t.aj) openTransfSolta(t);
  else openCofreMov((a || b).id, !!a, t);
}

/* ─── Saldo previsto até um dia ────────────────────────────────────── */
const fimDoMes = (k) => `${k}-${pad2(daysInKey(k))}`;
/** Dia escolhido; sem escolha, o fim deste mês (ou do próximo, quando este já está acabando). */
const projAte = () => { const h = todayISO(), k = currentKey(); return isISO(ui.projAte) && ui.projAte > h ? ui.projAte : somaDias(h, 5) > fimDoMes(k) ? fimDoMes(shiftKey(k, 1)) : fimDoMes(k); };
/**
 * O saldo de hoje e o que ainda entra e sai até o dia: { hoje, itens: [{ date, nome, val, saldo }], final, menor, fora }.
 * c = só uma conta. Com uma conta só cadastrada, tudo é dela. fora = o que não diz de que conta sai.
 */
function projecao(ate, c) {
  const h = todayISO(), cur = currentKey(), contas = data.contas.filter((x) => x.tipo === 'conta'), unica = contas.length === 1 ? contas[0].id : '', ids = new Set((c ? [c] : contas).map((x) => x.id));
  const itens = [], hoje = round2(sum(c ? [c] : contas, (x) => contaSaldo(x).val));
  let fora = 0;
  const por = (date, nome, val, conta, at = '') => {
    if (!val || date > ate) return;
    const dono = contaById(conta) ? conta : unica;
    if (dono ? !ids.has(dono) : !!c) { if (!dono) fora = round2(fora + val); return; }
    itens.push({ date: date < h ? h : date, atraso: date < h ? date : '', nome, val: round2(val), at });
  };
  const meses = []; for (let k = cur; k <= ate.slice(0, 7); k = shiftKey(k, 1)) meses.push(k);
  // Já anotado com dia mais para a frente
  Object.entries(data.rendas).forEach(([k, l]) => { if (k >= cur) l.forEach((e) => { const d = isISO(e.date) ? e.date : `${k}-01`; if (d > h && !ehCartao(e.conta) && !ehGuardado(e.conta)) por(d, e.desc || 'Entrada', e.val, e.conta); }); });
  Object.entries(data.db).forEach(([k, l]) => { if (k >= cur) l.forEach((cat) => cat.transactions.forEach((t) => { const d = isISO(t.date) ? t.date : `${k}-01`; if (d > h && !ehCartao(t.conta) && !ehGuardado(t.conta)) por(d, nomeTx({ ...t, cat: cat.cat }), -t.val, t.conta, `data-act="edit-tx" data-k="${k}" data-cat="${cat.id}" data-tx="${t.id}"`); })); });
  data.transf.forEach((t) => {
    if (t.date <= h) return;
    [[t.de, -1], [t.para, 1]].forEach(([id, s]) => { const x = contaById(id); if (x && x.tipo === 'conta') por(t.date, t.desc || (s < 0 ? `Para ${contaNome(t.para) || 'fora do app'}` : `De ${contaNome(t.de) || 'fora do app'}`), s * t.val, id, `data-act="tf-edit" data-id="${t.id}"`); });
  });
  // Contas de todo mês, contas fixas e parcelas fora do cartão
  meses.forEach((k) => {
    ocorrencias(k).filter(falta).forEach((o) => { if (!ehCartao(o.r.conta)) por(o.ate, o.r.desc, o.r.kind === 'in' ? o.r.val : -o.r.val, o.r.conta, `data-act="rec-ver" data-id="${esc(o.r.id)}" data-k="${k}"`); });
    contasFixas(k).filter((f) => !f.ok && f.falta).forEach((f) => por(f.vence || fimDoMes(k), f.cat, -f.falta, '', f.previa || f.k !== ui.month ? '' : `data-act="cat-tx" data-id="${f.id}"`));
    importadasNoMes(k).forEach((p) => { if (k > cur && !ehCartao(p.conta)) por(fimDoMes(k), nomeTx({ desc: p.desc, cat: '' }), -p.val, p.conta); });
  });
  parcelasFuturas().forEach((p) => { if (!ehCartao(p.x.conta)) por(p.date, `${p.x.desc}, ${p.i} de ${p.x.n}`, -p.val, p.x.conta, `data-act="compra-ver" data-id="${esc(p.x.id)}"`); });
  // Faturas e o que ainda deve cair nelas: saem da conta escolhida no cartão
  cartoes().filter(temDatas).forEach((x) => faturasDo(x).forEach((f) => {
    const at = `data-act="fat-ver" data-id="${esc(x.id)}" data-f="${f.K}"`;
    if (f.falta > 0 && !['paga', 'antiga'].includes(f.estado)) por(f.vence, `Fatura ${x.nome}`, -f.falta, x.debita, at);
    if (f.tRecs > 0) por(f.vence, `Previsto cair no ${x.nome}`, -f.tRecs, x.debita, at);
  }));
  itens.sort((a, b) => a.date.localeCompare(b.date) || b.val - a.val);
  let s = hoje, menor = { val: hoje, date: h };
  itens.forEach((i) => { s = round2(s + i.val); i.saldo = s; });
  itens.forEach((i, n) => { if ((n === itens.length - 1 || itens[n + 1].date > i.date) && i.saldo < menor.val) menor = { val: i.saldo, date: i.date }; });      // vale o saldo no fim do dia
  return { ate, hoje, itens, entra: round2(sum(itens.filter((i) => i.val > 0), (i) => i.val)), sai: round2(-sum(itens.filter((i) => i.val < 0), (i) => i.val)), final: s, menor, fora };
}
function projecaoHTML(c) {
  const ate = projAte(), p = projecao(ate, c), k = currentKey(), h = todayISO(), falada = (d) => `${+d.slice(8)} de ${mesFalado(d.slice(0, 7))}`;
  const op = [[fimDoMes(k), `Fim de ${mesMin(k)}`], [somaDias(h, 30), '30 dias'], [fimDoMes(shiftKey(k, 1)), `Fim de ${mesMin(shiftKey(k, 1))}`]].filter(([d]) => d > h);
  const linha = (i) => { const d = `<span class="nome">${esc(i.nome)}<small>${i.atraso ? `era ${i.atraso.slice(0, 7) === currentKey() ? `dia ${+i.atraso.slice(8)}` : `${i.atraso.slice(8)}/${i.atraso.slice(5, 7)}`}, ainda não marcado` : fmtDay(i.date)}</small></span><span class="val ${i.val > 0 ? 'pos' : ''}">${i.val > 0 ? '+' : '−'}${money(Math.abs(i.val))}<small class="${i.saldo < 0 ? 'neg' : ''}">${money(i.saldo)}</small></span>`; return i.at ? `<button class="linha" ${i.at}>${d}</button>` : `<div class="linha">${d}</div>`; };
  return `<div class="abre"><div class="lbl">Em ${falada(ate)}</div><div class="num ${p.final < 0 ? 'neg' : ''}">${money(p.final)}</div></div>
    <div class="chips" role="group" aria-label="Até quando" style="margin:10px 0">${op.map(([d, l]) => `<button type="button" class="chip" data-act="proj-ate" data-d="${d}" aria-pressed="${d === ate}">${l}</button>`).join('')}<label class="chip chip-data"><span>Outro dia</span><input type="date" data-change="proj-ate" min="${somaDias(h, 1)}" max="${fimDoMes(shiftKey(k, 12))}" value="${ate}" aria-label="Escolher o dia"></label></div>
    ${p.menor.val < 0 ? `<div class="aviso c2"><span>Em ${falada(p.menor.date)} fica em ${money(p.menor.val)}</span></div>` : ''}
    <div class="linha"><span class="nome">Tem hoje</span><span class="val forte">${money(p.hoje)}</span></div>
    ${p.itens.map(linha).join('') || '<p class="hint" style="padding:12px 0">Nada para entrar ou sair até lá. Cadastre em Todo mês o que se repete.</p>'}
    ${p.fora ? `<p class="hint" style="padding:12px 0">Fora daqui: ${money(Math.abs(p.fora))} ${p.fora < 0 ? 'que saem' : 'que entram'} sem dizer de qual conta. <button type="button" class="link-btn" style="min-height:0;padding:0" data-act="proj-ver">Ver todas juntas</button></p>` : ''}`;
}
function openProjecao(id) {
  const c = contaById(id);
  openModal({ id: 'projecao', title: 'Saldo previsto', sub: c ? esc(c.nome) : data.contas.filter((x) => x.tipo === 'conta').length > 1 ? 'Todas as contas' : '', width: 460, body: `<div data-proj="${c ? esc(id) : ''}">${projecaoHTML(c)}</div>` });
}
function pintarProjecao() { const el = $('[data-proj]'); if (el) el.innerHTML = projecaoHTML(contaById(el.dataset.proj)); }

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  ir: (el) => go(el.dataset.v),
  'mov-tudo': (el) => { ui.movTudo = el.dataset.id; refreshOpenModals(); },
  'acertar-saldo': (el) => openAcerto(el.dataset.id),
  'ini-edit': (el) => openSaldoIni(el.dataset.id),
  'ini-del': () => saveSaldoIni($('#iniForm'), true),
  'tf-edit': (el) => editarTransf(+el.dataset.id),
  'proj-ver': (el) => openProjecao(el.dataset.id || ''),
  'proj-ate': (el) => { ui.projAte = el.dataset.d; renderAll(); refreshOpenModals(); }
});
Object.assign(FORMS, { acerto: (f) => saveAcerto(f), 'saldo-ini': (f) => saveSaldoIni(f) });
INPUTS.acerto = () => pintarAcerto();
Object.assign(CHANGES, {
  'tf-lado': () => pintarTransf(),
  'proj-ate': (el) => { if (isISO(el.value) && el.value > todayISO()) { ui.projAte = el.value; renderAll(); refreshOpenModals(); } }
});
