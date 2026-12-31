/* =====================================================================
   DE ONDE VEM — cada valor que o gráfico somou no mês, e cada um que ficou de fora, com o motivo.

   Conta: o que entra de fora (salário, Pix de outra pessoa) e o que se gasta.
   Não conta: dinheiro entre contas da pessoa, RDB e caixinha (só muda de lugar) e pagamento de fatura (o gasto já foi a compra no cartão).
   Investimento aparece separado: não é entrada nem gasto.
   A regra que lê o texto do banco é soMudou, em extrato.js. Aqui ela vale também para o que já estava anotado.
   O que está fora sem motivo claro vai para "Para conferir": quem decide é a pessoa.
   ===================================================================== */
'use strict';

/** Na prévia do extrato, o nome da opção que deixa a linha fora da soma. */
const ROTULO_FORA = { minha: 'Conta minha', guardado: 'RDB/caixinha', tesouro: 'Investimento', fatura: 'Fatura', cartao: 'Do cartão' };
const TITULO_FORA = { ver: 'Para conferir', minha: 'Entre contas suas', guardado: 'RDB, caixinha e cofrinho', fatura: 'Pagamento de fatura', cartao: 'Veio do limite do cartão', tesouro: 'Resgate de investimento', neutra: 'Categorias que não somam' };

/* ─── A regra ──────────────────────────────────────────────────────── */
/** O destinatário do lançamento, ou o que tem este nome no banco. */
const pessoaDe = (t) => pessoaById(t.quem) || pessoaPeloNome(t.desc);
/** Por que esta transferência não soma. 'ver' = nada nela diz que é dinheiro da pessoa mudando de lugar: pode ser entrada ou gasto de verdade. */
function porQueFora(t) {
  const a = contaById(t.de), b = contaById(t.para), l = [a, b].filter(Boolean);
  if (l.some((c) => c.inv)) return 'tesouro';
  if (l.some((c) => c.tipo === 'invest')) return 'guardado';
  if (t.fat || l.some((c) => c.tipo === 'cartao')) return 'fatura';
  if ((a && b) || t.seu) return 'minha';
  const p = pessoaDe(t);
  // Marcada como conta da pessoa sem ela ter confirmado, e com o nome de outra: antes a opção se chamava só "Transferência", e Pix também é uma
  if (p) return p.eu && (p.certo || !fbUser || p.nomes.concat(p).some((x) => pareceEu(x.nome))) ? 'minha' : 'ver';
  return soMudou(t.desc, !!a) || (!t.lote || !fbUser || pareceEu(t.desc) ? 'minha' : 'ver');
}
/** Gasto que na verdade é investimento: pela categoria ou pelo nome do Tesouro. */
const ehInvestimento = (c, t) => !isNeutral(c.tipo) && ((c.tipo !== 'N' && c.tipo !== 'D' && /\b(invest\w*|tesouro)\b/.test(norm(c.cat))) || RE_TESOURO.test(norm(t.desc)));
/** Cada movimento do mês no lugar dele: entra e sai somam, investe aparece separado, fora não soma e diz por quê. */
function movimentosDoMes(k) {
  const M = { entra: [], sai: [], investe: [], fora: [] };
  incomes(k).forEach((t) => M.entra.push({ tipo: 'e', dir: 'in', t, k, conta: contaById(t.conta), nome: nomeQuem(t) || t.desc || 'Entrada', sub: t.cat || '', date: t.date || '', val: t.val }));
  cats(k).forEach((c) => c.transactions.forEach((t) => {
    const x = { tipo: 'g', dir: 'out', t, k, c, conta: contaById(t.conta), nome: nomeTx({ ...t, cat: c.cat }), sub: c.cat, date: t.date || '', val: t.val };
    if (isNeutral(c.tipo)) M.fora.push({ ...x, por: 'neutra' }); else (ehInvestimento(c, t) ? M.investe : M.sai).push(x);
  }));
  data.transf.forEach((t) => {
    if (t.aj || (t.date || '').slice(0, 7) !== k) return;
    const a = contaById(t.de), b = contaById(t.para), x = { tipo: 't', t, k, nome: nomeTransf(t), sub: '', date: t.date, val: t.val, por: porQueFora(t) };
    if (a && a.tipo === 'conta') (x.por === 'tesouro' ? M.investe : M.fora).push({ ...x, dir: 'out', conta: a });
    if (b && b.tipo === 'conta') M.fora.push({ ...x, dir: 'in', conta: b });
  });
  return M;
}
/** Quanto foi para investimento no mês. gasto: a parte que está anotada como gasto e sai da soma de Saiu. */
function investidoNoMes(k) {
  let gasto = 0, transf = 0;
  cats(k).forEach((c) => c.transactions.forEach((t) => { if (ehInvestimento(c, t)) gasto += t.val; }));
  data.transf.forEach((t) => { if (t.aj || (t.date || '').slice(0, 7) !== k) return; const a = contaById(t.de); if (a && a.tipo === 'conta' && porQueFora(t) === 'tesouro') transf += t.val; });
  return { gasto: round2(gasto), total: round2(gasto + transf) };
}
const doLado = (l, dir) => l.filter((x) => x.dir === dir);
const somaMov = (l) => round2(sum(l, (x) => x.val));

