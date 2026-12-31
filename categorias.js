/* =====================================================================
   CATEGORIAS — criar, renomear, dar o tipo, ver mês a mês, juntar e excluir com destino.

   Quem decide para onde vai cada coisa é a pessoa: o app mostra o que parece
   repetido, mas nenhum destino vem escolhido e nada muda sem ela confirmar.
   Nenhuma função daqui apaga lançamento: ele troca de linha com o mesmo número.

   Usa as funções do index.html (nomeAtual, catItem, cats, save…) e o desenho de graficos.js.
   ===================================================================== */
'use strict';

/* ─── O que cada categoria tem ─────────────────────────────────────── */
/** Todas as categorias, com o que foi lançado em cada mês: { nome, tipo, n, total, meses: Map mês → valor, limite: tem limite ou é fixa neste mês em diante } */
function resumoCats() {
  const m = new Map(), cur = currentKey();
  const pega = (nome) => { const id = norm(nome); if (!m.has(id)) m.set(id, { id, nome, tipo: '', n: 0, total: 0, meses: new Map(), limite: false }); return m.get(id); };
  Object.keys(data.db).sort().forEach((k) => cats(k).forEach((c) => {
    const e = pega(c.cat);
    e.nome = c.cat; e.tipo = c.tipo || e.tipo;
    if (k >= cur && (c.plan != null || c.fixa)) e.limite = true;
    if (!c.transactions.length) return;
    e.n += c.transactions.length; e.total = round2(e.total + txTotal(c)); e.meses.set(k, round2((e.meses.get(k) || 0) + txTotal(c)));
  }));
  data.categorias.forEach((c) => { const e = pega(c.nome); e.nome = c.nome; e.tipo = c.tipo || e.tipo; e.feita = true; });
  return m;
}
const tipoDaCat = (nome) => { const n = norm(nome), c = knownCategories().find((x) => norm(x.name) === n); return c ? c.tipo : ''; };
const existeCat = (nome) => { const n = norm(nome); return knownCategories().find((x) => norm(x.name) === n); };
/** Média dos três meses antes de k. Só contam os meses com lançamento: mês em branco não é zero. */
function mediaCat(e, k) {
  const l = [1, 2, 3].map((i) => shiftKey(k, -i)).filter(temExtrato);
  return { n: l.length, val: l.length ? round2(sum(l, (m) => e.meses.get(m) || 0) / l.length) : 0 };
}
/** Quanto o mês passou da média, ou 0. Guardar mais que a média não é aviso, e transferência não é gasto. */
function passouDaMedia(e, k) {
  if (e.tipo === 'P' || isNeutral(e.tipo)) return 0;
  const m = mediaCat(e, k), d = round2((e.meses.get(k) || 0) - m.val);
  return m.val > 0 && d >= 1 ? d : 0;
}
/** Tudo que usa a categoria: é o que vai junto quando ela é juntada ou excluída. */
function usoDe(nome) {
  const n = norm(nome), txs = [], linhas = [];
  Object.keys(data.db).sort().forEach((k) => cats(k).forEach((c) => { if (norm(c.cat) !== n) return; linhas.push({ k, c }); c.transactions.forEach((t) => txs.push({ k, c, t })); }));
  return { txs, linhas, recs: data.recorrentes.filter((r) => r.kind === 'out' && norm(r.cat) === n), compras: data.compras.filter((x) => norm(x.cat) === n), regras: data.regras.filter((r) => r.kind !== 'in' && norm(r.cat) === n) };
}

/* ─── Mudanças: sempre em todos os meses ───────────────────────────── */
function garantirItem(nome) {
  let c = catItem(nome);
  if (!c) { const e = existeCat(nome); data.categorias.push(c = { id: novoId('cg'), nome: e ? e.name : nome, tipo: '', de: [] }); }
  return c;
}
/** A pessoa quer este nome para uma categoria própria: ele deixa de levar a outra. */
function soltarNome(nome) { const n = norm(nome); data.categorias.forEach((c) => { c.de = c.de.filter((x) => x.id !== n); }); }
function criarCat(nome, tipo) { soltarNome(nome); const c = garantirItem(nome); c.tipo = tipo; return c; }
/** Troca o nome em tudo que não é lançamento: regras, contas de todo mês, compras parceladas e combinados. */
function trocarNoResto(de, para, tipo) {
  const n = norm(de), u = usoDe(de);
  u.regras.concat(data.pessoas.filter((p) => norm(p.cat) === n)).forEach((r) => { r.cat = para; });
  u.recs.concat(u.compras).forEach((r) => { r.cat = para; if (tipo !== undefined) r.tipo = tipo; });
  Object.values(data.combinados).forEach((l) => {
    const x = l.find((y) => norm(y.cat) === n), ja = x && l.find((y) => y !== x && norm(y.cat) === norm(para));
    if (!x) return;
    if (!ja) { x.cat = para; return; }
    ja.de = round2(ja.de + x.de); ja.para = round2(ja.para + x.para);
    if (ja.antes != null && x.antes != null) ja.antes = round2(ja.antes + x.antes);
    l.splice(l.indexOf(x), 1);
  });
  data.ignorados = [...new Set(data.ignorados.filter((x) => x !== `cat:${n}`).map((x) => (/^dobro:/.test(x) && x.endsWith(`:${n}`) ? `${x.slice(0, -n.length)}${norm(para)}` : x)))];
}
function renomearCat(nome, novo) {
  const n = norm(nome), item = garantirItem(nome);
  if (n !== norm(novo)) soltarNome(novo);
  usoDe(nome).linhas.forEach(({ c }) => { c.cat = novo; });
  trocarNoResto(nome, novo);
  if (n !== norm(novo)) item.de = item.de.filter((x) => x.id !== n).concat({ id: n, nome, tipo: '' });
  item.nome = novo;
}
function definirTipo(nome, tipo) {
  const u = usoDe(nome);
  garantirItem(nome).tipo = tipo;
  u.linhas.forEach(({ c }) => { c.tipo = tipo; });
  u.recs.concat(u.compras).forEach((r) => { r.tipo = tipo; });
}
/** Linha da categoria no mês. Mês que já passou não ganha limite: só recebe o lançamento. */
function linhaNoMes(k, nome) {
  if (k >= currentKey()) return makeCat(k, nome, tipoDaCat(nome));
  let c = findCatByName(k, nome);
  if (!c) { const e = existeCat(nomeAtual(nome)); catsMut(k).push(c = { id: newId(), cat: e ? e.name : nomeAtual(nome), plan: null, banco: '', tipo: e ? e.tipo : '', done: false, fixa: false, transactions: [] }); }
  return c;
}
/**
 * Leva a categoria inteira para outra e faz o nome antigo levar à nova, para a repetida não voltar na próxima importação.
 * Cada lançamento guarda de onde veio (era), então dá para separar depois.
 */
