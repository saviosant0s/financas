'use strict';
/* =====================================================================
   EXEMPLO SEM LOGIN — abre com ?demo (ou ?demo=Nome). Dados inventados,
   montados a partir do dia de hoje. Nada é salvo nem enviado.
   ===================================================================== */
function dadosDemo() {
  let semente = 7;
  const rnd = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; };
  const val = (a, b) => round2(a + rnd() * (b - a));
  const hoje = todayISO(), k0 = currentKey(), diaHoje = +hoje.slice(8);
  let id = 1;
  const d = { v: 3, updatedAt: Date.now(), db: {}, rendas: {}, objetivos: [], tarefas: [], habitos: [], diario: [], prefs: { marca: marca().id } };
  const FIXAS = [['Aluguel', 'N', 780, 5, 'Aluguel'], ['Faculdade', 'N', 420, 8, 'Mensalidade da faculdade'], ['Internet e celular', 'N', 129.9, 12, 'Internet + celular'], ['Assinaturas', 'D', 55.8, 15, 'Netflix e Spotify']];
  const LIVRES = [
    ['Restaurantes e delivery', 'D', 350, [['IFD*IFOOD CLUB', 24, 58, 9], ['IFOOD *HAMBURGUERIA', 32, 71, 4], ['CAFETERIA DA PRACA', 11, 24, 3]]],
    ['Transporte', 'N', 220, [['99APP *99APP', 9, 27, 11], ['UBER *TRIP', 12, 34, 3], ['RECARGA BILHETE UNICO', 40, 40, 1]]],
    ['Mercado', 'N', 480, [['SUPERMERCADO BOM PRECO', 45, 130, 5], ['HORTIFRUTI', 18, 42, 2]]],
    ['Compras', 'D', 200, [['SHOPEE *ACHADINHOS', 22, 79, 3], ['LOJA DE TECIDOS', 35, 90, 1]]],
    ['Saúde', 'N', null, [['DROGARIA SAO JORGE', 17, 62, 2]]],
    ['Lazer', 'D', 120, [['CINEMA', 26, 44, 1], ['BAR DO ZE', 28, 66, 2]]]
  ];
  for (let i = 5; i >= 0; i--) {
    const k = shiftKey(k0, -i), dias = daysInKey(k), ate = i ? dias : diaHoje, peso = i === 0 ? 1.12 : 0.82 + rnd() * 0.22;
    const dia = (n) => `${k}-${pad2(Math.min(n, dias))}`;
    d.rendas[k] = [{ id: id++, desc: 'Salário', val: 2900, cat: 'Salário' }];
    if (i % 2 === 0) d.rendas[k].push({ id: id++, desc: 'Encomenda do ateliê', val: val(260, 420), cat: 'Renda extra' });
    d.db[k] = FIXAS.map(([cat, tipo, v, dv, desc]) => ({ id: id++, cat, tipo, plan: v, fixa: true, done: ate >= dv, transactions: ate >= dv ? [{ id: id++, desc, val: v, date: dia(dv) }] : [] }));
    LIVRES.forEach(([cat, tipo, plan, lojas]) => {
      const txs = [];
      lojas.forEach(([desc, a, b, n]) => {
        const q = Math.max(1, Math.round(n * peso));
        for (let j = 0; j < q; j++) { const dd = 1 + Math.floor(((j + rnd()) / q) * dias); const v = val(a, b); if (dd <= ate) txs.push({ id: id++, desc, val: v, date: dia(dd) }); }
      });
      d.db[k].push({ id: id++, cat, tipo, plan, fixa: false, transactions: txs.sort((a, b) => a.date.localeCompare(b.date)) });
    });
    if (ate >= 6) d.db[k].push({ id: id++, cat: 'Reserva', tipo: 'P', plan: 150, fixa: false, transactions: [{ id: id++, desc: 'Guardado para a reserva', val: 150, date: dia(6) }] });
  }
  // Alguns dias marcados como "não gastei nada", para a sequência aparecer
  const comGasto = new Set(Object.values(d.db).flat().flatMap((c) => c.transactions.map((t) => t.date)));
  for (let i = 1; i <= 9; i++) { const x = somaDias(hoje, -i); if (!comGasto.has(x)) d.diario.push(x); }
  // Cartão, compra em 10 vezes, contas de todo mês e um cofrinho
  const fecha = 20, vence = 28, cartao = { id: 'ctdemo1', nome: 'Nubank', tipo: 'cartao', limite: 2500, fecha, vence, desde: diaHoje >= fecha ? shiftKey(k0, 1) : k0 };
  d.contas = [{ id: 'ctdemo0', nome: 'Conta do banco', tipo: 'conta', saldoIni: 640 }, cartao, { id: 'ctdemo2', nome: 'Viagem para a praia', tipo: 'invest', saldoIni: 300, iniEm: somaDias(hoje, -150), meta: { val: 1500, prazo: shiftKey(k0, 5) } },
    { id: 'ctdemo3', nome: 'Presentes', tipo: 'invest', saldoIni: 0 }, { id: 'ctdemo4', nome: 'Tesouro IPCA+ 2032', tipo: 'invest', inv: { tipo: 'tesouro', titulo: 'Tesouro IPCA+', venc: '2032-08-15' } }];
  [1, 0].forEach((i) => (d.db[shiftKey(k0, -i)] || []).forEach((c) => { if (['Restaurantes e delivery', 'Compras'].includes(c.cat)) c.transactions.forEach((t) => { t.conta = cartao.id; }); }));
  const k1 = shiftKey(k0, -2), parcelada = (cid, desc, total, n, dd, cat, tipo) => {
    d.compras.push({ id: cid, desc, total, n, conta: cartao.id, cat, tipo, data: `${k1}-${dd}`, primeira: `${k1}-${dd}`, fora: [] });
  };
  d.compras = []; parcelada('cpdemo1', 'Celular', 1290, 10, '12', 'Compras', 'D'); parcelada('cpdemo2', 'Curso de desenho', 360, 6, '08', 'Cursos', 'N');
  d.recorrentes = [
    { id: 'rcdemo1', kind: 'in', desc: 'Salário', val: 2900, cat: 'Salário', dia: 5, util: true, ini: k0, pulos: [] },
    { id: 'rcdemo2', kind: 'out', desc: 'Spotify', val: 21.9, cat: 'Assinaturas', tipo: 'D', conta: cartao.id, dia: 15, ini: k0, pulos: [] },
    { id: 'rcdemo3', kind: 'out', desc: 'Academia', val: 89.9, cat: 'Saúde', tipo: 'N', conta: '', dia: Math.min(diaHoje + 2, 28), ini: k0, pulos: [] }
  ];
  const mov = (n, de, para, v, desc = '') => ({ id: id++, date: somaDias(hoje, n), de, para, val: v, desc, ...(de && para ? { cof: true } : {}) });
  d.transf = [mov(-118, '', 'ctdemo2', 120), mov(-86, '', 'ctdemo2', 150, 'Encomenda grande'), mov(-61, 'ctdemo2', '', 90, 'Passagem de ida'), mov(-40, 'ctdemo0', 'ctdemo2', 150), mov(-9, 'ctdemo0', 'ctdemo2', 80), mov(-30, '', 'ctdemo3', 60),
    mov(-145, '', 'ctdemo4', 600), mov(-82, '', 'ctdemo4', 300), mov(-24, 'ctdemo0', 'ctdemo4', 200)];
  // Pix para algumas pessoas, já com apelido e categoria
  const gente = [['Mãe', 'LUCIA EXEMPLO DE SOUZA', 'Presentes e ajuda', 'D', [[-128, 60], [-71, 80], [-38, 50], [-11, 70]]], ['Mercearia do Beco', 'MERCEARIA BECO LTDA', 'Mercado', 'N', [[-96, 23.5], [-66, 31], [-47, 18.9], [-19, 27.4], [-6, 35.2]]], ['Bia da faculdade', 'BEATRIZ EXEMPLO LIMA', 'Lazer', 'D', [[-52, 45], [-24, 30]]]];
  d.pessoas = gente.map(([nome, banco, cat, tipo, l]) => {
    const p = { id: 'q' + digital(idNome(banco)), nome, nomes: [{ id: idNome(banco), nome: semGrito(banco) }], cat };
    l.forEach(([n, v]) => {
      const date = somaDias(hoje, n), k = date.slice(0, 7);
      if (!d.db[k]) return;
      let c = d.db[k].find((x) => x.cat === cat);
      if (!c) d.db[k].push(c = { id: id++, cat, tipo, plan: null, fixa: false, transactions: [] });
      c.transactions.push({ id: id++, desc: semGrito(banco), val: v, date, conta: 'ctdemo0', quem: p.id });
    });
    return p;
  });
  { const p = d.pessoas[2], date = somaDias(hoje, -17); if (d.rendas[date.slice(0, 7)]) d.rendas[date.slice(0, 7)].push({ id: id++, desc: p.nomes[0].nome, val: 22.5, date, cat: 'Reembolso', conta: 'ctdemo0', quem: p.id }); }
  const prazo = shiftKey(k0, 8);
  d.objetivos = [
    { id: id++, nome: 'Reserva de emergência', total: 3000, tenho: 1350, prio: 'Alta', status: 'Nao comprado', meses: [], pagamentos: {}, aportes: {}, prazo },
    { id: id++, nome: 'Máquina de costura nova', total: 1800, tenho: 420, prio: 'Media', status: 'Nao comprado', meses: [], pagamentos: {}, aportes: {}, prazo: shiftKey(k0, 10) }
  ];
  const t = (txt, area, n, rep = '', feita = '') => d.tarefas.push({ id: id++, txt, area, data: n === null ? '' : somaDias(hoje, n), feita, rep });
  // Meses de antes do app, para o Histórico por banco: cada saldo é o do mês anterior mais o que entrou menos o que saiu
  d.historico = [];
  [['picpay', 40, [[620, 588.4], [700, 655.1], [540, 602.3]]], ['inter', 310.5, [[1850, 1790.2], [1850, 1905.75], [2100, 1980]]]].forEach(([banco, ini, l]) => { let saldo = ini; l.forEach(([entrou, saiu], n) => { saldo = round2(saldo + entrou - saiu); d.historico.push({ banco, k: shiftKey(k0, n - 8), entrou, saiu, saldo, ...(banco === 'inter' && n === 2 ? { obs: 'Entrou o 13º' } : {}) }); }); });
  t('Entregar o trabalho de metodologia', 'Faculdade', 0);
  t('Mandar o orçamento para a cliente', 'Carreira', 0);
  t('Pagar o boleto do condomínio', 'Casa', -1, 'mes');
  t('Estudar para a prova de estatística', 'Faculdade', 2);
  t('Postar os trabalhos da semana', 'Carreira', 3, 'semana');
  t('Marcar dentista', 'Pessoal', 9);
  t('Organizar o portfólio', 'Carreira', null);
  t('Comprar presente da mãe', 'Pessoal', -2, '', somaDias(hoje, -1));
  const h = (nome, vezes, alvo, un, f, auto = '') => { const log = {}; for (let i = 0; i < 35; i++) { const x = somaDias(hoje, -i), n = f(x, i, (isoToDate(x).getDay() + 6) % 7); if (n) log[x] = n; } d.habitos.push({ id: id++, nome, vezes, alvo, un, auto, log }); };
  h('Anotar os gastos', 7, 1, '', () => 0, 'gastos');
  h('Beber água', 7, 8, 'copos', (x, i) => (i === 0 ? 5 : rnd() < 0.75 ? 8 : 6));
  h('Fazer exercício', 1, 1, '', (x, i, sem) => (sem === 2 ? 1 : 0));
  h('Ler um pouco', 4, 1, '', (x, i, sem) => (i && [0, 1, 3, 5].includes(sem) ? 1 : 0));
  return d;
}
/** Preços inventados para o exemplo não depender da internet. */
function dadosTesouroDemo(desde = todayISO()) {
  const h = todayISO(), dias = [];
  let i = 0;
  for (let d = desde; d <= h; d = somaDias(d, 1), i++) { const sem = isoToDate(d).getDay(); if (sem && sem < 6) { const p = round2(2950 * (1 + i * 0.00042) * (1 + 0.012 * Math.sin(i / 11) + 0.004 * Math.sin(i / 2.7))); dias.push([d, round2(p * 1.006), p, 7.47]); } }
  const t = (titulo, venc, nome, taxa, pu) => ({ titulo, venc, nome, taxa, pu });
  return { dias, lista: { em: h, titulos: [t('Tesouro IPCA+', '2029-05-15', 'Tesouro IPCA+ 2029', 7, 4118.2), t('Tesouro IPCA+', '2032-08-15', 'Tesouro IPCA+ 2032', 7.47, 3237.88), t('Tesouro Prefixado', '2029-01-01', 'Tesouro Prefixado 2029', 13.47, 780.25), t('Tesouro Selic', '2029-03-01', 'Tesouro Selic 2029', 0.07, 20610.8)] } };
}
/** Troca entre o exemplo cheio e uma conta vazia, para ver como é chegar. */
let demoNova = false;
function abrirDemo(nova) {
  demoNova = nova;
  closeAllModals(); closePopover(); fecharGuia();
  const pref = { marca: data.prefs.marca, visual: data.prefs.visual };
  data = nova ? emptyData() : normalizeData(dadosDemo());
  Object.assign(data.prefs, pref);
  lancarParcelas();
  _memory = null; _extIndex = null;
  $('#demoTroca').textContent = nova ? 'Ver o exemplo cheio' : 'Ver como começa';
  go('home');
  if (nova) comecar();
}
ACTIONS['demo-troca'] = () => abrirDemo(!demoNova);
function iniciarDemo() {
  DEMO = true;
  isPremium = true;
  const nome = str(Marca.params.get('demo')).replace(/[^\p{L} '-]/gu, '').slice(0, 24);
  fbUser = { uid: 'demo', displayName: nome || 'Ana', email: '' };
  booted = true;
  const faixa = $('#faixaDemo');
  faixa.hidden = false;
  const entrar = $('a', faixa);
  if (entrar) entrar.href = location.pathname + (Marca.daUrl ? '?marca=' + Marca.daUrl : '');
  data = normalizeData(dadosDemo());
  lancarParcelas();
  ui.month = currentKey();
  showScreen('app');
  setSync('ok', 'Exemplo');
  if (Marca.params.has('novo')) abrirDemo(true); else renderAll();
}
