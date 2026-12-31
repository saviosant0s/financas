/*
  O que a API responde e anota. Este arquivo não é um módulo: roda DENTRO do código do app (api/_lib/app.js),
  com as mesmas funções das telas (contaSaldo, faturasDo, projecao, gravarTransf…). A conta é uma só.
  atender() recebe e devolve texto JSON, para nada do servidor vazar para dentro do app nem o contrário.
*/
'use strict';
const recusar = (status, msg) => { throw Object.assign(new Error(msg), { api: status }); };
const MESES_MAX = 24;

/* ─── Ler o que veio no pedido ─────────────────────────────────────── */
function lerValor(v, nome = 'valor', zero = false) {
  const n = typeof v === 'number' ? round2(v) : typeof v === 'string' ? parseMoney(v) : NaN;
  if (!isFinite(n) || n < 0 || (!zero && !n) || n > 1e9) recusar(400, `"${nome}" precisa ser um número ${zero ? 'a partir de zero' : 'maior que zero'}, em reais.`);
  return n;
}
function lerDia(v, nome = 'data', padrao = todayISO()) {
  if (v == null || v === '') return padrao;
  const s = String(v), d = new Date(`${s}T12:00:00Z`);
  if (!/^20\d\d-\d\d-\d\d$/.test(s) || isNaN(d) || d.toISOString().slice(0, 10) !== s) recusar(400, `"${nome}" precisa ser um dia, no formato AAAA-MM-DD.`);
  return s;
}
function lerMes(v, padrao = currentKey(), nome = 'mes') {
  if (v == null || v === '') return padrao;
  if (!isKey(String(v))) recusar(400, `"${nome}" precisa ser um mês, no formato AAAA-MM.`);
  return String(v);
}
const lerTexto = (v, max = 80) => (v == null ? '' : str(String(v)).slice(0, max));
/** Texto com limite de verdade: passou, recusa em vez de cortar. Número vai no campo dele, não no meio do texto. */
function lerCurto(v, nome, max) {
  const s = v == null ? '' : str(String(v)).replace(/\s+/g, ' ');
  if (s.length > max) recusar(400, `"${nome}" vai até ${max} letras. O que for número tem campo próprio.`);
  return s;
}
/** Acha pelo id ou pelo nome. No endereço, o "+" de "Tesouro IPCA+ 2032" pode chegar como espaço: por último, só letras e números. */
function achar(ref, lista, oque) {
  const r = lerTexto(ref, 80), so = (s) => norm(s).replace(/[^a-z0-9]/g, '');
  const l = [(c) => c.id === r, (c) => norm(c.nome) === norm(r), (c) => so(r) && so(c.nome) === so(r)].map((f) => lista.filter(f)).find((x) => x.length) || [];
  if (!r || !l.length) recusar(404, `Não achei ${oque} "${r}".`);
  if (l.length > 1) recusar(409, `Há mais de um "${r}". Use o id.`);
  return l[0];
}
const contaOpcional = (ref, cartao = true) => (ref == null || ref === '' ? null : achar(ref, data.contas.filter((c) => cartao || c.tipo !== 'cartao'), 'a conta'));

