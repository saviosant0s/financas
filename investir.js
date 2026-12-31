'use strict';
/* =====================================================================
   INVESTIMENTOS — aba própria. Cada um é uma conta do tipo "invest" com
   "inv": { tipo: 'tesouro', titulo, venc, pu, puEm, taxa } ou { tipo: 'outro' }.
   Tesouro: a pessoa escolhe o título na lista oficial e o valor atual é
   quantidade × preço de venda do último dia útil (api/tesouro.js).
   Outro: a pessoa informa quanto vale quando quiser ("valores").
   Aportes e resgates são movimentos como os dos cofrinhos.
   ===================================================================== */
const investimentos = () => guardados().filter((c) => c.inv);
const ehTesouro = (c) => !!(c && c.inv && c.inv.tipo === 'tesouro');
const fmtTitulos = (q) => `${q.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${q > 1 ? 'títulos' : 'título'}`;

/* ─── Preços do Tesouro ────────────────────────────────────────────── */
/* Uma linha por dia útil, do mais antigo para o mais novo: [dia, preço de compra, preço de venda, taxa de venda]. */
const TESOURO = { lista: null, dias: new Map(), quando: new Map(), pedindo: new Map(), erro: false };
const PRECOS_KEY = 'fin-tesouro', chaveTitulo = (i) => `${i.titulo}|${i.venc}`;
async function pedirTesouro(params) {
  const r = await fetch(`/api/tesouro?${new URLSearchParams(params)}`);
  if (!r.ok) throw new Error('Tesouro indisponível');
  return r.json();
}
/** Títulos à venda e os que ainda têm preço: { em, titulos: [{ titulo, venc, nome, taxa, pu }] }. */
async function listaTesouro() {
  if (!TESOURO.lista) TESOURO.lista = await pedirTesouro({ lista: 1 });
  return TESOURO.lista;
}
const diasDoTitulo = (c) => (ehTesouro(c) && TESOURO.dias.get(chaveTitulo(c.inv))) || [];
/** Preço que valia no dia: o dele ou o do dia útil anterior. lado: 1 = compra, 2 = venda. */
function precoNoDia(dias, d, lado) {
  if (!dias.length) return 0;
  let a = 0, b = dias.length;
  while (a < b) { const m = (a + b) >> 1; if (dias[m][0] <= d) a = m + 1; else b = m; }
  return dias[Math.max(a - 1, 0)][lado];
}
/** Movimento sem quantidade: calcula pelo preço do dia. Refaz as calculadas, porque o preço do dia pode ter saído depois. Devolve true se mudou. */
function completarTitulos(c) {
  const dias = diasDoTitulo(c);
  let mudou = false;
  if (!dias.length) return false;
  data.transf.forEach((t) => {
    const lado = t.para === c.id ? 'qe' : t.de === c.id ? 'qs' : '';
    if (!lado || t.aj || (t[lado] && !t.qa) || !t.date || (t.qa && t.date < dias[0][0])) return;
    const pu = precoNoDia(dias, t.date, lado === 'qe' ? 1 : 2);
    if (!pu) return;
    let q = round6(t.val / pu); const r = round2(q);
    if (r && Math.abs(r - q) <= q * 0.004) q = r;                        // o Tesouro vende em centésimos de título
    if (t[lado] !== q) { t[lado] = q; t.qa = true; mudou = true; }
  });
  return mudou;
}
/** Traz o preço dos títulos da pessoa. Vai buscar no máximo uma vez a cada 3 horas; "so" pede um só, na hora. */
async function atualizarTesouro(so) {
  if (!booted || (fbUser && !DEMO && !nuvem.lida)) return;
  const l = (so ? [so] : investimentos()).filter(ehTesouro), dona = data;
  if (!l.length) return;
  const res = await Promise.all(l.map((c) => buscarDias(c)));
  if (dona !== data && !l.every((c) => contaById(c.id))) return;           // saiu da conta no meio
  let mudou = false, chegou = false;
  l.forEach((c0, i) => {
    const c = contaById(c0.id), dias = res[i];
    if (!c || !ehTesouro(c) || chaveTitulo(c.inv) !== chaveTitulo(c0.inv) || !dias) return;
    const u = dias.lista[dias.lista.length - 1];
    chegou = chegou || dias.nova;
    if (u && (c.inv.puEm !== u[0] || c.inv.pu !== u[2])) { Object.assign(c.inv, { pu: u[2], puEm: u[0], taxa: u[3] }); mudou = true; }
    if (completarTitulos(c)) mudou = true;
  });
  if (mudou) save();
  if (mudou || chegou) { renderAll(); refreshOpenModals(); }
}
/** { lista, nova } de um título, desde o primeiro movimento. null se não deu. */
async function buscarDias(c) {
  const k = chaveTitulo(c.inv), primeiro = movimentosDe(c).map((m) => m.date).filter(Boolean)[0] || todayISO(), desde = `${shiftKey(primeiro.slice(0, 7), -1)}-01`;
  if (!TESOURO.quando.size) try { Object.entries(JSON.parse(LS.get(PRECOS_KEY) || '{}')).forEach(([x, v]) => { TESOURO.dias.set(x, v.dias); TESOURO.quando.set(x, v); }); } catch (e) { /* começa sem nada */ }
  const q = TESOURO.quando.get(k), tem = TESOURO.dias.get(k);
  if (tem && q && q.desde <= desde && Date.now() - q.em < 3 * 36e5) return { lista: tem, nova: false };
  const id = `${k}|${desde}`;
  if (!TESOURO.pedindo.has(id)) TESOURO.pedindo.set(id, (DEMO && window.dadosTesouroDemo ? Promise.resolve(dadosTesouroDemo(desde)) : pedirTesouro({ titulo: c.inv.titulo, venc: c.inv.venc, desde })).finally(() => TESOURO.pedindo.delete(id)));
  try {
    const r = await TESOURO.pedindo.get(id);
    if (!r.dias.length) throw new Error('Sem preço');
    TESOURO.dias.set(k, r.dias); TESOURO.quando.set(k, { desde, em: Date.now() }); TESOURO.erro = false;
    const uso = new Set(investimentos().filter(ehTesouro).map((x) => chaveTitulo(x.inv)).concat(k));
    if (!DEMO) LS.set(PRECOS_KEY, JSON.stringify(Object.fromEntries([...TESOURO.quando].filter(([x]) => uso.has(x)).map(([x, v]) => [x, { desde: v.desde, em: v.em, dias: TESOURO.dias.get(x) }]))));
    return { lista: r.dias, nova: true };
  } catch (e) {
    const novo = !TESOURO.erro; TESOURO.erro = true;
    return tem ? { lista: tem, nova: novo } : null;
  }
}

