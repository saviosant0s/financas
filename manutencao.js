/* =====================================================================
   MODO DE MANUTENÇÃO — apagar em bloco o que foi cadastrado, e as cópias de segurança.

   Antes de trazer um extrato, de apagar em bloco ou de voltar uma cópia, a conta inteira é copiada na nuvem
   (documentos copia_1 a copia_5, a mais velha dá lugar à nova). data.copias diz quando e por quê.
   Apagar pede para marcar, conferir e escrever APAGAR.
   ===================================================================== */
'use strict';

/* ─── Cópias ───────────────────────────────────────────────────────── */
const N_COPIAS = 5, copiaLocal = (id) => `fin-${id}`;
/** Copia a conta como está. false = não conseguiu: quem chamou não segue. fora: cópia que não pode ser trocada. */
async function fazerCopia(motivo, fora = '') {
  if (DEMO) return true;
  const ids = Array.from({ length: N_COPIAS }, (_, i) => `copia_${i + 1}`), livre = ids.find((id) => !data.copias.some((c) => c.id === id));
  const id = livre || data.copias.filter((c) => c.id !== fora).sort((a, b) => a.em.localeCompare(b.em))[0].id, raw = { ...serialize(), backupAt: Date.now() };
  let aqui = false;
  try { await cloudPut(raw, { doc: id }); LS.del(copiaLocal(id)); }
  catch (e) { aqui = LS.set(copiaLocal(id), JSON.stringify(raw)); if (!aqui) return false; }      // sem internet: fica neste aparelho
  data.copias = data.copias.filter((c) => c.id !== id).concat({ id, em: new Date().toISOString(), motivo, ...(aqui ? { aqui: true } : {}) });
  save();
  return true;
}
async function abrirCopia(c) {
  if (c.aqui) { const s = LS.get(copiaLocal(c.id)); return s ? JSON.parse(s) : null; }
  const r = await cloudGet(c.id);
  return r && r.raw;
}
async function voltarCopia(id) {
  const c = data.copias.find((x) => x.id === id);
  if (!c) return;
  let raw = null;
  try { raw = await abrirCopia(c); } catch (e) { toast('Sem conexão com a nuvem. Tente de novo.', 'error'); return; }
  if (!raw || !(raw.db || raw.meta)) { toast(c.aqui ? 'Essa cópia ficou em outro aparelho' : 'Essa cópia não está mais na nuvem', 'error'); return; }
  if (!await confirmDialog({ title: 'Voltar para esta cópia?', text: `A conta fica como estava em ${quandoCopia(c)}. O que você anotou depois sai. Antes, guardo uma cópia de como está agora.`, confirm: 'Voltar', danger: true })) return;
  if (!await fazerCopia('Antes de voltar uma cópia', id)) { toast('Não deu para guardar como está agora, então nada mudou.', 'error'); return; }
  const snap = snapshot(), copias = data.copias;
  data = deserialize(raw); data.copias = copias; _extIndex = null;
  save({ immediate: true }); closeAllModals(); renderAll();
  undoToast('Conta de volta à cópia', snap);
}
const quandoCopia = (c) => { const d = new Date(c.em), iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; return `${fmtDiaAno(iso)} às ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
function copiasHTML() {
  const l = data.copias.slice().sort((a, b) => b.em.localeCompare(a.em));
  return l.length ? `<div class="section-label">Cópias de segurança</div>${l.map((c) => `<div class="linha"><span class="nome">${esc(quandoCopia(c))}<small>${esc(c.motivo)}${c.aqui ? ', só neste aparelho' : ''}</small></span><button type="button" class="btn btn-secondary btn-sm" data-act="copia-voltar" data-id="${esc(c.id)}">Voltar</button></div>`).join('')}` : '';
}

/* ─── O que dá para apagar ─────────────────────────────────────────── */
const txsDoApp = () => sum(Object.values(data.db), (l) => sum(l, (c) => c.transactions.length));
/** Movimento de cofrinho ou investimento não é lançamento do mês: só sai junto com o cofrinho. */
const ehDoGuardado = (t) => !!(ehGuardado(t.de) || ehGuardado(t.para));
const contasDo = (tipo) => data.contas.filter((c) => (tipo === 'inv' ? c.inv : c.tipo === tipo && !c.inv));
/** O que veio pela conexão do banco não volta sozinho na próxima leitura. */
const naoTrazerDeNovo = () => addIgnored([...Object.values(data.db).flatMap((l) => l.flatMap((c) => c.transactions.map((t) => t.ext))), ...Object.values(data.rendas).flatMap((l) => l.map((e) => e.ext)), ...data.transf.flatMap((t) => t.ext || []), ...data.pendentes.map((p) => p.ext)].filter((x) => x && !x.includes(':')));
/** A categoria continua existindo mesmo sem lançamento nem limite. */
const guardarCats = () => knownCategories().forEach((c) => { const i = garantirItem(c.name); if (!i.tipo) i.tipo = c.tipo || ''; });
const semLinhasVazias = () => Object.keys(data.db).forEach((k) => { data.db[k] = cats(k).filter((c) => c.transactions.length || c.plan != null || c.fixa); if (!data.db[k].length) delete data.db[k]; });
function apagarLancamentos() {
  const saldos = contasDo('conta').map((c) => [c, contaSaldo(c).val]);
  naoTrazerDeNovo(); guardarCats();
  Object.values(data.db).forEach((l) => l.forEach((c) => { c.transactions = []; }));
  data.rendas = {}; data.compras = []; data.diario = []; data.pendentes = []; data.extratos = [];
  data.transf = data.transf.filter(ehDoGuardado);
  data.ignorados = data.ignorados.filter((x) => !/^(csv|dobro):/.test(x));
  data.contas.forEach((c) => { if (c.tipo === 'cartao') ['ajustes', 'conferir', 'saldoIni'].forEach((x) => delete c[x]); });
  semLinhasVazias();
  saldos.forEach(([c, v]) => segurarSaldo(c, v));
}
function apagarCategorias() {
  Object.keys(data.db).forEach((k) => {
    // Transferência com lançamento fica: sem ela, o dinheiro que só mudou de conta viraria gasto
    const l = cats(k), fica = l.filter((c) => isNeutral(c.tipo) && c.transactions.length), txs = l.filter((c) => !fica.includes(c)).flatMap((c) => c.transactions);
    fica.forEach((c) => { c.plan = null; c.fixa = false; });
    fica.concat({ transactions: txs }).forEach((c) => c.transactions.forEach((t) => { delete t.era; }));
    data.db[k] = fica.concat(txs.length ? { id: newId(), cat: 'Sem categoria', plan: null, banco: '', tipo: '', done: false, fixa: false, transactions: txs } : []);
    if (!data.db[k].length) delete data.db[k];
  });
  data.categorias = []; data.combinados = {};
  data.regras = data.regras.filter((r) => r.kind === 'in' || r.ign);
  data.pessoas.forEach((p) => { p.cat = ''; });
  data.recorrentes.filter((r) => r.kind !== 'in').concat(data.compras).forEach((r) => { r.cat = 'Sem categoria'; r.tipo = ''; });
  data.ignorados = data.ignorados.filter((x) => !/^(cat|dobro):/.test(x));
}
function apagarLimites() {
  guardarCats();
  const doMes = new Set(data.recorrentes.map((r) => norm(r.cat)));
  Object.values(data.db).forEach((l) => l.forEach((c) => { c.plan = null; c.done = false; c.fixa = c.fixa && doMes.has(norm(c.cat)); }));
  data.combinados = {}; data.planejados = [];
  semLinhasVazias();
}
function apagarCompras() {
  Object.values(data.db).forEach((l) => l.forEach((c) => { c.transactions = c.transactions.filter((t) => !t.compra); }));
  data.compras = []; guardarCats(); semLinhasVazias();
}
function apagarTudo() {
  naoTrazerDeNovo();
  const d = emptyData(), ign = data.ignorados.filter((x) => !x.includes(':'));
  ['prefs', 'rulePcts', 'copias', 'conexoes', 'areas', 'guia'].forEach((x) => { d[x] = data[x]; });
  data = d; data.ignorados = ign;
}
/** [id, nome, quantos, explicação curta, o que faz]. A ordem é a de apagar: lançamento antes da categoria, conta por último. */
const APAGAVEIS = [
  ['lanc', 'Lançamentos', () => txsDoApp() + sum(Object.values(data.rendas), (l) => l.length) + data.transf.filter((t) => !ehDoGuardado(t)).length, 'Gastos, entradas, transferências e parcelas. O saldo de hoje das contas fica.', apagarLancamentos],
  ['compras', 'Compras parceladas', () => data.compras.length, '', apagarCompras],
  ['recs', 'Contas de todo mês', () => data.recorrentes.length, 'O que já foi pago continua anotado.', () => { data.recorrentes = []; guardarCats(); Object.values(data.db).forEach((l) => l.forEach((c) => { if (c.plan == null) c.fixa = false; })); semLinhasVazias(); }],
  ['limites', 'Limites', () => sum(Object.values(data.db), (l) => l.filter((c) => c.plan != null).length), 'Os lançamentos e as categorias ficam.', apagarLimites],
  ['cats', 'Categorias', () => knownCategories().filter((c) => !SEM_CAT.test(norm(c.name))).length, 'Os lançamentos ficam, em Sem categoria. Limites e regras delas saem.', apagarCategorias],
  ['regras', 'Regras', () => data.regras.length, 'O que o app aprendeu sobre cada nome.', () => { data.regras = []; }],
  ['pessoas', 'Destinatários', () => data.pessoas.length, 'Os Pix ficam, só sem o vínculo.', () => { comQuem().forEach(({ t }) => { delete t.quem; }); data.pessoas = []; }],
  ['hist', 'Histórico dos bancos', () => data.historico.length, '', () => { data.historico = []; }],
  ['contas', 'Contas', () => contasDo('conta').length, 'Os lançamentos ficam.', () => contasDo('conta').forEach((c) => tirarConta(c.id))],
  ['cartoes', 'Cartões', () => contasDo('cartao').length, 'As compras ficam nos meses.', () => contasDo('cartao').forEach((c) => tirarConta(c.id))],
  ['cofres', 'Cofrinhos', () => contasDo('invest').length, 'Saem com o histórico deles.', () => contasDo('invest').forEach((c) => tirarConta(c.id))],
  ['inv', 'Investimentos', () => contasDo('inv').length, 'Saem com o histórico deles.', () => contasDo('inv').forEach((c) => tirarConta(c.id))],
  ['metas', 'Metas', () => data.objetivos.length, '', () => { data.objetivos = []; }],
  ['tarefas', 'Tarefas', () => data.tarefas.length, '', () => { data.tarefas = []; }],
  ['arquivo', 'Textos do Arquivo', () => data.arquivo.length, '', () => { data.arquivo = []; }],
  ['habitos', 'Hábitos', () => data.habitos.length, '', () => { data.habitos = []; }]
];

/* ─── A janela ─────────────────────────────────────────────────────── */
let limpar = null;       // Set do que está marcado
function openManutencao() {
  const l = APAGAVEIS.map(([id, nome, conta, dica]) => ({ id, nome, dica, n: conta() })).filter((x) => x.n);
  limpar = new Set();
  openModal({ id: 'manut', title: 'Modo de manutenção', sub: 'Marque o que quer apagar de vez', width: 480,
    body: l.length ? `<form id="manutForm">${l.map((x) => `<label class="linha ex-op"><input type="checkbox" data-change="manut-op" data-id="${x.id}"><span class="nome">${x.nome}${x.dica ? `<small>${x.dica}</small>` : ''}</span><span class="val muted">${x.n}</span></label>`).join('')}
      <label class="linha ex-op total"><input type="checkbox" data-change="manut-tudo"><span class="nome">Apagar tudo<small>A conta volta ao começo. Aparência e ajustes ficam.</small></span></label></form>${data.conexoes.length ? '<p class="hint">O banco conectado continua conectado. Para tirar, vá em Configurações, Contas.</p>' : ''}` : '<section class="empty"><h3>Nada para apagar</h3></section>',
    foot: l.length ? '<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="button" class="btn btn-danger" data-act="manut-ir" disabled>Apagar</button>' : '' });
}
function pintarManut() {
  const b = $('[data-act="manut-ir"]'), cx = $$('#manutForm [data-id]'), t = $('#manutForm [data-change="manut-tudo"]');
  cx.forEach((c) => { c.checked = limpar.has('tudo') || limpar.has(c.dataset.id); c.disabled = limpar.has('tudo'); });
  t.checked = limpar.has('tudo');
  b.disabled = !limpar.size;
}
function openManutOk() {
  const tudo = limpar.has('tudo'), l = APAGAVEIS.filter(([id]) => tudo || limpar.has(id)).map(([, nome, conta]) => [nome, conta()]).filter(([, n]) => n);
  openModal({ id: 'manutok', title: tudo ? 'Apagar tudo?' : 'Tem certeza?', width: 420, body: `<form data-form="manutok" id="manutOkForm" autocomplete="off" novalidate>${l.map(([nome, n]) => `<div class="linha"><span class="nome">${nome}</span><span class="val">${n}</span></div>`).join('')}
      <div class="field" style="margin-top:16px"><label for="moTxt">Escreva APAGAR para confirmar</label><input class="input" id="moTxt" name="txt" autocapitalize="characters" autocomplete="off" data-input="manut-txt"></div><p class="hint">Antes, guardo uma cópia da conta em Configurações, Seus dados.</p></form>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-danger" form="manutOkForm" data-manut-ok disabled>Apagar de vez</button>' });
}
async function saveManut(f) {
  if (norm(f.txt.value) !== 'apagar' || !limpar || !limpar.size) return;
  const b = $('[data-manut-ok]'), tudo = limpar.has('tudo'), quais = APAGAVEIS.filter(([id]) => limpar.has(id));
  b.disabled = true; b.textContent = 'Guardando a cópia…';
  const ok = await fazerCopia(tudo ? 'Antes de apagar tudo' : `Antes de apagar ${quais.map(([, n]) => n.toLowerCase()).join(', ')}`);
  if (!isOpen('manutok')) return;
  if (!ok) { b.disabled = false; b.textContent = 'Apagar de vez'; toast('Não deu para guardar a cópia, então nada foi apagado. Tente de novo.', 'error'); return; }
  const snap = snapshot();
  if (tudo) apagarTudo(); else quais.forEach(([, , , , fn]) => fn());
  data = deserialize(JSON.parse(snapshot())); _extIndex = null;
  save({ immediate: true }); closeAllModals(); renderAll();
  undoToast(tudo ? 'Tudo apagado' : quais.length === 1 ? `Apagado: ${quais[0][1].toLowerCase()}` : 'Apagado', snap);
}

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  manutencao: () => openManutencao(),
  'manut-ir': () => openManutOk(),
  'copia-voltar': (el) => voltarCopia(el.dataset.id)
});
Object.assign(CHANGES, {
  'manut-op': (el) => { if (el.checked) limpar.add(el.dataset.id); else limpar.delete(el.dataset.id); pintarManut(); },
  'manut-tudo': (el) => { limpar = new Set(el.checked ? ['tudo'] : []); pintarManut(); }
});
Object.assign(INPUTS, { 'manut-txt': (el) => { $('[data-manut-ok]').disabled = norm(el.value) !== 'apagar'; } });
Object.assign(FORMS, { manutok: (f) => saveManut(f) });