/* ─── Como cada coisa sai ──────────────────────────────────────────── */
const nomeConta = (id) => (contaById(id) ? { id, nome: contaNome(id) } : null);
function movParaFora(c, m) {
  return { id: m.t ? `t${m.t.id}` : m.tx ? `g${m.tx.id}` : m.e ? `e${m.e.id}` : '', data: m.date || null, tipo: m.ini ? 'saldo_inicial' : m.banco ? 'acerto_do_banco' : m.tx ? 'saida' : m.e ? 'entrada' : m.t.aj ? 'ajuste' : 'transferencia', nome: nomeMov(c, m), valor: m.val, saldo: m.saldo, outraConta: nomeConta(m.outra), ...(m.q ? { titulos: m.q } : {}) };
}
const movimentosParaFora = (c, q) => movimentosDe(c).reverse().slice(0, clamp(Math.round(+q.limite || 100), 1, 500)).map((m) => movParaFora(c, m));
/** Até que dia vai o saldo previsto: o do pedido ou o mesmo que o app mostra. */
function ateQuando(q) {
  const ate = lerDia(q.ate, 'ate', projAte());
  if (ate <= todayISO()) recusar(400, '"ate" precisa ser um dia que ainda não chegou.');
  if (ate > fimDoMes(shiftKey(currentKey(), 12))) recusar(400, '"ate" vai no máximo até um ano para a frente.');
  return ate;
}
function contaParaFora(c, ate) {
  const s = contaSaldo(c), p = projecao(ate, c);
  return { id: c.id, nome: c.nome, saldo: s.val, saldoVemDoBanco: s.banco, atualizadoEm: s.banco ? s.em || null : null, previsto: { ate, saldo: p.final, menorSaldo: p.menor.val, menorSaldoEm: p.menor.date } };
}
const itemPrevisto = (i) => ({ data: i.date, ...(i.atraso ? { eraPara: i.atraso } : {}), nome: i.nome, valor: i.val, saldoDepois: i.saldo });
const recsParaFora = (f) => f.recs.map((o) => ({ id: o.r.id, nome: o.r.desc, valor: o.r.val, data: o.date }));
/** total é o oficial, igual ao do banco. A recorrência que ainda não caiu vem à parte. */
function faturaParaFora(f, itens) {
  return { cartao: nomeConta(f.c.id), mes: f.K, estado: f.estado, fecha: f.fecha || null, vence: f.vence || null, total: f.total, pago: f.pago, falta: f.falta, parcelas: f.parcelas, aindaVaiEntrar: f.previsto, recorrenciasPrevistas: recsParaFora(f), totalComRecorrencias: f.comRecs,
    ...(itens ? { naoLancado: f.ajuste || 0, itens: f.itens.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).map((i) => ({ data: i.date || null, nome: nomeTx({ desc: i.desc, cat: i.cat || '' }), categoria: i.cat || null, valor: i.val, parcela: i.parc || null, previsto: !!i.previsto })), pagamentos: f.pagamentos.map((t) => ({ data: t.date, valor: t.val, saiuDe: nomeConta(t.de) })) } : {}) };
}
function cartaoParaFora(c) {
  const fats = faturasDo(c), aberta = fats.get(faturaDe(c, todayISO())), usado = c.limite ? limiteUsado(c, fats) : null, l = [...fats.values()].sort((a, b) => a.K.localeCompare(b.K));
  return { id: c.id, nome: c.nome, banco: c.banco || null, fechaNoDia: c.fecha || null, venceNoDia: c.vence || null, limite: c.limite || null, limiteUsado: usado, limiteLivre: c.limite ? round2(c.limite - usado) : null, pagaCom: nomeConta(c.debita),
    faturaAberta: aberta ? faturaParaFora(aberta) : null, paraPagar: l.filter((f) => f.estado === 'fechada' || f.estado === 'atrasada').map((f) => faturaParaFora(f)), proximas: l.filter((f) => f.estado === 'futura' && (f.total || f.tRecs)).map((f) => ({ mes: f.K, total: f.total, parcelas: f.parcelas, totalComRecorrencias: f.comRecs })),
    avisos: avisosDeCartao([c]).map((a) => ({ tipo: a.tipo, mes: a.f.K, data: a.dia, valor: a.f.falta })) };
}
function cofreParaFora(c) {
  const s = contaSaldo(c), m = metaDoCofre(c, s.val);
  return { id: c.id, nome: c.nome, saldo: s.val, saldoVemDoBanco: s.banco, meta: m ? { valor: m.val, prazo: m.prazo || null, falta: m.falta, porMes: m.porMes || null, pct: round2(m.pct) } : null };
}
function investParaFora(c) {
  const r = resumoInvest(c), i = c.inv, tes = ehTesouro(c);
  return { id: c.id, nome: c.nome, tipo: i.tipo, valorAtual: r.valor, aplicado: r.aplicado, rendeu: r.rendeu, rendeuPct: round2(r.pct), ...(tes ? { titulo: i.titulo, vencimento: i.venc, titulos: r.q, preco: i.pu || null, precoEm: i.puEm || null, taxa: i.taxa == null ? null : i.taxa, taxaEscrita: taxaFalada(i.titulo, i.taxa) || null } : { atualizadoEm: Object.keys(c.valores || {}).sort().pop() || null }) };
}
function recParaFora(r, k = currentKey()) {
  const o = ocorrencias(k).find((x) => x.r === r);
  return { id: r.id, tipo: r.kind === 'in' ? 'entrada' : 'saida', nome: r.desc, valor: r.val, categoria: r.cat || null, conta: nomeConta(r.conta), dia: r.dia, diaUtil: !!r.util, ateODia: r.ate || null, desde: r.ini, fim: r.fim || null, noMes: o ? { mes: k, data: o.date, feito: !!o.real, pulado: !!o.pulo } : null };
}