/* ─── O mesmo nome, de uma vez ─────────────────────────────────────── */
/** O destinatário, ou o nome que veio do banco quando não há um. */
const chaveNome = (t) => (pessoaDe(t) || {}).id || `n:${idNome(t.desc)}`;
/** Tudo que passou por uma conta com este nome, em todos os meses. */
function doMesmoNome(ch) {
  const l = [], eh = (t) => chaveNome(t) === ch, naConta = (id) => (contaById(id) || {}).tipo === 'conta';
  Object.keys(data.rendas).forEach((k) => incomes(k).forEach((t) => { if (eh(t) && naConta(t.conta)) l.push({ tipo: 'e', k, t, dir: 'in' }); }));
  Object.keys(data.db).forEach((k) => cats(k).forEach((c) => c.transactions.forEach((t) => { if (eh(t) && naConta(t.conta) && !t.compra) l.push({ tipo: 'g', k, t, c, dir: 'out' }); })));
  data.transf.forEach((t) => { if (deUmLado(t) && eh(t) && (naConta(t.de) || naConta(t.para))) l.push({ tipo: 't', k: (t.date || '').slice(0, 7), t, dir: contaById(t.de) ? 'out' : 'in' }); });
  return l;
}
const doBanco = (t) => ({ ...(t.lote ? { lote: t.lote } : {}), ...(t.quem ? { quem: t.quem } : {}) });
/** Transferência de um lado só vira entrada ou gasto. O saldo da conta não muda: é o mesmo valor, no mesmo dia. */
function passarASomar(t, cat = '') {
  const k = t.date.slice(0, 7), sai = !!contaById(t.de), x = { id: newId(), desc: t.desc, val: t.val, date: t.date, conta: t.de || t.para, ...(t.ext && t.ext[0] ? { ext: t.ext[0] } : {}), ...doBanco(t) };
  data.transf = data.transf.filter((y) => y !== t);
  if (sai) linhaNoMes(k, cat || 'Sem categoria').transactions.push(x); else (data.rendas[k] || (data.rendas[k] = [])).push(x);
}
/** Entrada ou gasto que era dinheiro da própria pessoa: vira transferência de um lado só. */
function tirarDaSoma({ tipo, k, t, c }) {
  if (tipo === 't') { t.seu = true; return; }
  const sai = tipo === 'g';
  if (sai) { c.transactions = c.transactions.filter((y) => y !== t); limparCatVazia(k, c); } else { data.rendas[k] = incomes(k).filter((y) => y !== t); if (!data.rendas[k].length) delete data.rendas[k]; }
  data.transf.push({ id: newId(), date: t.date || `${k}-01`, de: sai ? t.conta : '', para: sai ? '' : t.conta, val: t.val, desc: t.desc || 'Transferência', ...(t.ext ? { ext: [].concat(t.ext) } : {}), ...doBanco(t), seu: true });
}
/** Este nome é de outra pessoa: tudo dele soma, e os próximos também. cat: categoria do que saiu. */
function contarNome(ch, cat = '') {
  const l = doMesmoNome(ch).filter((x) => x.tipo === 't');
  let p = pessoaById(ch);
  if (!p && l.length && pareceEu(l[0].t.desc)) { p = criarPessoa(semGrito(l[0].t.desc), l[0].t.desc); }   // homônimo: sem isto, o próximo sairia da soma de novo
  if (p) { delete p.eu; delete p.certo; if (cat) p.cat = cat; l.forEach((x) => { x.t.quem = p.id; }); }
  if (!p && cat && l.length) rememberRule(l[0].t.desc, 'out', cat);
  l.forEach((x) => passarASomar(x.t, cat || (p && p.cat)));
  return l.length;
}
/** Este nome é a própria pessoa: tudo dele sai da soma, e os próximos também. */
function tirarNome(ch) {
  const p = pessoaById(ch), l = doMesmoNome(ch);
  if (p) { p.eu = true; p.certo = true; p.cat = ''; l.forEach((x) => { x.t.quem = p.id; }); }
  l.forEach(tirarDaSoma);
  return l.length;
}