function levarCat(nome, para) {
  const n = norm(nome), tipoVelho = tipoDaCat(nome), alvo = garantirItem(para), tipo = tipoDaCat(alvo.nome), antigo = catItem(nome);
  usoDe(nome).linhas.forEach(({ k, c }) => {
    c.transactions.forEach((t) => { if (!t.era) t.era = c.cat; });
    const d = cats(k).find((x) => x !== c && norm(x.cat) === norm(alvo.nome));
    if (!d) { c.cat = alvo.nome; c.tipo = tipo; if (isNeutral(tipo)) { c.plan = null; c.fixa = false; delete c.dia; } return; }
    d.transactions = d.transactions.concat(c.transactions);
    if (d.plan != null && c.plan != null) d.plan = round2(d.plan + c.plan);
    data.db[k] = cats(k).filter((x) => x !== c);
  });
  trocarNoResto(nome, alvo.nome, tipo);
  alvo.de = alvo.de.concat(antigo ? antigo.de : [], { id: n, nome: antigo ? antigo.nome : nome, tipo: tipoVelho, j: true });
  data.categorias = data.categorias.filter((c) => c !== antigo);
}
/** Muda alguns lançamentos de categoria. O resto fica onde está. lembrar: os próximos do mesmo lugar vão para lá também. */
function moverTxs(l, para, lembrar) {
  const nome = nomeAtual(para), tipo = tipoDaCat(nome);
  l.forEach(({ k, c, t }) => {
    const d = linhaNoMes(k, nome);
    if (d === c) return;
    c.transactions = c.transactions.filter((x) => x !== t);
    d.transactions.push(t);
    limparCatVazia(k, c);
    // A conta de todo mês e a compra parcelada vão junto: as próximas têm que cair no mesmo lugar
    [t.rec && data.recorrentes.find((r) => r.id === t.rec), t.compra && compraById(t.compra)].forEach((r) => { if (r) { r.cat = nome; r.tipo = tipo; } });
    const p = lembrar && pessoaById(t.quem);
    if (p) p.cat = nome; else if (lembrar) rememberRule(t.desc, 'out', nome);
  });
}
/** Desfaz uma junção antiga: volta o que veio de lá, com o tipo que tinha. */
function separarCat(nome, id) {
  const alvo = catItem(nome), x = alvo && alvo.de.find((y) => y.id === id);
  if (!x) return 0;
  const l = usoDe(nome).txs.filter(({ t }) => t.era && norm(t.era) === id), lugares = new Set(l.map(({ t }) => merchantKey(t.desc)).filter(Boolean));
  alvo.de = alvo.de.filter((y) => y !== x);
  criarCat(x.nome, x.tipo);
  moverTxs(l, x.nome, false);
  l.forEach(({ t }) => { delete t.era; });
  data.regras.forEach((r) => { if (r.kind !== 'in' && norm(r.cat) === norm(nome) && lugares.has(r.k)) r.cat = x.nome; });
  return l.length;
}
/** Categoria sem nada dentro: sai de todos os meses, com o limite e as regras dela. */
function apagarCatVazia(nome) {
  const n = norm(nome), u = usoDe(nome);
  if (u.txs.length || u.recs.length || u.compras.length) return false;
  u.linhas.forEach(({ k, c }) => { data.db[k] = cats(k).filter((x) => x !== c); if (!data.db[k].length) delete data.db[k]; });
  data.regras = data.regras.filter((r) => !u.regras.includes(r));
  data.pessoas.forEach((p) => { if (norm(p.cat) === n) p.cat = ''; });
  Object.keys(data.combinados).forEach((k) => { data.combinados[k] = data.combinados[k].filter((x) => norm(x.cat) !== n); if (!data.combinados[k].length) delete data.combinados[k]; });
  data.categorias = data.categorias.filter((c) => norm(c.nome) !== n);
  return true;
}