/* ─── Quanto vale ──────────────────────────────────────────────────── */
/** Valor do investimento em um dia. */
function valorInvest(c, d = todayISO(), l = movimentosDe(c)) {
  const ms = l.filter((m) => !m.date || m.date <= d);
  if (ehTesouro(c)) {
    const dias = diasDoTitulo(c), pu = dias.length ? precoNoDia(dias, d, 2) : c.inv.pu || 0;
    return round2(pu ? sum(ms, (m) => (m.q ? m.q * pu : m.val)) : sum(ms, (m) => m.val));
  }
  // O último valor informado, mais o que entrou e saiu depois dele
  const v = Object.keys(c.valores || {}).filter((x) => x <= d).sort().pop();
  if (!v) return round2(sum(ms, (m) => m.val));
  return Math.max(round2(c.valores[v].v + sum(ms.filter((m) => m.date > v || (m.date === v && m.id > c.valores[v].n)), (m) => m.val)), 0);
}
/** { valor, aplicado, rendeu, pct, q } de hoje. aplicado = o que foi posto menos o que foi tirado. */
function resumoInvest(c, d = todayISO()) {
  const l = movimentosDe(c), ms = l.filter((m) => !m.date || m.date <= d), pos = round2(sum(ms.filter((m) => m.val > 0), (m) => m.val)), aplicado = round2(sum(ms, (m) => m.val)), valor = valorInvest(c, d, l), rendeu = round2(valor - aplicado);
  return { valor, aplicado, rendeu, pct: pos ? (rendeu / pos) * 100 : 0, q: round6(sum(ms, (m) => m.q || 0)) };
}
/** Pontos do gráfico: o valor e o que foi aplicado até cada dia. */
function investNoTempo(c) {
  const h = todayISO(), l = movimentosDe(c).filter((m) => m.date && m.date <= h), dias = new Set();
  if (!l.length) return { pts: [], base: [] };
  const ini = l[0].date;
  l.forEach((m) => dias.add(m.date));
  if (ehTesouro(c)) { diasDoTitulo(c).forEach((x) => { if (x[0] >= ini) dias.add(x[0]); }); if (!diasDoTitulo(c).length) dias.add(h); }
  else { Object.keys(c.valores || {}).forEach((x) => { if (x >= ini && x <= h) dias.add(x); }); dias.add(h); }
  let ds = [...dias].sort();
  if (ds.length > 200) { const p = ds.length / 180, fica = new Set(l.map((m) => m.date)); ds = ds.filter((x, i) => fica.has(x) || i === ds.length - 1 || Math.floor(i / p) !== Math.floor((i - 1) / p)); }
  return { pts: ds.map((x) => [x, valorInvest(c, x, l)]), base: ds.map((x) => [x, round2(sum(l.filter((m) => m.date <= x), (m) => m.val))]) };
}