const REPETE = { semana: 'semana', mes: 'mes' };
const tarefaParaFora = (t) => ({ id: String(t.id), titulo: t.txt, descricao: t.nota || null, data: t.data || null, area: t.area || null, repete: t.rep || null, feitaEm: t.feita || null });
const mesHist = (h) => ({ [h.k.length === 4 ? 'ano' : 'mes']: h.k, entrou: h.entrou, saiu: h.saiu, saldo: h.saldo, ...(h.cartao ? {} : { transferenciasEntrou: h.entrouSeu == null ? null : h.entrouSeu, transferenciasSaiu: h.saiuSeu == null ? null : h.saiuSeu }), observacao: h.obs || null });
const bancoHistParaFora = (b) => ({ banco: b.nome, cartao: b.cartao, entrou: b.entrou, saiu: b.saiu, ultimoSaldo: b.ultimo ? b.ultimo.saldo : null, ultimoSaldoEm: b.ultimo ? b.ultimo.k : null, observacao: b.ano && b.ano.obs ? b.ano.obs : null, meses: (b.meses.length ? b.meses : b.ano ? [b.ano] : []).map(mesHist) });
/** O banco pelo nome, com o jeito de escrever do app, ou um banco que não está na lista dele. */
function lerBanco(v) {
  const n = lerCurto(v, 'banco', 40), b = n && bancoPeloNome(norm(n));
  if (!n) recusar(400, 'Mande "banco".');
  return b ? { banco: b, nome: BANCOS[b].nome } : { banco: '', nome: n };
}