/* ─── O que parece repetido, genérico ou sem categoria ─────────────── */
const SEM_CAT = /^(sem categoria|sem nome|outros?( gastos)?|diversos|gerais|geral|nao categorizado|a classificar)$/;
const GENERICA = /^(compras?|gastos?( extras?)?|variados|extras?)$/;
/* Nomes que costumam ser a mesma coisa. Serve só para mostrar juntos */
const PARECIDAS = [
  /\b(super|hiper)?mercado\b|\balimentacao\b|\bfeira\b|\bcompras do mes\b/, /restaurante|delivery|ifood|lanche|comer fora/,
  /tesouro|investimento|\bcdb\b|renda fixa|\bacoes\b|poupanca|aplicac/, /\brdb\b|caixinha|cofrinho|transferencia|pagamento de fatura|resgate/,
  /transporte|\buber\b|gasolina|combustivel/, /assinatura|streaming/, /\bsaude\b|farmacia|remedio/, /educacao|faculdade|escola|\bcursos?\b/
];
const MUDA_DE_LUGAR = 3;                   // a família de rdb e transferência
const raizCat = (id) => id.split(' ').map((w) => w.replace(/(oes|ao)$/, 'ao').replace(/s$/, '')).join(' ');
/** Categorias que talvez a pessoa queira arrumar: [{ e, por }]. O app só mostra. */
function dicasCats(R = [...resumoCats().values()]) {
  const vivas = R.filter((e) => e.n || e.limite).sort((a, b) => b.n - a.n || b.total - a.total), out = [];
  const familia = (e) => PARECIDAS.findIndex((re) => re.test(e.id));
  vivas.forEach((e) => {
    if (SEM_CAT.test(e.id) || data.ignorados.includes(`cat:${e.id}`)) return;
    const f = familia(e), iguais = vivas.filter((x) => x !== e && !SEM_CAT.test(x.id) && (raizCat(x.id) === raizCat(e.id) || (f >= 0 && familia(x) === f))), maior = iguais.find((x) => vivas.indexOf(x) < vivas.indexOf(e));
    const por = maior ? `parecida com ${maior.nome}` : f === MUDA_DE_LUGAR && !isNeutral(e.tipo) ? 'costuma ser transferência' : GENERICA.test(e.id) ? 'nome que serve para tudo' : '';
    if (por) out.push({ e, por });
  });
  return out;
}
const semCategoria = (R = [...resumoCats().values()]) => R.filter((e) => e.n && SEM_CAT.test(e.id));