/* ─── Para conferir ────────────────────────────────────────────────── */
/** O que ficou fora sem motivo claro, junto por nome, do maior para o menor. ks: só estes meses. */
function paraConferir(ks) {
  const m = new Map();
  data.transf.forEach((t) => {
    if (!deUmLado(t) || !t.date || (ks && !ks.includes(t.date.slice(0, 7))) || porQueFora(t) !== 'ver') return;
    const ch = chaveNome(t), g = m.get(ch) || { ch, nome: (pessoaDe(t) || {}).nome || t.desc, n: 0, veio: 0, foi: 0 };
    g.n++; g[contaById(t.de) ? 'foi' : 'veio'] += t.val;
    m.set(ch, g);
  });
  return [...m.values()].map((g) => ({ ...g, veio: round2(g.veio), foi: round2(g.foi) })).sort((a, b) => b.veio + b.foi - a.veio - a.foi);
}
const veioEFoi = (g) => [g.veio ? `entrou ${fmt(g.veio)}` : '', g.foi ? `saiu ${fmt(g.foi)}` : ''].filter(Boolean).join(', ');
function openConferir() {
  openModal({ id: 'conferir', title: 'Para conferir', sub: 'Estes valores estão fora da soma. O que são?', width: 560, body: `<div data-conferir>${conferirHTML()}</div>`, foot: '<button type="button" class="btn btn-primary" data-close>Pronto</button>' });
}
function conferirHTML() {
  const l = paraConferir();
  if (!l.length) return '<p class="hint" style="padding:14px 0">Tudo conferido.</p>';
  return l.map((g) => `<div class="confere"><span class="nome">${esc(g.nome)}<small>${g.n === 1 ? '1 vez' : `${g.n} vezes`}, ${esc(veioEFoi(g))}</small></span><span class="confere-op"><button type="button" class="btn btn-secondary btn-sm" data-act="og-contar" data-g="${esc(g.ch)}">${g.veio && g.foi ? 'Outra pessoa' : g.veio ? 'É entrada' : 'É gasto'}</button><button type="button" class="btn btn-secondary btn-sm" data-act="og-tirar" data-g="${esc(g.ch)}">É conta minha</button></span></div>`).join('') + (l.length > 1 ? '<button type="button" class="link-btn" data-act="og-todos">São todos de outras pessoas, somar tudo</button>' : '');
}