/* ─── Leitura ──────────────────────────────────────────────────────── */
const LER = {
  contas: ([ref], q) => {
    const l = data.contas.filter((c) => c.tipo === 'conta'), ate = ateQuando(q);
    if (ref == null) return { contas: l.map((c) => contaParaFora(c, ate)) };
    const c = achar(ref, l, 'a conta');
    return { ...contaParaFora(c, ate), previstos: projecao(ate, c).itens.map(itemPrevisto), movimentos: movimentosParaFora(c, q) };
  },
  saldos: (_, q) => {
    const r = contasResumo(), k = currentKey(), ate = ateQuando(q), p = projecao(ate), m = camadasDoMes(k), abertas = cartoes().filter(temDatas).flatMap((c) => [...faturasDo(c).values()].filter((f) => ['aberta', 'fechada', 'atrasada'].includes(f.estado))), aberto = round2(sum(abertas, (f) => f.falta) + sum(cartoes().filter((c) => !temDatas(c)), (c) => Math.max(-contaSaldo(c).val, 0)));
    return { hoje: todayISO(), contas: r.contas, guardado: r.guardado, investido: r.investido, faturasAbertas: aberto, recorrenciasPrevistasNasFaturas: round2(sum(abertas, (f) => f.tRecs)),
      previsto: { ate, saldo: p.final, entra: p.entra, sai: p.sai, menorSaldo: p.menor.val, menorSaldoEm: p.menor.date, itens: p.itens.map(itemPrevisto) },
      mes: { mes: k, entra: m.renda, contasFixas: m.fixas, diaADia: m.dia, guardado: m.guardado, sobra: m.livre } };
  },
  cartoes: ([ref]) => (ref == null ? { cartoes: cartoes().map(cartaoParaFora) } : cartaoParaFora(achar(ref, cartoes(), 'o cartão'))),
  faturas: (_, q) => {
    const cs = q.cartao ? [achar(q.cartao, cartoes(), 'o cartão')] : cartoes(), mes = q.mes ? lerMes(q.mes) : '';
    return { faturas: cs.flatMap((c) => { const fats = faturasDo(c); return mes ? [fats.get(mes) || faturaVazia(c, mes)] : [...fats.values()].filter((f) => f.estado !== 'antiga' && (f.total || f.pago || f.tRecs)); }).sort((a, b) => a.K.localeCompare(b.K)).map((f) => faturaParaFora(f, !!mes)) };
  },
  cofrinhos: ([ref], q) => {
    if (ref == null) return { total: contasResumo().guardado, cofrinhos: cofrinhos().map(cofreParaFora) };
    const c = achar(ref, cofrinhos(), 'o cofrinho');
    return { ...cofreParaFora(c), movimentos: movimentosParaFora(c, q) };
  },
  investimentos: ([ref], q) => {
    if (ref == null) return { total: contasResumo().investido, investimentos: investimentos().map(investParaFora) };
    const c = achar(ref, investimentos(), 'o investimento');
    return { ...investParaFora(c), movimentos: movimentosParaFora(c, q) };
  },
  recorrencias: (_, q) => { const k = lerMes(q.mes); return { mes: k, recorrencias: data.recorrentes.filter((r) => !r.fim || r.fim >= currentKey()).map((r) => recParaFora(r, k)) }; },
  'mes-que-vem': (_, q) => {
    const K = lerMes(q.mes, shiftKey(currentKey(), 1)), m = contaDoMes(K);
    if (Math.abs(monthsBetween(currentKey(), K)) > MESES_MAX) recusar(400, `"mes" vai no máximo ${MESES_MAX} meses para cada lado.`);
    return { mes: K, entra: m.entra, comprometido: m.sai, livre: round2(m.entra - m.sai), faturas: m.faturas.map((f) => ({ cartao: nomeConta(f.c.id), valor: f.falta, vence: f.vence || null })),
      recorrenciasNosCartoes: m.nosCartoes.map((f) => ({ cartao: nomeConta(f.c.id), valor: f.tRecs, vence: f.vence || null, recorrencias: recsParaFora(f) })),
      contas: m.recs.map((o) => ({ nome: o.r.desc, valor: o.r.val, data: o.date })).concat(m.fixas.map((f) => ({ nome: f.cat, valor: f.falta, data: f.vence || null }))), parcelasForaDoCartao: m.tParc, jaAnotado: m.ja };
  },
  movimentos: (_, q) => {
    const k = lerMes(q.mes), s = stats(k);
    return { mes: k, entrou: s.renda, saiu: s.spent, movimentos: allTx(k).map((t) => ({ id: `g${t.id}`, tipo: 'saida', data: t.date || null, nome: nomeTx(t), valor: t.val, categoria: t.cat, conta: nomeConta(t.conta), parcela: t.parc || null, destinatario: nomeQuem(t) || null }))
      .concat(incomes(k).map((e) => ({ id: `e${e.id}`, tipo: 'entrada', data: e.date || null, nome: nomeQuem(e) || e.desc, valor: e.val, categoria: e.cat || null, conta: nomeConta(e.conta), parcela: null, destinatario: nomeQuem(e) || null }))).sort((a, b) => (b.data || '').localeCompare(a.data || '')) };
  },
  tarefas: (_, q) => ({ tarefas: data.tarefas.filter((t) => (q.feitas === '1' ? t.feita : !t.feita)).sort((a, b) => (q.feitas === '1' ? b.feita.localeCompare(a.feita) || b.id - a.id : ordemTarefa(a, b))).slice(0, clamp(Math.round(+q.limite || 200), 1, 1000)).map(tarefaParaFora) }),
  historico: (_, q) => {
    const ano = q.ano == null || q.ano === '' ? currentKey().slice(0, 4) : String(q.ano), so = q.banco ? lerBanco(q.banco) : null;
    if (!/^20\d\d$/.test(ano)) recusar(400, '"ano" precisa ser um ano, no formato AAAA.');
    return { ano, bancos: bancosDoAno(ano).filter((b) => !so || norm(b.nome) === norm(so.nome) || (so.banco && b.banco === so.banco)).map(bancoHistParaFora) };
  },
  categorias: () => ({ categorias: knownCategories().map((c) => ({ nome: c.name, tipo: ({ N: 'necessidade', D: 'desejo', P: 'futuro', T: 'transferencia', E: 'emprestimo' })[c.tipo] || null, nomesAntigos: (catItem(c.name) || { de: [] }).de.map((x) => x.nome) })) })
};