/* ─── A tela ───────────────────────────────────────────────────────── */
const ORDEM_TIPOS = ['N', 'D', 'P', 'T', 'E', ''];
const tipoFalado = (t) => (t ? TIPOS[t].label : 'Sem tipo');
function viewCategorias() {
  const k = currentKey(), R = [...resumoCats().values()], velho = shiftKey(k, -6);
  const novo = `<button class="btn btn-secondary btn-sm" data-act="cat-nova">${icon('plus', 'i-sm')}Nova categoria</button>`;
  if (!R.length) return `<section class="empty"><h3>Nenhuma categoria ainda</h3><p>Elas aparecem quando você anota um gasto. Se quiser, crie as suas agora.</p><div class="actions"><button class="btn btn-primary" data-act="cat-nova">Nova categoria</button></div></section>`;
  const paradas = R.filter((e) => e.n && !e.limite && ![...e.meses.keys()].some((m) => m >= velho)), vivas = R.filter((e) => !paradas.includes(e));
  const linha = (e) => {
    const passou = passouDaMedia(e, k), m = mediaCat(e, k), v = e.meses.get(k) || 0;
    const sub = passou ? `<small class="neg">${money(passou)} acima da média</small>` : m.val ? `<small>média de ${money(m.val)}</small>` : '';
    return `<button class="linha" data-act="cat-ver" data-nome="${esc(e.nome)}"><span class="nome">${esc(e.nome)}${sub}</span><span class="val">${v ? money(v) : '<span class="muted">nada</span>'}</span>${icon('chev-r', 'i-sm')}</button>`;
  };
  const grupo = (t) => {
    const l = vivas.filter((e) => e.tipo === t).sort((a, b) => (b.meses.get(k) || 0) - (a.meses.get(k) || 0) || b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
    return l.length ? `<section><div class="section-head"><h2 class="section-title">${tipoFalado(t)}</h2><span class="lado">${isNeutral(t) ? 'não conta como gasto' : money(sum(l, (e) => e.meses.get(k) || 0))}</span></div>${l.map(linha).join('')}</section>` : '';
  };
  const sem = sum(semCategoria(R), (e) => e.n), dicas = dicasCats(R).length, semTipo = R.filter((e) => !e.tipo && e.n).length;
  const arrumar = sem || dicas || semTipo ? `<button class="linha prox arrumar" data-act="cat-arrumar"><span class="nome">Arrumar categorias<small>${[sem ? plural(sem, 'lançamento sem categoria', 'lançamentos sem categoria') : '', dicas ? plural(dicas, 'categoria para olhar', 'categorias para olhar') : '', semTipo && !sem && !dicas ? plural(semTipo, 'sem tipo', 'sem tipo') : ''].filter(Boolean).join(', ')}</small></span>${icon('chev-r', 'i-sm')}</button>` : '';
  return `<div class="toolbar" style="margin-top:0">${novo}<span class="grow"></span><span class="muted">${mesMin(k)}</span></div>${arrumar}
    ${ORDEM_TIPOS.map(grupo).join('')}
    ${paradas.length ? `<details class="mais section" data-lembrar="catsParadas" ${ui.catsParadasAberta ? 'open' : ''}><summary>Sem uso há mais de 6 meses${icon('chev-d')}</summary>${paradas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(linha).join('')}</details>` : ''}`;
}

/* ─── Uma categoria por dentro ─────────────────────────────────────── */
let catVer = null;      // { nome, per: 6 | 12 | 0 (tudo), k: mês aberto }
function openCatVer(nome) {
  const e = resumoCats().get(norm(nomeAtual(nome))), cur = currentKey();
  if (!e) return;
  const com = [...e.meses.keys()].filter((k) => k <= cur).sort();
  catVer = { nome: e.nome, per: 6, k: e.meses.has(cur) || !com.length ? cur : com[com.length - 1] };
  while (catVer.per && catVer.k < shiftKey(cur, -(catVer.per - 1))) catVer.per = catVer.per === 6 ? 12 : 0;
  openModal({ id: 'catver', title: esc(e.nome), sub: esc(tipoFalado(e.tipo)), width: 560, body: `<div data-catver>${catVerHTML(e)}</div>`,
    foot: `<button type="button" class="btn btn-danger shrink" data-act="cat-excluir" aria-label="Excluir categoria" title="Excluir">${icon('trash', 'i-sm')}</button><button type="button" class="btn btn-secondary" data-act="cat-juntar">Juntar em outra</button><button type="button" class="btn btn-primary" data-act="cat-editar">Editar</button>` });
  rolarCols($('[data-catver]'));
}
function refreshCatVer() {
  const e = catVer && resumoCats().get(norm(nomeAtual(catVer.nome))), box = $('[data-catver]');
  if (!e) { closeModal('catver'); return; }
  catVer.nome = e.nome;
  const t = $('#m-catver-title');
  t.innerHTML = `${esc(e.nome)}<span class="sub">${esc(tipoFalado(e.tipo))}</span>`;
  box.innerHTML = catVerHTML(e);
  rolarCols(box);
}
/** Com muitos meses o gráfico rola de lado: o mês aberto fica à vista. */
function rolarCols(box) { const l = $('.gr.demais .gr-cols', box), b = l && $('[aria-pressed="true"]', l); if (b) l.scrollLeft = b.offsetLeft - l.offsetLeft - l.clientWidth / 2; }
/** Meses do período, do mais antigo ao mais novo. */
function mesesCatVer(e) {
  const cur = currentKey(), com = [...e.meses.keys()].sort(), fim = com.length && com[com.length - 1] > cur ? com[com.length - 1] : cur;
  const ini = catVer.per ? shiftKey(cur, -(catVer.per - 1)) : com[0] && com[0] < cur ? com[0] : cur;
  return Array.from({ length: monthsBetween(ini, fim) + 1 }, (_, i) => shiftKey(ini, i));
}
function catVerHTML(e) {
  const { k, per } = catVer, meses = mesesCatVer(e), v = e.meses.get(k) || 0, m = mediaCat(e, k), passou = passouDaMedia(e, k);
  const seg = (n, l) => `<button type="button" data-act="cat-per" data-n="${n}" aria-pressed="${per === n}">${l}</button>`;
  const txs = cats(k).filter((c) => norm(c.cat) === e.id).flatMap((c) => c.transactions.map((t) => ({ ...t, catId: c.id, cat: c.cat, tipo: c.tipo })));
  const cols = meses.map((x) => ({ k: x, vazio: !temExtrato(x) && !e.meses.has(x), v: [{ val: e.meses.get(x) || 0, cls: 'um' }], fala: `${mesFalado(x)}: ${fmt(e.meses.get(x) || 0)}` }));
  const juntas = (catItem(e.nome) || { de: [] }).de.filter((x) => x.j);
  return `<div class="abre"><div class="lbl">Em ${mesFalado(k)}</div><div class="num">${money(v)}</div>
      ${passou ? `<p class="passou-media">${icon('alert', 'i-sm')}<span>${money(passou)} acima da média</span></p>` : ''}</div>
    <div class="duo"><div><span>${m.n === 1 ? 'Média (1 mês)' : m.n === 2 ? 'Média de 2 meses' : 'Média de 3 meses'}</span><b>${m.n ? money(m.val) : '<span class="muted">sem dados</span>'}</b><small>${m.n ? `antes de ${mesMin(k)}` : ''}</small></div><div><span>Total do período</span><b>${money(sum(meses, (x) => e.meses.get(x) || 0))}</b><small>${plural(meses.length, 'mês', 'meses')}</small></div></div>
    <div class="toolbar"><div class="seg" role="group" aria-label="Período">${seg(6, '6 meses')}${seg(12, '12 meses')}${seg(0, 'Tudo')}</div></div>
    ${colunasHTML({ id: 'catver', cols, sel: k, nome: `${e.nome}, mês a mês` })}
    <div class="section-head"><h3 class="section-title">Lançamentos de ${mesFalado(k)}</h3></div>
    ${txs.length ? sortTxRecent(txs).map((t) => txRowHTML(t, k, { showDate: true })).join('') : `<p class="hint">${cols.some((c) => c.k === k && c.vazio) ? 'Nada foi anotado neste mês.' : 'Nenhum nesta categoria.'}</p>`}
    ${e.n ? `<button type="button" class="link-btn" data-act="cat-reclas">Mudar lançamentos de categoria</button>` : ''}
    ${juntas.length ? `<div class="section-head"><h3 class="section-title">Juntas aqui</h3></div>${juntas.map((x) => `<div class="linha"><span class="nome">${esc(x.nome)}</span><button type="button" class="btn btn-secondary btn-sm" data-act="cat-separar" data-id="${esc(x.id)}">Separar</button></div>`).join('')}` : ''}`;
}

/* ─── Criar e editar ───────────────────────────────────────────────── */
/** nome vazio = categoria nova. depois: o que fazer com o nome criado. */
let depoisDeCriar = null;
function openCatEdit(nome = '', depois = null) {
  const tipo = nome ? tipoDaCat(nome) : '', temE = tipo === 'E' || knownCategories().some((c) => c.tipo === 'E');
  depoisDeCriar = depois;
  openModal({ id: 'catedit', title: nome ? 'Editar categoria' : 'Nova categoria', width: 440, body: `<form data-form="catedit" id="catEditForm" data-nome="${esc(nome)}" autocomplete="off" novalidate>
      <div class="field"><label for="ceNome">Nome</label><input class="input" id="ceNome" name="nome" maxlength="60" value="${esc(nome)}" placeholder="Ex.: Mercado" ${nome ? '' : 'autofocus'}></div>
      <div class="field"><span class="label">Tipo</span><input type="hidden" name="tipo" value="${tipo}">${segTipoHTML(tipo, temE)}</div>
      <p class="hint" data-efeito-tipo></p></form>`,
    foot: `<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="catEditForm">${nome ? 'Salvar' : 'Criar'}</button>` });
  pintarCatEdit();
}
const segTipoHTML = (tipo, temE) => `<div class="seg block dois" data-seg="tipo" role="group" aria-label="Tipo da categoria">${['N', 'D', 'P', 'T'].concat(temE ? 'E' : []).map((t) => `<button type="button" data-act="seg" data-value="${t}" aria-pressed="${tipo === t}">${TIPOS[t].label}</button>`).join('')}</div>`;
/** O que muda no total se a categoria passar a contar, ou deixar de contar, como gasto. */
function efeitoNoTotal(txs, tipo) {
  const antes = sum(txs.filter(({ c }) => !isNeutral(c.tipo)), ({ t }) => t.val), depois = isNeutral(tipo) ? 0 : sum(txs, ({ t }) => t.val);
  return round2(depois - antes);
}
function pintarCatEdit() {
  const f = $('#catEditForm');
  if (!f) return;
  const nome = f.dataset.nome, tipo = f.tipo.value, d = nome && tipo !== tipoDaCat(nome) ? efeitoNoTotal(usoDe(nome).txs, tipo) : 0;
  $('[data-efeito-tipo]', f).innerHTML = isNeutral(tipo) ? `Não conta como gasto.${d ? ` O total dos seus meses cai ${money(-d)}.` : ''}` : d > 0 ? `Volta a contar como gasto: ${money(d)} a mais no total dos seus meses.` : nome ? 'Vale para todos os meses.' : '';
}
async function saveCatEdit(f) {
  const nome = str(f.nome.value).replace(/\s+/g, ' '), velho = f.dataset.nome, tipo = f.tipo.value, ja = nome && existeCat(nome);
  if (!nome) return markInvalid(f.nome, 'Dê um nome à categoria');
  if (!velho && !tipo) return void toast('Escolha o tipo', 'error');
  if (ja && norm(nome) !== norm(velho)) {
    if (!velho) return markInvalid(f.nome, 'Já existe uma categoria com esse nome');
    const ok = await confirmDialog({ title: `Já existe ${ja.name}`, text: `Para as duas virarem uma só, junte ${velho} em outra. Você escolhe o destino e vê o que muda antes.`, confirm: 'Ver como fica' });
    if (ok) { closeModal('catedit'); openLevar(velho); }
    return;
  }
  const snap = snapshot();
  if (!velho) {
    criarCat(nome, tipo);
    save(); closeModal('catedit'); renderAll();
    if (depoisDeCriar) { depoisDeCriar(nome); depoisDeCriar = null; } else undoToast(`${nome} criada`, snap);
    return;
  }
  const mudouTipo = tipo !== tipoDaCat(velho);
  if (nome === velho && !mudouTipo) { closeModal('catedit'); return; }
  if (nome !== velho) renomearCat(velho, nome);
  if (mudouTipo) definirTipo(nome, tipo);
  if (catVer && norm(catVer.nome) === norm(velho)) catVer.nome = nome;
  save(); closeModal('catedit'); renderAll(); refreshOpenModals();
  undoToast(nome !== velho ? `${velho} agora é ${nome}, em todos os meses` : `${nome}: ${tipoFalado(tipo).toLowerCase()}, em todos os meses`, snap);
}

/* ─── Para onde vai: juntar ou excluir ─────────────────────────────── */
/** <option>s de destino, por tipo. Nada vem escolhido. */
function destinosHTML(fora, sel, vazio, nova = false) {
  const l = knownCategories().filter((c) => !fora.includes(norm(c.name)));
  return `<option value="">${vazio}</option>` + ORDEM_TIPOS.map((t) => { const g = l.filter((c) => (c.tipo || '') === t).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')); return g.length ? `<optgroup label="${tipoFalado(t)}">${g.map((c) => `<option value="${esc(c.name)}" ${sel && norm(sel) === norm(c.name) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>` : ''; }).join('') + (nova ? '<option value="__nova">Criar outra categoria</option>' : '');
}
/** Lançamentos juntos por lugar, do maior para o menor. */
function porLugar(txs) {
  const m = new Map();
  txs.forEach((x) => { const l = lugarDe({ ...x.t, cat: x.c.cat }); if (!m.has(l.id)) m.set(l.id, { id: l.id, nome: l.semNome ? 'Sem descrição' : l.nome, l: [], val: 0 }); const g = m.get(l.id); g.l.push(x); g.val = round2(g.val + x.t.val); });
  return [...m.values()].sort((a, b) => b.val - a.val);
}
let levar = null;       // { nome, modo: 'juntar' | 'excluir', para, fica: Set de lugares que não vão, k: mês dos Limites de onde veio }
function openLevar(nome, modo = 'juntar', k = '') {
  const u = usoDe(nome), grupos = modo === 'juntar' ? porLugar(u.txs) : [], linha = k && findCatByName(k, nome);
  levar = { nome, modo, para: '', fica: new Set(), k };
  const quais = grupos.length > 1 ? `<details class="mais"><summary>Escolher quais lançamentos vão${icon('chev-d')}</summary><div class="so-estes">${grupos.map((g) => `<label class="linha"><input type="checkbox" checked data-change="levar-lugar" data-id="${esc(g.id)}"><span class="nome">${esc(g.nome)}<small>${plural(g.l.length, 'lançamento', 'lançamentos')}</small></span><span class="val">${money(g.val)}</span></label>`).join('')}</div></details>` : '';
  openModal({ id: 'levar', title: `${modo === 'excluir' ? 'Excluir' : 'Juntar'} ${esc(nome)}`, sub: 'Nada é apagado. Você escolhe para onde vai.', width: 460, body: `<form data-form="levar" id="levarForm" autocomplete="off" novalidate>
      <div class="field"><label for="lvPara">${modo === 'excluir' ? `Para onde vai o que está em ${esc(nome)}` : 'Para onde vai'}</label><select class="input" id="lvPara" name="para" data-change="levar-para">${destinosHTML([norm(nome)], '', 'Escolha a categoria', true)}</select></div>
      <div data-efeito aria-live="polite"></div>${quais}
      ${linha && (linha.plan != null || linha.fixa) ? `<button type="button" class="link-btn" data-act="cat-so-limite" data-k="${k}" data-id="${linha.id}">Só tirar o limite de ${mesMin(k)}</button>` : ''}</form>`,
    foot: `<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn ${modo === 'excluir' ? 'btn-danger' : 'btn-primary'}" form="levarForm" data-levar-ok disabled>${modo === 'excluir' ? 'Excluir' : 'Juntar'}</button>` });
}
/** O que vai mudar, antes de confirmar. */
function efeitoLevar() {
  const { nome, para, fica } = levar, u = usoDe(nome), vao = porLugar(u.txs).filter((g) => !fica.has(g.id)).flatMap((g) => g.l), tudo = !fica.size, tipo = tipoDaCat(para), n = norm(para), cur = currentKey();
  const conta = (k, c) => !isNeutral((cats(k).find((x) => norm(x.cat) === n) || { tipo }).tipo), d = round2(sum(vao.filter(({ k, c }) => conta(k, c)), ({ t }) => t.val) - sum(vao.filter(({ c }) => !isNeutral(c.tipo)), ({ t }) => t.val));
  const aqui = findCatByName(cur, nome), la = findCatByName(cur, para);
  const limite = !tudo || !aqui || (aqui.plan == null && !aqui.fixa) ? '' : isNeutral(tipo) || (la && la.plan == null) ? 'sai' : !la ? '' : `soma ${money(aqui.plan + la.plan)}`;
  return { vao, tudo, tipo, d, limite, ficam: u.txs.length - vao.length, solta: tudo && aqui && aqui.fixa && (isNeutral(tipo) || (la && !la.fixa)), recs: tudo ? u.recs.length : 0, compras: tudo ? u.compras.length : 0 };
}
function pintarLevar() {
  const f = $('#levarForm'), ok = $('[data-levar-ok]');
  if (!f) return;
  const { nome, modo, para } = levar, box = $('[data-efeito]', f);
  ok.disabled = !para;
  if (!para) { box.innerHTML = ''; ok.textContent = modo === 'excluir' ? 'Excluir' : 'Juntar'; return; }
  const x = efeitoLevar(), linha = (a, b, small = '') => `<div class="linha"><span class="nome">${a}${small ? `<small>${small}</small>` : ''}</span><span class="val">${b}</span></div>`;
  const ks = x.vao.map((v) => v.k).sort(), quando = !ks.length ? '' : ks[0] === ks[ks.length - 1] ? mesFalado(ks[0]) : `de ${mesFalado(ks[0])} a ${mesFalado(ks[ks.length - 1])}`;
  box.innerHTML = linha('Lançamentos que mudam', x.vao.length, quando)
    + (x.ficam ? linha(`Ficam em ${esc(nome)}`, x.ficam) : '')
    + linha('Total gasto', x.d ? `${x.d < 0 ? 'cai' : 'sobe'} ${money(Math.abs(x.d))}` : 'não muda', isNeutral(x.tipo) && x.d ? `${tipoFalado(x.tipo).toLowerCase()} não conta como gasto` : '')
    + (x.limite ? linha(`Limite de ${mesMin(currentKey())}`, x.limite) : '')
    + (x.solta ? linha('Conta de todo mês', 'sai da lista') : '')
    + (x.recs || x.compras ? linha('Vão junto', '', [x.recs ? plural(x.recs, 'conta de todo mês', 'contas de todo mês') : '', x.compras ? plural(x.compras, 'compra parcelada', 'compras parceladas') : ''].filter(Boolean).join(' e ')) : '');
  if (!x.vao.length && x.ficam) ok.disabled = true;
  ok.textContent = !x.tudo ? `Levar ${x.vao.length}` : modo === 'excluir' ? 'Excluir e levar' : 'Juntar';
}
function saveLevar() {
  const { nome, modo, para } = levar;
  if (!para || !existeCat(para)) return void toast('Escolha para onde vai', 'error');
  const snap = snapshot(), x = efeitoLevar(), n = x.vao.length;
  if (x.tudo) levarCat(nome, para); else moverTxs(x.vao, para, true);
  save(); closeModal('levar');
  if (x.tudo) ['catver', 'cat', 'cattx'].forEach((m) => closeModal(m));
  renderAll(); refreshOpenModals();
  const quantos = n ? plural(n, 'lançamento', 'lançamentos') : '';
  undoToast(modo === 'excluir' ? `${nome} excluída${n ? `. ${quantos} em ${para}` : ''}` : x.tudo ? `${nome} agora é ${para}${n ? `: ${quantos}` : ''}` : `${quantos} em ${para}`, snap);
}
/** Excluir: vazia sai direto, com algo dentro precisa de um destino. k = mês dos Limites, quando veio de lá. */
async function excluirCat(nome, k = '') {
  const u = usoDe(nome);
  if (u.txs.length || u.recs.length || u.compras.length) { openLevar(nome, 'excluir', k); return; }
  const lim = u.linhas.some(({ c }) => c.plan != null || c.fixa);
  if (!await confirmDialog({ title: `Excluir ${nome}?`, text: `Não há lançamento nela.${lim ? ' O limite dela sai de todos os meses.' : ''}`, confirm: 'Excluir', danger: true })) return;
  const snap = snapshot();
  apagarCatVazia(nome);
  save(); ['catver', 'cat', 'cattx'].forEach((m) => closeModal(m)); renderAll(); refreshOpenModals();
  undoToast(`${nome} excluída`, snap);
}
/** Só o limite do mês sai: a categoria e os lançamentos ficam. */
function soTirarLimite(k, id) {
  const c = findCat(k, id), snap = snapshot();
  if (!c) return;
  const nome = c.cat;
  c.plan = null; c.fixa = false; c.done = false; delete c.dia;
  limparCatVazia(k, c);
  save(); ['levar', 'cat', 'cattx'].forEach((m) => closeModal(m)); renderAll(); refreshOpenModals();
  undoToast(`${nome} sem limite em ${mesMin(k)}`, snap);
}

/* ─── Mudar lançamentos de categoria, lugar por lugar ──────────────── */
let reclas = null;      // { nomes: categorias olhadas, para: Map lugar → destino, ver, lembrar }
const gruposReclas = () => porLugar(reclas.nomes.flatMap((n) => usoDe(n).txs));
function openReclas(nomes, titulo) {
  reclas = { nomes, para: new Map(), ver: 25, lembrar: true };
  openModal({ id: 'reclas', title: esc(titulo), sub: 'Escolha para onde vai cada um. O resto fica como está.', width: 560, body: '<form data-form="reclas" id="reclasForm" autocomplete="off" novalidate></form>',
    foot: '<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="reclasForm" data-reclas-ok disabled>Mudar</button>' });
  pintarReclas();
}
function pintarReclas() {
  const f = $('#reclasForm'), gs = gruposReclas(), so = reclas.nomes.length === 1 ? [norm(reclas.nomes[0])] : [];
  if (!f) return;
  f.innerHTML = `${gs.slice(0, reclas.ver).map((g) => `<div class="reclas"><span class="nome">${esc(g.nome)}<small>${g.l.length === 1 ? esc(fmtDay(g.l[0].t.date)) || mesFalado(g.l[0].k) : plural(g.l.length, 'lançamento', 'lançamentos')}, ${money(g.val)}</small></span><select class="input" data-change="reclas-para" data-id="${esc(g.id)}" aria-label="Para onde vai ${esc(g.nome)}">${destinosHTML(so, reclas.para.get(g.id), 'Fica como está')}</select></div>`).join('')}
    ${gs.length > reclas.ver ? `<button type="button" class="link-btn" data-act="reclas-mais">Ver mais ${gs.length - reclas.ver}</button>` : ''}
    <div class="hist-pe"><button type="button" class="link-btn" data-act="reclas-nova">${icon('plus', 'i-sm')}Nova categoria</button></div>
    ${chaveHTML('Fazer igual com os próximos', '', `name="lembrar" data-change="reclas-lembrar" ${reclas.lembrar ? 'checked' : ''}`)}`;
  pintarPeReclas(gs);
}
function pintarPeReclas(gs = gruposReclas()) {
  const n = sum(gs.filter((g) => reclas.para.get(g.id)), (g) => g.l.length), ok = $('[data-reclas-ok]');
  ok.disabled = !n; ok.textContent = n ? `Mudar ${plural(n, 'lançamento', 'lançamentos')}` : 'Mudar';
}
function saveReclas() {
  const snap = snapshot();
  let n = 0;
  gruposReclas().forEach((g) => { const para = reclas.para.get(g.id); if (!para) return; moverTxs(g.l, para, reclas.lembrar); n += g.l.length; });
  if (!n) return;
  save(); closeModal('reclas'); renderAll(); refreshOpenModals();
  undoToast(n === 1 ? '1 lançamento mudou de categoria' : `${n} lançamentos mudaram de categoria`, snap);
}

/* ─── Arrumar: tudo que talvez precise de uma decisão ──────────────── */
function arrumarHTML() {
  const R = [...resumoCats().values()], sem = semCategoria(R), dicas = dicasCats(R), semTipo = R.filter((e) => !e.tipo && e.n && !SEM_CAT.test(e.id));
  const bloco = (t, h) => (h ? `<div class="section-head"><h3 class="section-title">${t}</h3></div>${h}` : '');
  const bt = (act, e, l) => `<button type="button" class="btn btn-secondary btn-sm" data-act="${act}" data-nome="${esc(e.nome)}">${l}</button>`;
  if (!sem.length && !dicas.length && !semTipo.length) return '<section class="empty"><h3>Tudo no lugar</h3></section>';
  return bloco('Sem categoria', sem.length ? `<button type="button" class="linha" data-act="cat-sem"><span class="nome">${plural(sum(sem, (e) => e.n), 'lançamento', 'lançamentos')}<small>em ${esc(sem.map((e) => e.nome).join(', '))}</small></span><span class="val">${money(sum(sem, (e) => e.total))}</span>${icon('chev-r', 'i-sm')}</button>` : '')
    + bloco('Repetidas ou genéricas', dicas.map(({ e, por }) => `<div class="arruma"><button type="button" class="linha" data-act="cat-ver" data-nome="${esc(e.nome)}"><span class="nome">${esc(e.nome)}<small>${esc(por)}</small></span><span class="val">${plural(e.n, 'lançamento', 'lançamentos')}</span></button><div class="chips">${bt('cat-juntar', e, 'Juntar')}${e.n > 1 ? bt('cat-reclas', e, 'Um por um') : ''}${bt('cat-deixar', e, 'Deixar assim')}</div></div>`).join(''))
    + bloco('Sem tipo', semTipo.map((e) => `<button type="button" class="linha" data-act="cat-editar" data-nome="${esc(e.nome)}"><span class="nome">${esc(e.nome)}</span><span class="val muted">escolher</span>${icon('chev-r', 'i-sm')}</button>`).join(''));
}
function openArrumar() { openModal({ id: 'arrumar', title: 'Arrumar categorias', sub: 'Você escolhe para onde vai cada uma', width: 520, body: `<div data-arrumar>${arrumarHTML()}</div>` }); }
function refreshArrumar() { const el = $('[data-arrumar]'); if (el) el.innerHTML = arrumarHTML(); }

/* ─── Ligações com a página ────────────────────────────────────────── */
const nomeDo = (el) => el.dataset.nome || (catVer && catVer.nome);
Object.assign(ACTIONS, {
  'cat-nova': () => openCatEdit(),
  'cat-ver': (el) => openCatVer(el.dataset.nome),
  'cat-per': (el) => { catVer.per = +el.dataset.n; refreshCatVer(); },
  'cat-editar': (el) => openCatEdit(nomeDo(el)),
  'cat-juntar': (el) => openLevar(nomeDo(el)),
  'cat-excluir': (el) => excluirCat(nomeDo(el)),
  'cat-reclas': (el) => openReclas([nomeDo(el)], `Lançamentos de ${nomeDo(el)}`),
  'cat-sem': () => openReclas(semCategoria().map((e) => e.nome), 'Sem categoria'),
  'cat-arrumar': () => openArrumar(),
  'cat-deixar': (el) => { const snap = snapshot(); data.ignorados.push(`cat:${norm(el.dataset.nome)}`); save(); renderAll(); refreshOpenModals(); undoToast(`${el.dataset.nome} fica como está`, snap); },
  'cat-so-limite': (el) => soTirarLimite(el.dataset.k, +el.dataset.id),
  'cat-separar': (el) => { const snap = snapshot(), x = catItem(catVer.nome).de.find((y) => y.id === el.dataset.id), n = separarCat(catVer.nome, el.dataset.id); save(); renderAll(); refreshOpenModals(); undoToast(`${x.nome} voltou${n ? `, com ${plural(n, 'lançamento', 'lançamentos')}` : ''}`, snap); },
  'reclas-mais': () => { reclas.ver += 50; pintarReclas(); },
  'reclas-nova': () => openCatEdit('', () => pintarReclas())
});
Object.assign(FORMS, { catedit: (f) => saveCatEdit(f), levar: () => saveLevar(), reclas: () => saveReclas() });
Object.assign(CHANGES, {
  'levar-para': (el) => {
    if (el.value !== '__nova') { levar.para = el.value; pintarLevar(); return; }
    el.value = levar.para = ''; pintarLevar();
    openCatEdit('', (nome) => { el.innerHTML = destinosHTML([norm(levar.nome)], nome, 'Escolha a categoria', true); levar.para = nome; pintarLevar(); });
  },
  'levar-lugar': (el) => { if (el.checked) levar.fica.delete(el.dataset.id); else levar.fica.add(el.dataset.id); pintarLevar(); },
  'reclas-para': (el) => { if (el.value) reclas.para.set(el.dataset.id, el.value); else reclas.para.delete(el.dataset.id); pintarPeReclas(); },
  'reclas-lembrar': (el) => { reclas.lembrar = el.checked; }
});