/* ─── De onde vem o mês ────────────────────────────────────────────── */
let origem = null;        // { k, dir: 'in' | 'out', tudo, ver: { motivo aberto } }
function openOrigem(k, dir = 'in') {
  origem = { k, dir, tudo: false, ver: { ver: true } };
  openModal({ id: 'origem', title: `${mesTitulo(k)}, de onde vem`, width: 560, body: `<div data-origem>${origemHTML()}</div>`, foot: `<button type="button" class="btn btn-secondary" data-act="ir-extrato" data-k="${k}">Ver o extrato do mês</button>` });
}
function refreshOrigem() { const el = $('[data-origem]'); if (el && origem) el.innerHTML = origemHTML(); }
/** A outra ponta de uma transferência que veio de um lado só: a conta da pessoa de onde saiu, ou para onde foi, o mesmo valor. */
function outraPonta(x) {
  if (x.tipo !== 't' || !deUmLado(x.t)) return null;
  const y = data.transf.find((t) => t !== x.t && deUmLado(t) && t.val === x.val && !!contaById(t.de) === (x.dir === 'in') && (t.de || t.para) !== x.conta.id && daysApart(t.date, x.date) <= 3);
  return y ? contaById(y.de || y.para) : null;
}
function linhaOrigemHTML(x, comConta) {
  const o = x.por === 'minha' && outraPonta(x), sub = [x.date ? fmtDateShort(x.date) : 'sem dia', comConta && x.conta ? x.conta.nome : '', o ? `${x.dir === 'in' ? 'veio da conta' : 'foi para a conta'} ${o.nome}` : x.sub].filter(Boolean).join(', ');
  const at = x.tipo === 'g' ? `data-act="edit-tx" data-k="${x.k}" data-cat="${x.c.id}" data-tx="${x.t.id}"` : x.tipo === 't' ? `data-act="tf-edit" data-id="${x.t.id}"` : `data-act="og-entrada" data-k="${x.k}" data-id="${x.t.id}"`;
  return `<button type="button" class="linha" ${at}><span class="nome">${esc(x.nome)}<small>${esc(sub)}</small></span><span class="val ${x.dir === 'in' && !x.por ? 'pos' : ''}">${x.dir === 'in' ? '+' : ''}${money(x.val)}</span></button>`;
}
function origemHTML() {
  const { k, dir } = origem, ent = dir === 'in', m = mesTotal(k), M = movimentosDoMes(k), soHist = m.fonte === 'historico', campo = ent ? 'entrou' : 'saiu', N = 25;
  const conta = soHist ? [] : (ent ? M.entra : M.sai).slice().sort((a, b) => (a.date || k).localeCompare(b.date || k)), fora = doLado(M.fora, dir), inv = ent || soHist ? [] : M.investe, total = m[campo];
  const varias = new Set(conta.concat(fora, inv).map((x) => x.conta && x.conta.id).filter(Boolean)).size > 1;
  const hs = m.hs.filter((h) => h[campo] != null).map((h) => { const seu = h[`${campo}Seu`]; return `<button type="button" class="linha" data-act="hist-descontar" data-de="${k}" data-ate="${k}" data-ano=""><span class="nome">${esc(nomeHist(h))}<small>${seu == null ? 'do histórico do banco, inclui transferências suas' : seu ? `do histórico do banco, já sem ${fmt(seu)} de transferências` : 'do histórico do banco'}</small></span><span class="val">${money(semSeu(h)[campo])}</span></button>`; }).join('');
  const dobra = (id, t, l) => (l.length ? `<details class="mais ex-sec" data-og-sec="${id}" ${origem.ver[id] ? 'open' : ''}><summary><span>${t}</span><span class="lado">${money(somaMov(l))}</span>${icon('chev-d')}</summary>${id === 'ver' ? '<button type="button" class="link-btn" data-act="og-ver">Dizer o que são</button>' : ''}${l.sort((a, b) => a.date.localeCompare(b.date)).map((x) => linhaOrigemHTML(x, varias)).join('')}</details>` : '');
  return `${segGraf('og-dir', [['in', 'Entrou'], ['out', 'Saiu']], dir, 'Entrou ou saiu')}
    <div class="abre og-abre"><div class="lbl">${ent ? 'Somou como entrada' : 'Somou como gasto'}</div><div class="num">${total == null ? 'não sei' : money(total)}</div></div>
    ${hs}${conta.slice(0, origem.tudo ? conta.length : N).map((x) => linhaOrigemHTML(x, varias)).join('')}${conta.length > N && !origem.tudo ? `<button type="button" class="link-btn" data-act="og-tudo">Ver mais ${conta.length - N}</button>` : ''}
    ${!hs && !conta.length ? `<p class="hint">Nada ${ent ? 'entrou de fora' : 'foi gasto'} neste mês.</p>` : ''}
    ${inv.length ? `<div class="section-head"><h3 class="section-title">Separado</h3></div>${dobra('inv', 'Investido', inv)}` : ''}
    ${fora.length ? `<div class="section-head"><h3 class="section-title">Fora da soma</h3><span class="lado">${money(somaMov(fora))}</span></div>${Object.keys(TITULO_FORA).map((por) => dobra(por, TITULO_FORA[por], fora.filter((x) => x.por === por))).join('')}` : ''}
    ${soHist ? '' : avisoOrigemHTML(k, dir, fora, conta)}${soHist ? '' : bateComOBancoHTML(k, dir, conta.concat(inv, fora))}`;
}
/** Falta um pedaço da história: a outra conta, ou a fatura, ainda não está no app. */
function avisoOrigemHTML(k, dir, fora) {
  const traz = (t) => `<div class="notice og-falta"><div>${t}<br><button type="button" class="link-btn" data-act="open-import" data-tab="file">Trazer o arquivo</button></div></div>`;
  if (dir === 'in') {
    const l = fora.filter((x) => x.por === 'minha' && x.tipo === 't' && deUmLado(x.t) && !outraPonta(x) && !extratosDo(k).some((e) => e.conta !== x.conta.id));
    return l.length ? traz(`${money(somaMov(l))} ${l.length === 1 ? 'veio' : 'vieram'} de outra conta sua, que não tem extrato aqui neste mês. O que entrou nela, como o salário, só soma quando o extrato dela vier.`) : '';
  }
  const pagou = fora.filter((x) => x.por === 'fatura'), temCompra = [k, shiftKey(k, -1)].some((q) => cats(q).some((c) => c.transactions.some((t) => ehCartao(t.conta))));
  return pagou.length && !temCompra ? traz('As compras desta fatura não estão aqui, então ainda não somam. Traga a fatura do cartão.') : '';
}
/** O que o banco diz que entrou e saiu na conta: pelo arquivo do extrato ou, sem ele, pelo histórico. */
function noBanco(c, k) {
  const l = data.extratos.filter((x) => x.conta === c.id && x.tot && x.tot[k]).sort((a, b) => a.de.localeCompare(b.de));
  if (l.length) {
    const r = { v: [0, 0], de: l[0].de, ate: '' };
    l.forEach((x) => { r.v = r.v.map((v, i) => (x.de > r.ate ? round2(v + x.tot[k][i]) : Math.max(v, x.tot[k][i]))); if (x.ate > r.ate) r.ate = x.ate; });
    return r;
  }
  const id = bancoHistDe(c), h = data.historico.find((x) => x.k === k && !x.cartao && idHist({ ...x, k: '' }) === id);
  return h ? { v: [h.entrou, h.saiu], hist: true } : null;
}
function bateComOBancoHTML(k, dir, l) {
  const i = dir === 'in' ? 0 : 1, solto = somaMov(l.filter((x) => !x.conta)), linhas = data.contas.filter((c) => c.tipo === 'conta').map((c) => {
    const b = noBanco(c, k), dela = l.filter((x) => x.conta === c && (!b || !b.de || !x.date || (x.date >= b.de && x.date <= b.ate))), aqui = somaMov(dela), la = b && b.v[i];
    if (!dela.length && !la) return '';
    const d = la == null ? 0 : round2(la - aqui);
    return `<div class="linha"><span class="nome">${esc(c.nome)}<small>${la == null ? 'somado e fora da soma' : `${b.hist ? 'histórico' : 'extrato'} do banco ${fmt(la)}, aqui ${fmt(aqui)}`}</small></span><span class="val ${la == null ? '' : d ? 'neg' : 'pos'}">${la == null ? money(aqui) : d ? `${d > 0 ? 'faltam' : 'sobram'} ${money(Math.abs(d))}` : 'bate'}</span></div>`;
  }).join('');
  return linhas ? `<div class="section-head"><h3 class="section-title">Conferir com o banco</h3></div>${linhas}${solto && /faltam/.test(linhas) ? `<p class="hint">${fmt(solto)} deste mês estão anotados sem dizer a conta.</p>` : ''}` : '';
}