/* ─── Escrita ──────────────────────────────────────────────────────── */
/** Mês novo ou parcela que chegou: o app faria isto ao abrir. */
function emDia(k = currentKey()) { if (data.prefs.autoPlan) { ensureMonthPlanned(currentKey()); if (k > currentKey()) ensureMonthPlanned(k); } lancarParcelas(); }
function semDinheiro(de, val) { const m = faltaDinheiro(de, val); if (m) recusar(409, `${m}.`); }
const ESCREVER = {
  movimentos: ([], b) => {
    const val = lerValor(b.valor), date = lerDia(b.data), k = date.slice(0, 7), desc = lerTexto(b.descricao, 120), conta = contaOpcional(b.conta);
    if (!['entrada', 'saida'].includes(b.tipo)) recusar(400, '"tipo" precisa ser "entrada" ou "saida".');
    if (conta && conta.inv) recusar(400, 'Para investimento, use /investimentos/{id}/movimentos.');
    emDia(k);
    if (b.tipo === 'entrada') {
      const g = !b.categoria && desc ? guessCategory(desc, 'in') : null, cat = lerTexto(b.categoria, 60) || (g ? g.cat : ''), e = { id: newId(), desc: desc || 'Entrada', val, date, ...(cat ? { cat } : {}), ...(conta ? { conta: conta.id } : {}) };
      (data.rendas[k] || (data.rendas[k] = [])).push(e);
      return { id: `e${e.id}`, tipo: 'entrada', data: date, nome: e.desc, valor: val, categoria: cat || null, conta: conta ? { id: conta.id, nome: conta.nome, saldo: contaSaldo(conta).val } : null };
    }
    const g = !b.categoria && desc ? guessCategory(desc) : null, nome = nomeAtual(lerTexto(b.categoria, 60) || (g ? g.cat : '')), sei = knownCategories().find((c) => norm(c.name) === norm(nome));
    if (!nome) recusar(400, 'Não sei a categoria deste gasto. Mande "categoria".');
    const cat = sei ? sei.name : nome, tipo = sei ? sei.tipo : (g && g.tipo) || inferTipo(nome), n = b.parcelas == null ? 1 : +b.parcelas;
    if (!Number.isInteger(n) || n < 1 || n > 120) recusar(400, '"parcelas" vai de 1 a 120.');
    if (n > 1) {
      if (val * 100 < n) recusar(400, 'Parcelas demais para esse valor.');
      const x = criarCompra({ desc: desc || cat, total: val, n, conta: conta ? conta.id : '', cat, tipo, data: date, primeira: date }), ps = parcelasDe(x);
      return { id: x.id, tipo: 'compra_parcelada', data: date, nome: x.desc, valor: val, categoria: cat, conta: conta ? nomeConta(conta.id) : null, parcelas: ps.map((p) => ({ n: p.i, valor: p.val, data: p.date, fatura: p.fat || null })) };
    }
    const { c, t } = porGasto(k, { desc, val, date, conta: conta ? conta.id : '', cat, tipo }), gasto = txTotal(c), cartao = conta && conta.tipo === 'cartao';
    return { id: `g${t.id}`, tipo: 'saida', data: date, nome: nomeTx({ ...t, cat: c.cat }), valor: val, categoria: c.cat, limiteDaCategoria: c.plan == null ? null : { limite: c.plan, gasto, resta: round2(c.plan - gasto) }, conta: conta ? { id: conta.id, nome: conta.nome, ...(cartao ? { fatura: faturaTx(conta, t, k) } : { saldo: contaSaldo(conta).val }) } : null };
  },
  /** Guardar, tirar, aplicar e resgatar. */
  guardado: (c, b) => {
    const tirar = c.inv ? 'resgatar' : 'tirar', por = c.inv ? 'aplicar' : 'guardar', val = lerValor(b.valor), date = lerDia(b.data), outra = contaOpcional(b.conta, false), q = b.titulos == null ? 0 : +b.titulos;
    if (![tirar, por].includes(b.tipo)) recusar(400, `"tipo" precisa ser "${por}" ou "${tirar}".`);
    if (outra && outra.id === c.id) recusar(400, '"conta" precisa ser outro lugar.');
    if (!(q >= 0)) recusar(400, '"titulos" precisa ser um número.');
    const sai = b.tipo === tirar, de = sai ? c.id : outra ? outra.id : '', para = sai ? (outra ? outra.id : '') : c.id;
    semDinheiro(de, val); emDia();
    const t = gravarTransf(null, { date, de, para, val, desc: lerTexto(b.motivo), cof: b.mexeNaSobra !== false, q: round6(q) });
    return { id: `t${t.id}`, tipo: b.tipo, data: date, valor: val, motivo: t.desc, conta: outra ? { id: outra.id, nome: outra.nome, saldo: contaSaldo(outra).val } : null, [c.inv ? 'investimento' : 'cofrinho']: c.inv ? investParaFora(c) : cofreParaFora(c) };
  },
  cofrinhos: ([ref, acao], b) => { if (acao !== 'movimentos') recusar(404, 'Este endereço não existe.'); return ESCREVER.guardado(achar(ref, cofrinhos(), 'o cofrinho'), b); },
  investimentos: ([ref, acao], b) => {
    const c = achar(ref, investimentos(), 'o investimento');
    if (acao === 'movimentos') return ESCREVER.guardado(c, b);
    if (acao !== 'valor') recusar(404, 'Este endereço não existe.');
    if (ehTesouro(c)) recusar(409, 'O valor deste vem do Tesouro, não precisa atualizar.');
    informarValor(c, todayISO(), lerValor(b.valor, 'valor', true));
    return investParaFora(c);
  },
  transferencias: ([], b) => {
    const val = lerValor(b.valor), date = lerDia(b.data), l = data.contas.filter((c) => c.tipo !== 'cartao'), de = achar(b.de, l, 'a conta de saída'), para = achar(b.para, l, 'a conta de destino');
    if (de === para) recusar(400, '"de" e "para" precisam ser lugares diferentes.');
    semDinheiro(de.id, val); emDia();
    const t = gravarTransf(null, { date, de: de.id, para: para.id, val, desc: lerTexto(b.motivo), cof: b.mexeNaSobra !== false });
    return { id: `t${t.id}`, data: date, valor: val, motivo: t.desc, de: { id: de.id, nome: de.nome, saldo: contaSaldo(de).val }, para: { id: para.id, nome: para.nome, saldo: contaSaldo(para).val } };
  },
  contas: ([ref, acao], b) => {
    if (acao !== 'saldo') recusar(404, 'Este endereço não existe.');
    const c = achar(ref, data.contas.filter((x) => x.tipo !== 'cartao'), 'a conta'), v = typeof b.saldo === 'number' ? round2(b.saldo) : parseMoney(b.saldo), antes = contaSaldo(c).val;
    if (!isFinite(v) || Math.abs(v) > 1e9) recusar(400, '"saldo" precisa ser um número, em reais.');
    if (c.inv) recusar(400, 'Para investimento, use /investimentos/{id}/valor.');
    if (c.tipo === 'invest' && v < 0) recusar(400, 'Cofrinho não fica negativo.');
    let t = null;
    if (c.saldoBanco != null) { c.saldoBanco = v; c.saldoEm = todayISO(); } else t = acertarSaldo(c, v, lerTexto(b.motivo));
    return { id: c.id, nome: c.nome, saldoAntes: antes, saldo: contaSaldo(c).val, ajuste: t ? round2(v - antes) : 0 };
  },
  cartoes: ([ref, acao], b) => {
    const c = achar(ref, cartoes(), 'o cartão');
    if (!['fatura', 'pagamento'].includes(acao)) recusar(404, 'Este endereço não existe.');
    if (!temDatas(c)) recusar(409, 'Este cartão ainda não tem o dia que fecha e o dia que vence. Complete no app.');
    const deve = [...faturasDo(c).values()].filter((f) => f.estado === 'fechada' || f.estado === 'atrasada').map((f) => f.K).sort()[0], aberta = faturaDe(c, todayISO());
    if (acao === 'fatura') {
      const K = lerMes(b.mes, aberta), recs = (faturasDo(c).get(K) || faturaVazia(c, K)).recs, inclui = b.jaInclui == null ? [] : [].concat(b.jaInclui).map((x) => achar(x, recs.map((o) => ({ id: o.r.id, nome: o.r.desc, o })), 'a recorrência prevista nesta fatura').o);
      new Set(inclui).forEach((o) => confirmarRec(o.r, o.k, { date: o.date }));
      acertarFatura(c, K, lerValor(b.total, 'total', true));
      return faturaParaFora(faturasDo(c).get(K) || faturaVazia(c, K));
    }
    const K = lerMes(b.mes, deve || aberta), f = faturasDo(c).get(K) || faturaVazia(c, K), val = b.valor == null ? f.falta : lerValor(b.valor), de = contaOpcional(b.conta, false) || contaById(c.debita) || null;
    if (!val) recusar(409, 'Esta fatura não tem nada para pagar.');
    if (de) semDinheiro(de.id, val);
    pagarFatura(c, K, { date: lerDia(b.data), de: de ? de.id : '', val });
    return { ...faturaParaFora(faturasDo(c).get(K)), saiuDe: de ? { id: de.id, nome: de.nome, saldo: contaSaldo(de).val } : null };
  },
  recorrencias: ([], b) => {
    const val = lerValor(b.valor), desc = lerTexto(b.nome, 80), util = !!b.diaUtil, dia = +b.dia, ate = b.ateODia == null ? 0 : +b.ateODia, conta = contaOpcional(b.conta);
    if (!['entrada', 'saida'].includes(b.tipo)) recusar(400, '"tipo" precisa ser "entrada" ou "saida".');
    if (!desc) recusar(400, 'Mande "nome".');
    if (!Number.isInteger(dia) || dia < 1 || dia > (util ? 22 : 31)) recusar(400, `"dia" vai de 1 a ${util ? '22, quando é dia útil' : 31}.`);
    if (ate && !(Number.isInteger(ate) && ate > dia && ate <= 31 && !util)) recusar(400, '"ateODia" precisa ser depois de "dia", até 31.');
    if (conta && (conta.inv || (conta.tipo === 'cartao' && b.tipo === 'entrada'))) recusar(400, 'Esta conta não serve para isso.');
    const r = montarRec({ kind: b.tipo === 'entrada' ? 'in' : 'out', desc, val, cat: lerTexto(b.categoria, 60), conta: conta ? conta.id : '', dia, util, ate }), ini = lerMes(b.desde, iniDaRec(r), 'desde'), fim = lerMes(b.fim, '', 'fim');
    if (fim && fim < ini) recusar(400, '"fim" vem antes de "desde".');
    const nova = { id: novoId('rc'), ...r, ini, fim, pulos: [] };
    data.recorrentes.push(nova);
    return recParaFora(nova, ini);
  }
};