/* ─── Telas ────────────────────────────────────────────────────────── */
const sinal = (v) => `${v < 0 ? '−' : '+'}${money(Math.abs(v))}`;
const fmtTaxa = (v) => `${Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const rendeuHTML = (r) => (Math.abs(r.rendeu) < 0.005 ? 'sem variação ainda' : `<span class="${r.rendeu < 0 ? 'neg' : 'pos'}">${sinal(r.rendeu)} (${r.rendeu < 0 ? '−' : '+'}${fmtTaxa(r.pct)})</span>`);
/** "IPCA + 7,47% ao ano", conforme o tipo do título. */
function taxaFalada(titulo, taxa) {
  if (taxa == null) return '';
  const n = norm(titulo), a = /igpm/.test(n) ? 'IGP-M' : /ipca|renda|educa/.test(n) ? 'IPCA' : /selic/.test(n) ? 'Selic' : '';
  return `${a ? `${a} ${taxa < 0 ? '−' : '+'} ` : ''}${fmtTaxa(taxa)} ao ano`;
}
function viewInvest() {
  const l = investimentos();
  if (!l.length) return `<section class="empty"><h3>Onde você investe?</h3><p>Escolha seu título do Tesouro Direto e o valor se atualiza sozinho. Os outros você atualiza quando quiser.</p><div class="actions"><button class="btn btn-primary" data-act="inv-novo">Novo investimento</button></div></section>`;
  const rs = l.map((c) => ({ c, r: resumoInvest(c) })), total = round2(sum(rs, (x) => x.r.valor)), posto = round2(sum(rs, (x) => x.r.aplicado)), rend = round2(total - posto);
  return `<div class="abre"><div class="lbl">Investido</div><div class="num">${money(total)}</div><p class="cofre-meta">${rendeuHTML({ rendeu: rend, pct: posto > 0 ? (rend / posto) * 100 : 0 })}</p></div>
    <section>${rs.map(({ c, r }) => `<button class="linha" data-act="cofre-ver" data-id="${esc(c.id)}"><span class="nome">${esc(c.nome)}<small>${rendeuHTML(r)}</small></span><span class="val forte">${money(r.valor)}</span></button>`).join('')}</section>
    <div class="toolbar"><button class="btn btn-secondary btn-sm" data-act="inv-novo">Novo investimento</button><button class="btn btn-secondary btn-sm" data-act="transfer">Transferir</button></div>`;
}
function investCorpoHTML(c) {
  const r = resumoInvest(c), g = investNoTempo(c), i = c.inv, tes = ehTesouro(c), at = `data-id="${esc(c.id)}"`;
  const valores = Object.entries(c.valores || {}).map(([d, x]) => ({ d, h: `<button class="linha" data-act="inv-valor" ${at} data-d="${d}"><span class="nome">Valor atualizado<small>${fmtDay(d)}</small></span><span class="val">${money(x.v)}</span></button>` }));
  const hist = linhasMov(c).concat(valores).sort((a, b) => (b.d || '').localeCompare(a.d || ''));
  const preco = !tes ? '' : i.pu ? `<p class="hint inv-preco">${r.q > 0 ? `${fmtTitulos(r.q)}, ` : ''}${money(i.pu)} cada em ${fmtDiaAno(i.puEm)}. ${esc(taxaFalada(i.titulo, i.taxa))}. Preço de resgate do Tesouro, antes do imposto.${TESOURO.erro ? ' Não consegui buscar um preço mais novo agora.' : ''}</p>` : `<p class="hint inv-preco">${TESOURO.erro ? 'Não consegui buscar o preço do Tesouro agora. Tento de novo mais tarde.' : 'Buscando o preço do Tesouro…'}</p>`;
  return `<div class="abre"><div class="lbl">Vale hoje</div><div class="num">${money(r.valor)}</div></div>
    <div class="duo" style="margin-top:10px"><div><span>Aplicado</span><b>${money(r.aplicado)}</b></div><div><span>Rendeu</span><b class="${r.rendeu < 0 ? 'neg' : ''}">${sinal(r.rendeu)}</b><small>${r.rendeu < 0 ? '−' : '+'}${fmtTaxa(r.pct)}</small></div></div>
    ${graficoHTML(`inv-${c.id}`, { pts: g.pts, base: g.base, nome: 'Valor', nomeBase: 'Aplicado' })}${preco}
    ${historicoHTML(c, hist, 'Nenhum aporte ainda.')}
    ${tes ? '' : `<button class="link-btn" data-act="inv-valor" ${at}>Atualizar o valor</button>`}`;
}

/* ─── Cadastro ─────────────────────────────────────────────────────── */
function openInvForm(id) {
  const c = contaById(id), tipo = c && c.inv && c.inv.tipo === 'outro' ? 'outro' : 'tesouro', seg = (v, l) => `<button type="button" data-act="inv-tipo" data-value="${v}" aria-pressed="${tipo === v}">${l}</button>`;
  openModal({ id: 'invform', title: c ? 'Editar investimento' : 'Novo investimento', width: 460, body: `<form data-form="invest" id="invForm" data-id="${c ? esc(c.id) : ''}" autocomplete="off" novalidate><input type="hidden" name="tipo" value="${tipo}">
      <div class="seg block" style="margin-bottom:16px" role="group" aria-label="Tipo">${seg('tesouro', 'Tesouro Direto')}${seg('outro', 'Outro')}</div>
      <div class="field" data-tes ${tipo === 'tesouro' ? '' : 'hidden'}><label for="ivTit">Qual título</label><select class="input" id="ivTit" name="titulo" data-change="inv-titulo"><option value="">Buscando os títulos…</option></select><span class="hint" data-taxa></span></div>
      <div class="field"><label for="ivNome">Nome</label><input class="input" id="ivNome" name="nome" maxlength="40" value="${esc(c ? c.nome : '')}" placeholder="Ex.: reserva"></div>
      ${c ? '' : `<div class="row-2 keep"><div class="field"><label for="ivVal">Quanto aplicou</label><div class="input-wrap"><span class="prefix">R$</span><input class="input" id="ivVal" name="val" inputmode="decimal" placeholder="0,00"></div></div>
        <div class="field"><label for="ivDate">Quando</label><input class="input" type="date" id="ivDate" name="date" max="${todayISO()}" value="${todayISO()}"></div></div>
      <div class="field" data-tes ${tipo === 'tesouro' ? '' : 'hidden'}><label for="ivQ">Quantos títulos <span class="opt">(opcional)</span></label><input class="input" id="ivQ" name="q" inputmode="decimal" placeholder="Pelo preço do dia"><span class="hint">Aplicou mais de uma vez? Ponha a primeira aqui e as outras depois.</span></div>
      <div class="field" data-outro ${tipo === 'outro' ? '' : 'hidden'}><label for="ivHoje">Vale hoje <span class="opt">(opcional)</span></label><div class="input-wrap"><span class="prefix">R$</span><input class="input" id="ivHoje" name="hoje" inputmode="decimal" placeholder="0,00"></div></div>`}
      ${c ? `<button type="button" class="link-btn" data-act="virar-cofre" data-id="${esc(c.id)}">Mover para os cofrinhos</button>` : ''}</form>`,
    foot: `${c ? `<button type="button" class="btn btn-danger shrink" data-act="conta-del" data-id="${esc(c.id)}" aria-label="Excluir investimento" title="Excluir investimento">${icon('trash', 'i-sm')}</button>` : ''}<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="invForm">Salvar</button>` });
  pintarTitulos();
}
/** Põe no formulário os títulos que o Tesouro publicou no último dia útil. */
async function pintarTitulos() {
  const c0 = $('#invForm') && contaById($('#invForm').dataset.id), atual = ehTesouro(c0) ? chaveTitulo(c0.inv) : '';
  let l = [];
  try { l = (DEMO && window.dadosTesouroDemo ? dadosTesouroDemo().lista : await listaTesouro()).titulos; } catch (e) { /* mostra o aviso abaixo */ }
  const f = $('#invForm'), sel = f && f.titulo;
  if (!sel) return;
  if (!l.length && !atual) { sel.innerHTML = '<option value="">Sem conexão com o Tesouro</option>'; $('[data-taxa]', f).innerHTML = 'Não consegui buscar os títulos. <button type="button" class="link-btn" style="min-height:0;padding:0" data-act="inv-titulos">Tentar de novo</button>'; return; }
  if (atual && !l.some((x) => chaveTitulo(x) === atual)) l = l.concat({ titulo: c0.inv.titulo, venc: c0.inv.venc, nome: `${c0.inv.titulo} ${c0.inv.venc.slice(0, 4)}`, taxa: c0.inv.taxa, pu: c0.inv.pu });
  const grupos = new Map(); l.forEach((x) => grupos.set(x.titulo, (grupos.get(x.titulo) || []).concat(x)));
  TESOURO.opcoes = l;
  sel.innerHTML = `<option value="">Escolha o seu</option>${[...grupos].map(([g, xs]) => `<optgroup label="${esc(g)}">${xs.map((x) => `<option value="${esc(chaveTitulo(x))}" ${chaveTitulo(x) === atual ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</optgroup>`).join('')}`;
  pintarTaxa();
}
function pintarTaxa() {
  const f = $('#invForm'), x = f && (TESOURO.opcoes || []).find((y) => chaveTitulo(y) === f.titulo.value);
  if (!f) return;
  $('[data-taxa]', f).textContent = x ? `Vence em ${x.venc.split('-').reverse().join('/')}.${x.pu ? ` Hoje rende ${taxaFalada(x.titulo, x.taxa)} e custa ${fmt(x.pu)}.` : ''}` : '';
  if (x && (!f.nome.value || f.nome.dataset.auto === f.nome.value)) { f.nome.value = x.nome.slice(0, 40); f.nome.dataset.auto = f.nome.value; }
}
/** Vira título do Tesouro: o saldo inicial passa a ser um aporte, para ter quantidade. */
function porTitulo(c, x) {
  if (c.saldoIni) { data.transf.push({ id: newId(), date: c.iniEm || todayISO(), de: c.saldoIni < 0 ? c.id : '', para: c.saldoIni > 0 ? c.id : '', val: Math.abs(c.saldoIni), desc: c.iniDesc || '' }); delete c.saldoIni; delete c.iniEm; delete c.iniDesc; }
  if (!ehTesouro(c) || chaveTitulo(c.inv) !== chaveTitulo(x)) data.transf.forEach((t) => { if ((t.de === c.id || t.para === c.id) && t.qa) { delete t.qa; delete t.qe; delete t.qs; } });
  if (!ehTesouro(c) || chaveTitulo(c.inv) !== chaveTitulo(x)) c.inv = { tipo: 'tesouro', titulo: x.titulo, venc: x.venc };
  delete c.valores;
}
function saveInvForm(f) {
  const nome = str(f.nome.value).slice(0, 40), tes = f.tipo.value === 'tesouro', x = tes && (TESOURO.opcoes || []).find((y) => chaveTitulo(y) === f.titulo.value), valor = (i) => (i && i.value.trim() ? parseMoney(i.value) : 0);
  if (tes && !x) return markInvalid(f.titulo, 'Escolha o título');
  if (!nome) return markInvalid(f.nome, 'Dê um nome para o investimento');
  if (nomeGuardadoUsado(nome, f.dataset.id)) return markInvalid(f.nome, 'Já existe um com esse nome');
  let c = contaById(f.dataset.id);
  const nova = !c, val = valor(f.val), vale = valor(f.hoje), q = lerTitulos(f), date = f.date && isISO(f.date.value) ? f.date.value : todayISO();
  if (nova && !(val > 0)) return markInvalid(f.val, 'Informe quanto aplicou');
  if (nova && date > todayISO()) return markInvalid(f.date, 'Esse dia ainda não chegou');
  if (tes && q === null) return markInvalid(f.q, 'Quantidade inválida');
  if (!(vale >= 0)) return markInvalid(f.hoje, 'Valor inválido');
  const snap = snapshot();
  if (nova) { c = { id: novoId('ct'), nome, tipo: 'invest', ext: [], inv: { tipo: 'outro' } }; data.contas.push(c); }
  c.nome = nome; delete c.meta;
  if (tes) porTitulo(c, x); else c.inv = { tipo: 'outro' };
  if (nova) gravarTransf(null, { date, para: c.id, val, q: tes ? q : 0 });
  if (nova && !tes && vale) informarValor(c, todayISO(), vale);
  completarTitulos(c);
  save(); closeModal('invform'); renderAll(); refreshOpenModals(); if (isOpen('settings')) reopenSettings();
  if (nova) { go('invest'); openCofre(c.id); } else atualizarTesouro(c);
  undoToast(`${nome} salvo`, snap);
}
/** Guarda quanto o investimento vale em um dia. O que já foi lançado até aqui está dentro desse valor. */
function informarValor(c, d, v) { c.valores = { ...(c.valores || {}), [d]: { v: round2(v), n: newId() } }; }
function openInvValor(id, d) {
  const c = contaById(id), x = c && d && (c.valores || {})[d];
  if (!c || ehTesouro(c)) return;
  openModal({ id: 'ajuste', title: 'Quanto vale?', sub: esc(c.nome), width: 420, body: `<form data-form="inv-valor" id="invValForm" data-id="${esc(id)}" data-d="${x ? d : ''}" autocomplete="off" novalidate>
      <div class="field"><label for="vlVal">Valor</label><input class="input input-money" id="vlVal" name="val" inputmode="decimal" placeholder="R$ 0,00" value="${moneyInput(x ? x.v : valorInvest(c))}" autofocus></div>
      <div class="field"><label for="vlDate">Dia</label><input class="input" type="date" id="vlDate" name="date" max="${todayISO()}" value="${x ? d : todayISO()}"></div></form>`,
    foot: `${x ? `<button type="button" class="btn btn-danger shrink" data-act="inv-valor-del" aria-label="Excluir" title="Excluir">${icon('trash', 'i-sm')}</button>` : ''}<button type="submit" class="btn btn-primary" form="invValForm">Salvar</button>` });
}
function saveInvValor(f, apagar) {
  const c = contaById(f.dataset.id), v = parseMoney(f.val.value), d = isISO(f.date.value) ? f.date.value : todayISO();
  if (!c) return;
  if (!apagar && !(v >= 0)) return markInvalid(f.val, 'Informe quanto vale');
  if (!apagar && d > todayISO()) return markInvalid(f.date, 'Esse dia ainda não chegou');
  const snap = snapshot();
  if (f.dataset.d) { c.valores = { ...c.valores }; delete c.valores[f.dataset.d]; if (!Object.keys(c.valores).length) delete c.valores; }
  if (!apagar) informarValor(c, d, v);
  save(); closeModal('ajuste'); renderAll(); refreshOpenModals();
  undoToast(apagar ? 'Valor excluído' : `${c.nome}: ${fmt(v)}`, snap);
}
/** Troca de lado: cofrinho vira investimento e vice-versa, com o histórico junto. */
function trocarGuardado(id, vira) {
  const c = contaById(id), snap = snapshot();
  if (!c) return;
  if (vira) { c.inv = { tipo: 'outro' }; delete c.meta; }
  else {
    const v = valorInvest(c);                                             // o saldo não muda: o que rendeu vira movimento
    delete c.inv; delete c.valores;
    data.transf.forEach((t) => { if (t.para === c.id) delete t.qe; if (t.de === c.id) delete t.qs; if (!t.qe && !t.qs) delete t.qa; });
    acertarSaldo(c, v, 'Rendimento');
  }
  save(); ['cofreform', 'invform', 'cofre'].forEach(closeModal); renderAll();
  if (vira) openInvForm(id); else openCofre(id);
  undoToast(vira ? `${c.nome} está em Investimentos` : `${c.nome} está nos Cofrinhos`, snap);
}

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  'inv-novo': () => { closePopover(); openInvForm(); },
  'inv-tipo': (el) => { const f = $('#invForm'); f.tipo.value = el.dataset.value; $$('[data-act="inv-tipo"]', f).forEach((b) => b.setAttribute('aria-pressed', String(b === el))); $$('[data-tes]', f).forEach((x) => { x.hidden = f.tipo.value !== 'tesouro'; }); $$('[data-outro]', f).forEach((x) => { x.hidden = f.tipo.value !== 'outro'; }); },
  'inv-titulos': () => { TESOURO.lista = null; $('#invForm').titulo.innerHTML = '<option value="">Buscando os títulos…</option>'; $('[data-taxa]', $('#invForm')).textContent = ''; pintarTitulos(); },
  'inv-valor': (el) => openInvValor(el.dataset.id, el.dataset.d),
  'inv-valor-del': () => saveInvValor($('#invValForm'), true),
  'virar-invest': (el) => trocarGuardado(el.dataset.id, true),
  'virar-cofre': (el) => trocarGuardado(el.dataset.id, false)
});
Object.assign(FORMS, { invest: (f) => saveInvForm(f), 'inv-valor': (f) => saveInvValor(f) });
CHANGES['inv-titulo'] = () => pintarTaxa();