/* ─── O que é este valor ───────────────────────────────────────────── */
/** Transferência de um lado só, ou uma entrada: ver e corrigir, uma vez ou para todos do mesmo nome. */
function openOque(t, k = '') {
  const tf = !k, sai = tf && !!contaById(t.de), c = contaById(tf ? t.de || t.para : t.conta), por = tf ? porQueFora(t) : '', n = doMesmoNome(chaveNome(t)).filter((x) => (x.tipo === 't') === tf).length;
  const fica = `<option value="__t" ${tf ? 'selected' : ''}>${por && por !== 'ver' ? ROTULO_FORA[por] : ROTULO_FORA.minha}, não soma</option>`;
  openModal({ id: 'transfsolta', title: esc(nomeQuem(t) || t.desc || (tf ? 'Transferência' : 'Entrada')), sub: esc([c && c.nome, t.date ? fmtDay(t.date).toLowerCase() : mesFalado(k)].filter(Boolean).join(', ')), width: 440, body: `<form data-form="transfsolta" id="transfSoltaForm" data-id="${t.id}" data-k="${k}"><div class="abre"><div class="lbl">${sai ? 'Saiu' : 'Entrou'}</div><div class="num">${money(t.val)}</div></div>
      <div class="field"><label for="tsO">O que é</label><select class="input" id="tsO" name="oque">${tf ? fica : ''}${sai ? destinosHTML([], '', 'Gasto sem categoria').replace('value=""', 'value="Sem categoria"') : '<option value="__e">Entrada, soma</option>'}${tf || !c || c.tipo !== 'conta' ? '' : fica}</select></div>
      ${n > 1 ? chaveHTML(`Vale para os ${n} deste nome`, pessoaDe(t) ? 'E para os próximos' : '', 'name="todos" checked') : ''}</form>`,
    foot: `${tf ? `<button type="button" class="btn btn-danger shrink" data-act="tf-del" data-id="${t.id}" aria-label="Excluir" title="Excluir">${icon('trash', 'i-sm')}</button>` : `<button type="button" class="btn btn-secondary" data-act="quem-entrada" data-k="${k}">Editar</button>`}<button type="submit" class="btn btn-primary" form="transfSoltaForm">Salvar</button>` });
}
function saveOque(f) {
  const k = f.dataset.k, v = f.oque.value, t = k ? incomes(k).find((x) => x.id === +f.dataset.id) : data.transf.find((x) => x.id === +f.dataset.id), todos = !!(f.todos && f.todos.checked), ch = t && chaveNome(t);
  if (!t || (k && v === '__e') || (!k && v === '__t' && porQueFora(t) !== 'ver')) { closeModal('transfsolta'); return; }
  const cat = v.startsWith('__') || v === 'Sem categoria' ? '' : v, p = pessoaDe(t);
  mudarQuem(() => {
    closeModal('transfsolta');
    if (v === '__t') { if (todos) tirarNome(ch); else tirarDaSoma({ tipo: k ? 'e' : 't', k, t }); } else if (todos) contarNome(ch, cat); else passarASomar(t, cat || (p && p.cat));
  }, v === '__t' ? 'Fora da soma' : v === '__e' ? 'Agora soma como entrada' : `Agora é gasto em ${v}`);
}

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  'og-abrir': (el) => openOrigem(el.dataset.k),
  'og-dir': (el) => { origem.dir = el.dataset.v; origem.tudo = false; refreshOrigem(); },
  'og-tudo': () => { origem.tudo = true; refreshOrigem(); },
  'og-ver': () => openConferir(),
  'og-entrada': (el) => { const t = incomes(el.dataset.k).find((x) => x.id === +el.dataset.id); if (t) openOque(t, el.dataset.k); },
  'og-contar': (el) => { const g = paraConferir().find((x) => x.ch === el.dataset.g); if (g) mudarQuem(() => contarNome(g.ch), `${g.nome} agora soma`); },
  'og-todos': () => { const l = paraConferir(); mudarQuem(() => l.forEach((g) => contarNome(g.ch)), `${l.length} nomes agora somam`); },
  'og-tirar': (el) => { const g = paraConferir().find((x) => x.ch === el.dataset.g); if (g) mudarQuem(() => tirarNome(g.ch), `${g.nome} é conta sua, fica fora`); }
});
FORMS.transfsolta = (f) => saveOque(f);
document.addEventListener('toggle', (e) => { const d = e.target; if (d.dataset && d.dataset.ogSec && origem) origem.ver[d.dataset.ogSec] = d.open; }, true);