/** Tarefa é uma coisa para fazer. Histórico de banco e parágrafo são recusados, com o lugar certo no recado. */
ESCREVER.tarefas = ([id, acao], b) => {
  if (id != null) {
    if (acao !== 'feita') recusar(404, 'Este endereço não existe.');
    const t = data.tarefas.find((x) => String(x.id) === id);
    if (!t) recusar(404, `Não achei a tarefa "${lerTexto(id, 40)}".`);
    if (!t.feita) marcarFeita(t);
    const prox = t.prox && data.tarefas.find((x) => x.id === t.prox);
    return { ...tarefaParaFora(t), proxima: prox ? tarefaParaFora(prox) : null };
  }
  if (typeof b.titulo === 'string' && ehHist(b.titulo)) recusar(400, 'Isto é histórico de banco, não tarefa. Use POST /historico, um pedido por mês, com os valores em campos.');
  const titulo = lerCurto(b.titulo, 'titulo', TITULO_MAX), nota = lerCurto(b.descricao, 'descricao', NOTA_MAX), nome = lerCurto(b.area, 'area', 40), dia = lerDia(b.data, 'data', ''), rep = b.repete == null || b.repete === '' ? '' : REPETE[b.repete];
  if (!titulo) recusar(400, 'Mande "titulo".');
  if (rep === undefined) recusar(400, '"repete" precisa ser "semana" ou "mes".');
  const area = nome && areas().find((a) => norm(a) === norm(nome));
  if (nome && !area) recusar(400, `Não há a área "${nome}". As suas são: ${areas().join(', ')}.`);
  return tarefaParaFora(criarTarefa(titulo, { nota, area: area || '', data: dia || (rep ? todayISO() : ''), rep }));
};
/** O que entrou, saiu e o saldo de um banco em um mês. Mandar de novo o mesmo mês troca só o que veio. */
ESCREVER.historico = ([], b) => {
  const onde = lerBanco(b.banco), k = String(b.mes == null || b.mes === '' ? (b.ano == null ? '' : b.ano) : b.mes), v = {};
  if (!isKey(k) && !/^20\d\d$/.test(k)) recusar(400, 'Mande "mes", no formato AAAA-MM, ou "ano", no formato AAAA.');
  ['entrou', 'saiu'].forEach((c) => { if (b[c] != null && b[c] !== '') v[c] = lerValor(b[c], c, true); });
  if (b.saldo != null && b.saldo !== '') { v.saldo = typeof b.saldo === 'number' ? round2(b.saldo) : parseMoney(b.saldo); if (!isFinite(v.saldo) || Math.abs(v.saldo) > 1e9) recusar(400, '"saldo" precisa ser um número, em reais.'); }
  // Quanto daquilo foi dinheiro da pessoa mudando de conta: sai da soma dos gráficos e de O ano
  [['transferenciasEntrou', 'entrou'], ['transferenciasSaiu', 'saiu']].forEach(([campo, c]) => {
    if (b[campo] == null || b[campo] === '') return;
    const ja = data.historico.find((x) => x.id === idHist({ ...onde, k, cartao: b.cartao === true })), max = v[c] != null ? v[c] : ja && ja[c];
    v[c + 'Seu'] = lerValor(b[campo], campo, true);
    if (max == null || v[c + 'Seu'] > max) recusar(400, `"${campo}" não pode passar de "${c}".`);
  });
  const obs = lerCurto(b.observacao, 'observacao', 140);
  if (!Object.keys(v).length && !obs) recusar(400, 'Mande "entrou", "saiu", "saldo" ou "observacao".');
  const h = gravarHist({ ...onde, k, ...v, obs, cartao: b.cartao === true }), l = bancosDoAno(k.slice(0, 4)).find((x) => x.meses.includes(h) || x.ano === h), i = l.meses.indexOf(h), furo = i > 0 ? furoHist(h, l.meses[i - 1]) : 0;
  return { banco: l.nome, cartao: l.cartao, ...mesHist(h), naoBate: furo || null };
};

/* ─── Porta de entrada ─────────────────────────────────────────────── */
function atender(entrada) {
  const { metodo, rota, q, corpo, campos, precos, copia, copiaCats } = JSON.parse(entrada), [nome, ...resto] = rota, mapa = metodo === 'GET' ? LER : ESCREVER;
  try {
    if (!Object.prototype.hasOwnProperty.call(mapa, nome) || nome === 'guardado' || resto.length > (metodo === 'GET' ? 1 : 2) || (metodo !== 'GET' && resto.length && !['contas', 'cartoes', 'cofrinhos', 'investimentos', 'tarefas'].includes(nome)) || (nome === 'tarefas' && resto.length === 1) || (resto.length && metodo === 'GET' && !['contas', 'cartoes', 'cofrinhos', 'investimentos'].includes(nome)) || (resto.length !== 2 && ['cofrinhos', 'investimentos', 'contas', 'cartoes'].includes(nome) && metodo !== 'GET')) recusar(404, 'Este endereço não existe. Veja o API.md.');
    const raw = fromFS(campos);
    if (isLegacy(raw)) recusar(409, 'Abra o app uma vez para atualizar os seus dados.');
    // Um aparelho com a versão antiga pode ter gravado sem os campos novos: marca como incompleta e deixa o app devolver
    const esq = num((raw.meta || {}).esq);
    data = deserialize(esq < ESQ ? devolverNovos(raw, null, { 2: esq < 2, 3: esq < 3, 4: esq < 4, 5: esq === 4.5 || (esq < 5 && !!copia), 6: esq === 5.5 || !!copiaCats, copia: copia ? fromFS(copia) : null }) : raw);
    fbUser = { uid: 'api' };
    // Preço do Tesouro de hoje, se já saiu depois da última vez que o app abriu
    (precos || []).forEach((p) => data.contas.forEach((c) => { if (ehTesouro(c) && c.inv.titulo === p.titulo && c.inv.venc === p.venc && p.em > (c.inv.puEm || '')) Object.assign(c.inv, { pu: p.venda, puEm: p.em, taxa: p.taxa }); }));
    if (metodo === 'GET') { emDia(); return JSON.stringify({ status: 200, corpo: mapa[nome](resto, q) }); }
    const la = num(data.updatedAt), out = mapa[nome](resto, corpo);
    data.updatedAt = Math.max(Date.now(), la + 1);
    return JSON.stringify({ status: 201, corpo: out, campos: toFS(JSON.parse(snapshot())) });
  } catch (e) {
    if (!e.api) throw e;
    return JSON.stringify({ status: e.api, corpo: { error: e.message } });
  }
}
