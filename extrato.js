/* =====================================================================
   EXTRATO DO BANCO — traz o CSV (ou OFX) da conta, mês a mês.

   Lê o arquivo, mostra a prévia (passo 3 da janela de importar) e só grava quando a pessoa confirma (passo 4 conta o que entrou).
   Repetido é mesma data, mesmo valor e mesmo nome: pula. O mesmo arquivo de novo não entra, cada movimento tem uma impressão digital (ext 'csv:…').
   Dinheiro entre contas da pessoa, aplicação e pagamento de fatura viram transferência de um lado só: cartão, cofrinho e fatura não mudam.
   A regra do que é entrada de verdade está em soMudou. O que ficou fora da soma, e por quê, aparece em origem.js.
   Cada extrato fica em data.extratos, e tudo que veio nele leva o lote. Desfazer tira só o que tem o lote.
   ===================================================================== */
'use strict';

const EXTRATO_MAX = 900000;       // a conta inteira é um documento só, e ele tem limite de 1 MB na nuvem
const RE_APLICA = /\b(aplicacao|aplicacoes|resgate(?! (de )?(cashback|pontos|milhas))|rdb|cdb|lci|lca|caixinhas?|cofrinhos?|rende facil|dinheiro (reservado|retirado|guardado)|reserva (por|programada)|poupanca)\b/;
const RE_TESOURO = /\btesouro (direto|selic|ipca|prefixado|renda|educa)|\btd (selic|ipca|pre)/;
// Compra no débito também diz "cartão": só é fatura quando o que se paga é o cartão
const RE_FATURA = /\b(pagamento|pagto|pgto|pag|debito)\b.*\b(fatura|fat)\b|\bfatura (do |de )?cartao\b|\b(pagamento|pagto|pgto|pag) (do |de )?cartao\b(?! (de )?deb)|\bdeb(ito)? aut\w*.*\bcartao\b/;
const RE_DO_CARTAO = /\bvalor adicionado\b.*\bcartao de credito\b/;
const RE_CONTA_DE_CASA = /\b(vivo|claro|tim|oi|energ\w*|agua|luz|internet|net|enel|copel|cemig|light|sabesp|celular|telefone)\b/;
const RE_TITULAR = /mesma titularidade|mesmo titular/, RE_ENTRE = /entre (minhas )?contas/;
/** O nome da conta do Google, em palavras. Sem sobrenome não dá para reconhecer ninguém. */
const meuNome = () => { const l = idNome(fbUser && fbUser.displayName).split(' ').filter((w) => w.length > 1); return l.length > 1 ? l : null; };
/** Começa com o primeiro nome e traz o último, ou só tem palavras do nome dela. O banco às vezes corta o fim. */
function pareceEu(nome) {
  const eu = meuNome(), n = idNome(nome).split(' ').filter((w) => /[a-z]/.test(w) && !/^(d[aeo]s?|e)$/.test(w)), ult = eu && eu[eu.length - 1], fim = n[n.length - 1] || '';
  return !!eu && n.length > 1 && n[0] === eu[0] && (n.includes(ult) || (fim.length > 2 && ult.startsWith(fim)) || n.every((w) => eu.includes(w)));
}
/** É a própria pessoa? Pelo nome da conta do Google ou porque ela disse que esse nome é dela. */
function ehEu(nome) { const p = pessoaPeloNome(nome); return p ? !!p.eu : pareceEu(nome); }
/**
 * O dinheiro só mudou de lugar? Diz por quê: 'minha' (outra conta da pessoa), 'guardado' (RDB, caixinha), 'tesouro', 'fatura' ou 'cartao' (veio do limite).
 * Vazio é entrada ou gasto de verdade. Pix com o nome de outra pessoa é sempre de verdade, qualquer que seja o banco dela.
 */
function soMudou(raw, sai) {
  const quem = quemDoPix(raw), n = norm(semOBanco(raw));
  if (RE_TITULAR.test(norm(raw))) return 'minha';
  if (quem) return ehEu(quem) ? 'minha' : '';
  if (RE_TESOURO.test(n)) return 'tesouro';
  if (RE_APLICA.test(n)) return 'guardado';
  if (!sai && RE_DO_CARTAO.test(n)) return 'cartao';
  if (sai && RE_FATURA.test(n) && !RE_CONTA_DE_CASA.test(n)) return 'fatura';
  return RE_ENTRE.test(n) ? 'minha' : '';
}

/* ─── Ler o arquivo ────────────────────────────────────────────────── */
/** "1.234,56 D", "- R$ 50,00": o sinal pode vir antes, depois ou em letra. */
function valorDoBanco(s) {
  const t = str(s).replace(/r\$/gi, '').replace(/\s+/g, ''), m = t.match(/^(.*\d)\(?([cd])\)?$/i), v = parseNumberBR(m ? m[1] : t);
  return m ? { v: m[2].toLowerCase() === 'd' ? -Math.abs(v) : Math.abs(v), certo: true } : { v, certo: false };
}
const RE_SAI = /^(d|deb|debito|s|saida|-)$/, RE_ENTRA = /^(c|cre|cred|credito|e|entrada|\+)$/;
/** Linhas de um CSV → { itens: [{ v, date, desc }], semData, banco, cartao, semSinal } ou null se não parece extrato. */
function lerLinhasBanco(rows) {
  const H0 = rows.findIndex((r) => r.some((c) => /^(data|date|dt|dia|release.date)\b|^data_/.test(norm(c)) && c.length < 30) && r.some((c) => /^(valor|amount|montante|quantia|value|transaction.net|entrada|saida|credito|debito)/.test(norm(c)) && c.length < 30));
  let iD, iV = -1, iE = -1, iS = -1, iT = -1, textos, banco = '', cartao = false, corpo;
  if (H0 >= 0) {
    const H = rows[H0].map((c) => norm(c).replace(/_/g, ' ')), acha = (re, fora) => H.findIndex((h) => re.test(h) && !(fora && fora.test(h)));
    iD = acha(/^(data|date|dt|dia|release date)\b/); iV = acha(/^(valor|amount|montante|quantia|value|transaction net)/);
    iT = acha(/^(tipo|natureza|sinal|deb ?cred|d ?\/ ?c$)/);
    if (iV < 0) { iE = acha(/entrada|credito/); iS = acha(/saida|debito/); if (iE < 0 && iS < 0) return null; }
    const a = acha(/^(historico|lancamento|titulo|title|transaction type|movimentacao|operacao|tipo de transacao)/), b = H.findIndex((h, i) => i !== a && /^(descri|detalhe|memo|estabelecimento|favorecido|nome|complemento|razao)/.test(h));
    textos = [a, b].filter((i) => i >= 0);
    if (!textos.length) textos = H.map((h, i) => i).filter((i) => ![iD, iV, iE, iS, iT].includes(i) && !/saldo|docto|documento|identificador|numero|conta/.test(H[i])).slice(0, 2);
    cartao = H.includes('title') || /fatura|cartao|parcela/.test(H.join(' '));
    const T = H.join('|'), antes = norm(rows.slice(0, H0).map((r) => r.join(' ')).join(' '));
    banco = /identificador/.test(T) ? 'nubank' : /release date/.test(T) ? 'mercadopago' : /tipo lancamento/.test(T) && /detalhes/.test(T) ? 'bancodobrasil' : /entrada\(r\$\)/.test(T) ? 'c6bank' : /deb cred/.test(T) ? 'caixa' : /extrato conta corrente/.test(antes) ? 'inter' : bancoPeloNome(antes);
    corpo = rows.slice(H0 + 1);
  } else {
    // Sem cabeçalho: dia, texto, valor
    const ok = rows.filter((r) => r.length >= 3 && parseDateLoose(r[0]) && isFinite(valorDoBanco(r[r.length - 1]).v));
    if (ok.length < Math.max(1, rows.length * 0.7)) return null;
    iD = 0; iV = ok[0].length - 1; textos = [1]; corpo = rows;
  }
  const limpa = (s) => norm(s).replace(/[^a-z+-]/g, ''), dc = iT >= 0 && corpo.filter((r) => r[iT]).length > 0 && corpo.filter((r) => r[iT]).every((r) => RE_SAI.test(limpa(r[iT])) || RE_ENTRA.test(limpa(r[iT])));
  const itens = [];
  let semData = 0, certos = 0;
  corpo.forEach((r) => {
    const desc = textos.map((i) => str(r[i])).filter((x, i, l) => x && !l.some((y, j) => j < i && norm(y).includes(norm(x)))).join(' - ').replace(/\s+/g, ' ');
    if (/^(s ?a ?l ?d ?o|total)\b/.test(idNome(desc))) return;
    let v, certo = false;
    if (iV >= 0) ({ v, certo } = valorDoBanco(r[iV]));
    else { const e = valorDoBanco(r[iE]).v, s = valorDoBanco(r[iS]).v; v = (isFinite(e) ? Math.abs(e) : 0) - (isFinite(s) ? Math.abs(s) : 0); certo = true; }
    if (!isFinite(v) || !v) return;
    if (dc) { v = RE_SAI.test(limpa(r[iT])) ? -Math.abs(v) : Math.abs(v); certo = true; }
    const date = parseDateLoose(r[iD]);
    if (!isISO(date)) { semData++; return; }
    if (certo) certos++;
    itens.push({ v: round2(v), date, desc: desc.slice(0, 160) || 'Lançamento' });
  });
  return itens.length ? { itens, semData, banco, cartao, semSinal: !certos && itens.every((x) => x.v > 0) } : null;
}
function lerCSVBanco(text) {
  let m = null;
  [';', ',', '\t', '|'].forEach((d) => { if (!text.includes(d)) return; const r = lerLinhasBanco(parseCSVRows(text, d)); if (r && (!m || r.itens.length > m.itens.length)) m = r; });
  return m;
}
/** Um arquivo → o que saiu dele, ou null quando não é extrato de conta. */
async function lerArquivoBanco(f) {
  const text = await readFileText(f), nome = norm(f.name).replace(/[_-]+/g, ' '), peloNome = /^nu \d/.test(nome) ? 'nubank' : bancoPeloNome(nome);
  if (/<OFX>|<STMTTRN>|OFXHEADER/i.test(text)) {
    const itens = parseOFX(text).filter((x) => isISO(x.date)).map((x) => ({ v: x.kind === 'out' ? -x.val : x.val, date: x.date, desc: x.desc.slice(0, 160) })).filter((x) => !/^saldo\b/.test(idNome(x.desc)));
    return itens.length ? { itens, semData: 0, banco: bancoPeloNome((text.match(/<ORG>([^<\r\n]*)/i) || [])[1] || '') || peloNome, cartao: /<CCSTMTRS>/i.test(text), semSinal: false, qual: (text.match(/<ACCTID>([^<\r\n]*)/i) || [])[1] || '' } : null;
  }
  const r = lerCSVBanco(text);
  return r && { ...r, banco: r.banco || peloNome, qual: '' };
}
/** Lê os arquivos e monta a prévia. false = não é extrato de conta (fatura de cartão ou formato livre): segue o outro caminho. */
async function lerExtratos(files) {
  const l = await Promise.all(files.map(lerArquivoBanco));
  if (l.every((x) => !x || x.cartao)) return false;
  if (l.some((x) => !x || x.cartao)) throw new Error('Traga a fatura do cartão separada do extrato da conta.');
  if (new Set(l.map((x) => x.qual).filter(Boolean)).size > 1 || new Set(l.map((x) => x.banco).filter(Boolean)).size > 1) throw new Error('São extratos de contas diferentes. Traga um banco de cada vez.');
  const banco = (l.find((x) => x.banco) || {}).banco || '', cs = data.contas.filter((c) => c.tipo === 'conta'), dela = banco ? cs.filter((c) => bancoDe(c) === banco) : cs.length === 1 ? cs : [];
  imp.ex = { arquivos: l, banco, semData: sum(l, (x) => x.semData), semSinal: l.some((x) => x.semSinal), manter: true, lembrar: true, hist: null, ver: {}, saldoNovo: '',
    conta: dela.length === 1 ? dela[0].id : !dela.length && (banco || !cs.length) ? '__new' : '', nome: banco ? nomeDeConta(BANCOS[banco].nome) : '' };
  montarExtrato();
  return true;
}

/* ─── O que cada linha é ───────────────────────────────────────────── */
/** Gasto, entrada ou transferência, e em que categoria. Primeiro o que a pessoa já disse; palpite só para categoria que ela tem. */
function classificar(it) {
  const p = it.quem && pessoaById(it.quem), r = findRule(it.raw, it.kind) || findRule(it.nome, it.kind), sai = it.kind === 'out', por = soMudou(it.raw, sai);
  if (p && p.eu) return { como: 't' };
  if (p && p.cat && sai) return { como: 'g', cat: nomeAtual(p.cat) };
  if (r && r.ign) return { como: 'x' };
  if (r && r.cat) return { como: 'g', cat: sai ? nomeAtual(r.cat) : r.cat };
  if (por) return { como: 't' };
  const g = guessCategory(it.nome, it.kind);
  return { como: 'g', cat: g && (g.source !== 'rule' || !sai || existeCat(g.cat)) ? g.cat : '', dica: g ? g.cat : '' };
}
/** Todos os nomes pelos quais um lançamento pode ser reconhecido. */
const nomesDe = (t) => [t.desc, nomeCurto(t.desc), nomeQuem(t)].map(idNome).filter(Boolean);
/** Monta as linhas a partir dos arquivos, com a impressão digital de cada uma. */
function montarExtrato() {
  const ex = imp.ex, vistos = new Set(), antes = new Map((ex.itens || []).map((i) => [i.id, i]));
  ex.itens = [];
  ex.arquivos.forEach((a) => {
    const vez = new Map();
    a.itens.forEach((x) => {
      const v = ex.inverter ? -x.v : x.v, b = `${x.date}|${Math.round(v * 100)}|${norm(x.desc)}`, n = (vez.get(b) || 0) + 1;
      vez.set(b, n);
      const id = `${b}|${n}`;
      if (vistos.has(id)) return;                              // o mesmo movimento em dois arquivos escolhidos juntos
      vistos.add(id);
      const it = { id, v, val: Math.abs(v), kind: v < 0 ? 'out' : 'in', date: x.date, k: x.date.slice(0, 7), raw: x.desc, nome: semGrito(nomeCurto(x.desc)), pix: quemDoPix(x.desc) }, velho = antes.get(id);
      const p = pessoaPeloNome(it.pix || it.nome);
      it.quem = p ? p.id : '';
      Object.assign(it, { cat: '', dica: '' }, velho && velho.mao ? { como: velho.como, cat: velho.cat, mao: true } : classificar(it));
      it.sec = velho ? velho.sec : it.como === 't' ? 'transf' : it.kind === 'in' ? 'entradas' : it.como === 'g' && !it.cat ? 'sem' : 'gastos';
      it.g = velho ? velho.g : `${it.sec}|${it.kind}|${it.quem || idNome(it.nome)}|${it.como}|${norm(it.cat)}`;
      it.on = velho && velho.onMao ? velho.on : null; it.onMao = !!(velho && velho.onMao);
      ex.itens.push(it);
    });
  });
  ex.itens.sort((a, b) => b.date.localeCompare(a.date));
  marcarRepetidos();
}
const extDe = (conta, it) => 'csv:' + digital(`${conta}|${it.id}`);
/**
 * dup: 'ext' (já veio deste extrato) | 'igual' (mesma data, valor e nome) | 'par' (mesma data e valor, outro nome). Cada lançamento do app vale por um só do extrato.
 * Transferência já anotada casa pelo valor e pelo dia, mas só com o que também é transferência: um Pix de outra pessoa no mesmo dia é outro dinheiro. O que o app marcou sozinho (conta de todo mês) casa em até 7 dias.
 */
function marcarRepetidos() {
  const ex = imp.ex, conta = ex.conta, usados = new Set(), porExt = new Map(), porDia = new Map(), porMes = new Map();
  const poe = (m, k, x) => { if (!m.has(k)) m.set(k, []); m.get(k).push(x); }, cent = (v) => Math.round(v * 100);
  const guarda = (x) => { [].concat(x.t.ext || []).forEach((e) => porExt.set(e, x)); if (x.date) poe(porDia, `${x.kind}|${cent(x.t.val)}|${x.date}`, x); poe(porMes, `${x.kind}|${cent(x.t.val)}`, x); };
  Object.keys(data.db).forEach((k) => cats(k).forEach((c) => c.transactions.forEach((t) => { if (!t.compra) guarda({ t, k, kind: 'out', date: t.date, cat: c.cat }); })));
  Object.keys(data.rendas).forEach((k) => incomes(k).forEach((t) => guarda({ t, k, kind: 'in', date: t.date || '', cat: t.cat || 'Entrada' })));
  data.transf.forEach((t) => { if (!t.aj && conta && (t.de === conta || t.para === conta)) guarda({ t, k: t.date.slice(0, 7), kind: t.de === conta ? 'out' : 'in', date: t.date, tf: true, cat: 'Transferência' }); });
  const livre = (x) => !usados.has(x.t), marca = (it, x, dup) => { usados.add(x.t); it.dup = dup; it.par = x; };
  ex.itens.forEach((it) => { it.dup = ''; it.par = null; const x = porExt.get(extDe(conta, it)); if (x) marca(it, x, 'ext'); else if (data.ignorados.includes(extDe(conta, it))) it.dup = 'ext'; });
  const soltos = () => ex.itens.filter((it) => !it.dup);
  soltos().forEach((it) => {
    const meus = [it.raw, it.nome, nomeQuem(it), (findRule(it.raw, it.kind) || {}).nome].map(idNome).filter(Boolean);
    const x = (porDia.get(`${it.kind}|${cent(it.val)}|${it.date}`) || []).find((y) => livre(y) && !y.tf && nomesDe(y.t).some((n) => meus.includes(n)));
    if (x) marca(it, x, 'igual');
  });
  soltos().forEach((it) => {
    const x = (porMes.get(`${it.kind}|${cent(it.val)}`) || []).find((y) => y.tf && livre(y) && daysApart(y.date, it.date) <= (y.t.fat ? 3 : 1));
    if (!x) return;
    if (it.como === 't') { marca(it, x, 'igual'); return; }
    marca(it, x, 'par'); it.quase = !it.pix;                    // sem nome de ninguém, é mais fácil ser a mesma
  });
  soltos().forEach((it) => {
    it.quase = false;
    const l = (porMes.get(`${it.kind}|${cent(it.val)}`) || []).filter((y) => livre(y) && !y.tf);
    const x = l.find((y) => y.date === it.date) || l.find((y) => y.t.rec && daysApart(y.date, it.date) <= 7) || l.find((y) => !y.date && y.k === it.k && nomesDe(y.t).some((n) => n === idNome(it.nome)));
    if (!x) return;
    marca(it, x, 'par');
    // Veio do mesmo banco pela conexão, foi o app que marcou, ou não tem nome ou dia: quase certo que é o mesmo
    it.quase = !!(x.t.rec || !x.date || !x.t.desc || (x.t.ext && !/^csv:/.test(x.t.ext) && x.t.conta === conta));
  });
  ex.itens.forEach((it) => { if (!it.onMao) it.on = !it.dup || (it.dup === 'par' && !it.quase); });
}
const entraEx = (it) => it.on && it.como !== 'x';
function resumoExtrato() {
  const ex = imp.ex, l = ex.itens.filter(entraEx), c = contaById(ex.conta), hoje = todayISO(), ds = ex.itens.map((i) => i.date).sort();
  const muda = round2(sum(l.filter((i) => i.date <= hoje), (i) => i.v)), antes = c ? contaSaldo(c).val : 0, fixo = !!c && (c.saldoBanco != null || ex.manter), dito = !c && str(ex.saldoNovo) ? parseMoney(ex.saldoNovo) : NaN;
  return { l, n: l.length, ja: ex.itens.filter((i) => i.dup && !i.on).length, de: ds[0], ate: ds[ds.length - 1], ks: [...new Set(ex.itens.map((i) => i.k))].sort(), antes, depois: fixo ? antes : isNaN(dito) ? round2(antes + muda) : dito, sem: l.filter((i) => i.como === 'g' && i.kind === 'out' && !i.cat).length };
}
/** Os meses do extrato, em palavras: "março", "janeiro a março". */
const mesesFalados = (ks) => (ks.length < 2 ? mesFalado(ks[0]) : `${mesMin(ks[0])} a ${mesFalado(ks[ks.length - 1])}`);

/* ─── Que histórico este extrato substitui ─────────────────────────── */
const bancoHistDe = (c) => idHist({ banco: bancoDe(c), nome: c.nome, k: '' });
/** Bancos com histórico anotado nos meses do extrato. */
const histNoPeriodo = (ks) => [...new Map(data.historico.filter((h) => !h.cartao && (ks.includes(h.k) || ks.some((k) => k.slice(0, 4) === h.k))).map((h) => [idHist({ ...h, k: '' }), h])).entries()];
function histDoExtrato(ks) {
  const ex = imp.ex, c = contaById(ex.conta) || { nome: ex.nome || '' }, id = bancoHistDe(c), l = histNoPeriodo(ks);
  return { l, id: ex.hist != null ? ex.hist : l.some(([x]) => x === id) || !l.length ? id : '', certo: l.some(([x]) => x === id) || !l.length };
}
/** Extratos que cobrem o mês. */
const extratosDo = (k) => data.extratos.filter((x) => x.de.slice(0, 7) <= k && x.ate.slice(0, 7) >= k);

/* ─── A prévia ─────────────────────────────────────────────────────── */
function extratoHTML() {
  if (imp.step === 4) return extratoFeitoHTML();
  const ex = imp.ex, R = resumoExtrato(), c = contaById(ex.conta), cs = data.contas.filter((x) => x.tipo === 'conta');
  const H = histDoExtrato(R.ks), sec = (id) => ex.itens.filter((i) => i.sec === id && (!i.dup || (i.dup === 'par' && i.on))), pares = ex.itens.filter((i) => i.dup === 'par'), jas = ex.itens.filter((i) => i.dup && i.dup !== 'par');
  const dobra = (id, titulo, l, corpo) => (l.length ? `<details class="mais ex-sec" data-ex-sec="${id}" ${ex.ver[id] ? 'open' : ''}><summary><span>${titulo}</span><span class="lado">${l.length}</span>${icon('chev-d')}</summary>${corpo(l)}</details>` : '');
  const sem = sec('sem');
  return `<div class="field"><label for="exConta">De que conta é este extrato</label><select class="input" id="exConta" data-change="ex-conta"><option value="">Escolha</option>${cs.map((x) => `<option value="${esc(x.id)}" ${x.id === ex.conta ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}<option value="__new" ${ex.conta === '__new' ? 'selected' : ''}>+ Nova conta</option></select></div>
    ${ex.conta === '__new' ? `<div class="row-2 keep"><div class="field"><label for="exNome">Nome da conta</label><input class="input" id="exNome" maxlength="40" value="${esc(ex.nome)}" placeholder="Ex.: Nubank" data-input="ex-nome"></div><div class="field"><label for="exSaldo">Saldo hoje <span class="opt">(opcional)</span></label><input class="input" id="exSaldo" inputmode="decimal" placeholder="R$ 0,00" value="${esc(ex.saldoNovo)}" data-input="ex-saldo"></div></div>` : ''}
    <div data-ex-topo>${extratoTopoHTML(R)}</div>
    ${c && c.saldoBanco == null ? chaveHTML('Manter o saldo de hoje', '', `data-change="ex-manter" ${ex.manter ? 'checked' : ''}`) : ''}
    ${H.certo ? '' : `<div class="field"><label for="exHist">Qual destes históricos é deste banco?</label><select class="input" id="exHist" data-change="ex-hist"><option value="">Escolha</option>${H.l.map(([id, h]) => `<option value="${esc(id)}" ${ex.hist === id ? 'selected' : ''}>${esc(h.nome)}</option>`).join('')}<option value="-" ${ex.hist === '-' ? 'selected' : ''}>Nenhum deles</option></select></div>`}
    ${ex.semSinal ? `<div class="notice warn">${icon('alert', 'i-sm')}<div>O arquivo não diz o que entrou e o que saiu. Está tudo como ${ex.inverter ? 'saída' : 'entrada'}.<br><button type="button" class="link-btn" data-act="ex-inverter">Trocar para ${ex.inverter ? 'entrada' : 'saída'}</button></div></div>` : ''}
    ${ex.semData ? `<p class="hint">${ex.semData === 1 ? 'Uma linha sem data ficou de fora.' : `${ex.semData} linhas sem data ficaram de fora.`}</p>` : ''}
    ${pares.length ? `<div class="section-head"><h3 class="section-title">Parecem repetidos</h3></div><p class="hint">Mesmo dia e valor, com outro nome. Marque só o que ainda não está no app.</p>${pares.map((i) => linhaExHTML(i, true)).join('')}` : ''}
    ${sem.length ? `<div class="section-head"><h3 class="section-title">Sem categoria</h3><span class="lado" data-ex-sem>${R.sem || 'tudo resolvido'}</span></div>${gruposExHTML(sem, 'sem')}` : ''}
    ${dobra('gastos', 'Gastos', sec('gastos'), (l) => gruposExHTML(l, 'gastos'))}
    ${dobra('entradas', 'Entradas', sec('entradas'), (l) => gruposExHTML(l, 'entradas'))}
    ${dobra('transf', 'Fora da soma', sec('transf'), (l) => gruposExHTML(l, 'transf'))}
    ${dobra('ja', 'Já existem', jas, (l) => l.map((i) => linhaExHTML(i, i.dup === 'igual')).join(''))}
    ${chaveHTML('Lembrar o que eu escolher para os próximos', '', `data-change="ex-lembrar" ${ex.lembrar ? 'checked' : ''}`)}`;
}
function extratoTopoHTML(R) {
  const ex = imp.ex, igual = R.depois === R.antes && contaById(ex.conta);
  return `<p class="ex-quando">${fmtDiaAno(R.de)}${R.ate !== R.de ? ` a ${fmtDiaAno(R.ate)}` : ''}</p>
    <div class="duo tres"><div><span>Entram</span><b>${R.n}</b></div><div><span>Já existem</span><b>${R.ja}</b></div><div><span>Saldo hoje${!contaById(ex.conta) ? '' : igual ? ', não muda' : `, era ${fmt(R.antes)}`}</span><b class="${R.depois < 0 ? 'neg' : ''}">${ex.conta ? money(R.depois) : '<span class="muted">escolha a conta</span>'}</b></div></div>`;
}
/** Uma linha do extrato que já existe ou parece existir. Marcada, ela entra. */
function linhaExHTML(i, escolhe) {
  const x = i.par, tem = x && i.dup !== 'ext' ? `${i.dup === 'par' ? `no app: ${x.t.desc ? nomeTx({ ...x.t, cat: x.cat }) : x.cat}${x.date && x.date !== i.date ? `, ${fmtDay(x.date).toLowerCase()}` : ''}` : 'já anotado'}` : 'já veio deste extrato', corpo = `<span class="nome">${esc(nomeEx(i))}<small>${esc(`${fmtDateShort(i.date)}, ${tem}`)}</small></span><span class="val ${i.kind === 'in' ? 'pos' : ''}">${i.kind === 'in' ? '+' : ''}${money(i.val)}</span>`;
  return escolhe ? `<label class="linha ex-op"><input type="checkbox" data-change="ex-on" data-id="${esc(i.id)}" ${i.on ? 'checked' : ''} aria-label="Trazer ${esc(nomeEx(i))}">${corpo}</label>` : `<div class="linha apagada">${corpo}</div>`;
}
const nomeEx = (i) => nomeQuem(i) || i.nome;
/** Linhas do mesmo lugar juntas, cada uma com a sua escolha. */
function gruposExHTML(l, id) {
  const m = new Map(), N = 15;
  l.forEach((i) => { if (!m.has(i.g)) m.set(i.g, []); m.get(i.g).push(i); });
  const gs = [...m.values()].map((x) => ({ x, val: round2(sum(x, (i) => i.val)) })).sort((a, b) => b.val - a.val), tudo = imp.ex.ver[`+${id}`];
  return gs.slice(0, tudo ? gs.length : N).map(({ x, val }) => { const i = x[0], dica = i.kind === 'out' && !i.cat && i.como === 'g' && i.dica;
    return `<div class="reclas"><span class="nome">${esc(nomeEx(i))}<small>${x.length === 1 ? fmtDateShort(i.date) : `${x.length} vezes`}, ${i.kind === 'in' ? '+' : ''}${money(val)}</small></span><span class="ex-para"><select class="input" data-change="ex-para" data-g="${esc(i.g)}" aria-label="O que é ${esc(nomeEx(i))}">${opcoesEx(i)}</select>${dica ? `<button type="button" class="chip" data-act="ex-dica" data-g="${esc(i.g)}">${esc(dica)}</button>` : ''}</span></div>`; }).join('')
    + (gs.length > N && !tudo ? `<button type="button" class="link-btn" data-act="ex-mais" data-id="${id}">Ver mais ${gs.length - N}</button>` : '');
}
/** Por que a linha fica fora. O que não tem motivo próprio só fica fora se for dinheiro da pessoa. */
const porQueEx = (i) => soMudou(i.raw, i.kind === 'out') || 'minha';
function opcoesEx(i) {
  const fixas = `<option value="__t" ${i.como === 't' ? 'selected' : ''}>${ROTULO_FORA[porQueEx(i)]}</option><option value="__x" ${i.como === 'x' ? 'selected' : ''}>Não trazer</option>`, sel = i.como === 'g' ? i.cat : '';
  if (i.kind === 'out') return `${destinosHTML([], sel, 'Sem categoria', true)}${fixas}`;
  const l = [...new Set(knownIncomeCats().concat(sel || []))];
  return `<option value="">Entrada</option>${l.map((n) => `<option value="${esc(n)}" ${norm(n) === norm(sel) && i.como === 'g' ? 'selected' : ''}>${esc(n)}</option>`).join('')}${fixas}`;
}
function extratoPeHTML() {
  if (imp.step === 4) return '<button type="button" class="btn btn-primary" data-close>Pronto</button>';
  const R = resumoExtrato(), ex = imp.ex;
  return `<button type="button" class="btn btn-ghost shrink" data-act="imp-back" ${ex.ocupado ? 'disabled' : ''}>Voltar</button><button type="button" class="btn btn-primary" data-act="ex-trazer" ${R.n && !ex.ocupado ? '' : 'disabled'}>${ex.ocupado ? 'Trazendo…' : R.n ? `Trazer ${plural(R.n, 'lançamento', 'lançamentos')}` : 'Nada para trazer'}</button>`;
}
/** Mudou uma escolha: refaz só os números, sem mexer na lista que a pessoa está olhando. */
function pintarNumerosEx() {
  const R = resumoExtrato(), t = $('[data-ex-topo]'), s = $('[data-ex-sem]');
  if (t) t.innerHTML = extratoTopoHTML(R);
  if (s) s.textContent = R.sem || 'tudo resolvido';
  pintarPeImport();
}
function escolherEx(g, v) {
  imp.ex.itens.forEach((i) => { if (i.g !== g) return; i.mao = true; i.como = v === '__t' ? 't' : v === '__x' ? 'x' : 'g'; i.cat = i.como === 'g' ? v : ''; });
  pintarNumerosEx();
}

/* ─── Trazer ───────────────────────────────────────────────────────── */
/** Mantém o saldo de hoje: o que o extrato mexeu sai do saldo que a conta tinha antes dele. */
function segurarSaldo(c, antes) { if (!c || c.saldoBanco != null || c.inv) return; const d = round2(antes - contaSaldo(c).val); if (d) c.saldoIni = round2((c.saldoIni || 0) + d); }
const contaComNome = (n) => data.contas.find((x) => norm(x.nome) === norm(n));
/** Cartão ou cofrinho com o nome do banco não é a conta dele: ela ganha um nome próprio, e nada do extrato cai no cartão. */
function nomeDeConta(n) { let x = str(n); while (contaComNome(x) && contaComNome(x).tipo !== 'conta') x = `Conta ${x}`; return x; }
function gravarExtrato() {
  const ex = imp.ex, nova = ex.conta === '__new';
  let c = contaById(ex.conta), criou = false;
  if (nova) { const nome = nomeDeConta(ex.nome); criou = !contaComNome(nome); c = createConta(nome, 'conta'); ex.conta = c.id; }
  montarExtrato();                                            // refeito com a conta certa e com o que houver de novo no app
  const R = resumoExtrato(), lote = novoId('').slice(-6), antes = contaSaldo(c).val, feitos = new Set(), T = { g: 0, e: 0, t: 0, sem: 0 };
  R.l.forEach((i) => {
    if (i.pix && !i.quem) { const p = pessoaPeloNome(i.pix) || (ehEu(i.pix) ? null : criarPessoa(semGrito(i.pix), i.pix, { lote })); if (p) i.quem = p.id; }
    // O que a pessoa escolheu na tela vale para os próximos: no destinatário, ou na regra do lugar
    if (i.mao && ex.lembrar && !feitos.has(i.g)) {
      const p = pessoaById(i.quem);
      feitos.add(i.g);
      if (p && i.como === 't') { p.eu = true; p.certo = true; p.cat = ''; } else if (p && i.kind === 'out') { delete p.eu; delete p.certo; p.cat = i.cat; } else {
        if (p) { delete p.eu; delete p.certo; }
        if (i.cat) rememberRule(i.nome, i.kind, i.cat);
      }
    }
    const base = { id: newId(), desc: i.nome, val: i.val, date: i.date, lote, ...(i.quem ? { quem: i.quem } : {}) }, ext = extDe(c.id, i);
    if (i.como === 't') { data.transf.push({ ...base, de: i.kind === 'out' ? c.id : '', para: i.kind === 'in' ? c.id : '', ext: [ext], ...(porQueEx(i) === 'minha' ? { seu: true } : {}) }); T.t++; }
    else if (i.kind === 'in') { (data.rendas[i.k] || (data.rendas[i.k] = [])).push({ ...base, conta: c.id, ext, ...(i.cat ? { cat: i.cat } : {}) }); T.e++; }
    else { linhaNoMes(i.k, i.cat || 'Sem categoria').transactions.push({ ...base, conta: c.id, ext }); T.g++; if (!i.cat) T.sem++; }
  });
  if (ex.lembrar) ex.itens.filter((i) => i.mao && i.como === 'x' && !feitos.has(i.g)).forEach((i) => { feitos.add(i.g); rememberRule(i.nome, i.kind, '', { ign: true }); });
  _extIndex = null;
  const dito = criou && str(ex.saldoNovo) ? parseMoney(ex.saldoNovo) : NaN;
  if (!isNaN(dito)) segurarSaldo(c, dito); else if (!criou && ex.manter) segurarSaldo(c, antes);
  data.extratos.push({ id: lote, em: new Date().toISOString(), conta: c.id, nome: c.nome, banco: histDoExtrato(R.ks).id, de: R.de, ate: R.ate, n: R.n, manter: !criou && !!ex.manter, ...(criou ? { nova: true } : {}), tot: totaisDoArquivo() });
  return { ...T, n: R.n, ja: R.ja, ks: R.ks, lote, nome: c.nome };
}
/** Quanto entrou e saiu em cada mês, como está no arquivo. É com isto que "De onde vem" confere a soma. */
function totaisDoArquivo() {
  const m = {};
  imp.ex.itens.forEach((i) => { const x = m[i.k] || (m[i.k] = [0, 0]), l = i.kind === 'in' ? 0 : 1; x[l] = round2(x[l] + i.val); });
  return m;
}
async function trazerExtrato() {
  const ex = imp.ex;
  if (ex.ocupado) return;
  if (!ex.conta) { $('#exConta').scrollIntoView({ block: 'center' }); markInvalid($('#exConta'), 'Escolha de que conta é o extrato'); return; }
  if (ex.conta === '__new' && !str(ex.nome)) return void markInvalid($('#exNome'), 'Dê um nome à conta');
  if (ex.conta === '__new' && contaComNome(ex.nome)) return void markInvalid($('#exNome'), contaComNome(ex.nome).tipo === 'conta' ? 'Essa conta já existe. Escolha ela na lista' : `Já existe ${contaComNome(ex.nome).tipo === 'cartao' ? 'um cartão' : 'algo guardado'} com esse nome. Use outro, como ${nomeDeConta(ex.nome)}`);
  if (ex.conta === '__new' && str(ex.saldoNovo) && isNaN(parseMoney(ex.saldoNovo))) return void markInvalid($('#exSaldo'), 'Valor inválido');
  if (new Blob([snapshot()]).size + resumoExtrato().n * 220 > EXTRATO_MAX) return void toast('Sua conta está perto do limite de espaço. Traga menos meses de cada vez.', 'error');
  ex.ocupado = true; pintarPeImport();
  const ok = await fazerCopia(`Antes do extrato de ${mesesFalados(resumoExtrato().ks)}`);
  ex.ocupado = false;
  if (!isOpen('import')) return;
  if (!ok) { pintarPeImport(); toast('Não deu para fazer a cópia de segurança, então nada entrou. Tente de novo.', 'error'); return; }
  const snap = snapshot();
  imp.feito = { ...gravarExtrato(), snap };
  imp.step = 4;
  save({ immediate: true }); renderAll(); refreshImport();
  $('#m-import .modal-body').scrollTop = 0;
}
function extratoFeitoHTML() {
  const f = imp.feito, l = (n, t) => (n ? `<div class="linha"><span class="nome">${t}</span><span class="val">${n}</span></div>` : '');
  return `<div class="abre"><div class="lbl">${esc(f.nome)}, ${mesesFalados(f.ks)}</div><div class="num">${plural(f.n, 'lançamento entrou', 'lançamentos entraram')}</div></div>
    ${f.sem ? `<button type="button" class="linha prox arrumar" data-act="ex-resolver"><span class="nome">${plural(f.sem, 'gasto sem categoria', 'gastos sem categoria')}<small>Toque para resolver</small></span>${icon('chev-r', 'i-sm')}</button>` : ''}
    ${l(f.g, 'Gastos')}${l(f.e, 'Entradas')}${l(f.t, 'Fora da soma: suas contas, RDB e fatura')}${l(f.ja, 'Já existiam, pulados')}
    <div class="hist-pe"><button type="button" class="link-btn" data-act="ir-graficos">Ver em Gráficos</button><button type="button" class="link-btn" data-act="ex-outro">Trazer outro mês</button><button type="button" class="link-btn" data-act="ex-desfazer" data-id="${esc(f.lote)}">Desfazer</button></div>`;
}

/* ─── Desfazer a importação inteira ────────────────────────────────── */
/** Tira só o que veio neste extrato. O saldo de hoje fica como estava quando ela pediu para manter. */
function desfazerExtrato(id) {
  const x = data.extratos.find((y) => y.id === id), c = x && contaById(x.conta), antes = c ? contaSaldo(c).val : 0;
  if (!x) return 0;
  let n = 0;
  const fica = (t) => (t.lote === id ? (n++, false) : true);
  Object.keys(data.db).forEach((k) => cats(k).slice().forEach((l) => { const q = l.transactions.length; l.transactions = l.transactions.filter(fica); if (l.transactions.length < q) limparCatVazia(k, l); }));
  Object.keys(data.rendas).forEach((k) => { data.rendas[k] = incomes(k).filter(fica); if (!data.rendas[k].length) delete data.rendas[k]; });
  data.transf = data.transf.filter(fica);
  data.extratos = data.extratos.filter((y) => y !== x);
  if (x.manter) segurarSaldo(c, antes);
  // O que nasceu com ele e ninguém mais usa vai junto
  const usados = new Set(comQuem().map((y) => y.t.quem));
  data.pessoas = data.pessoas.filter((p) => !p.lote || data.extratos.some((y) => y.id === p.lote) || usados.has(p.id) || p.cat || p.eu || p.nomes.length > 1 || idNome(p.nome) !== (p.nomes[0] || {}).id);
  if (x.nova && c && !contaEmUso(c.id)) data.contas = data.contas.filter((y) => y !== c);
  _extIndex = null;
  return n;
}
const contaEmUso = (id) => data.extratos.some((x) => x.conta === id) || data.transf.some((t) => t.de === id || t.para === id) || data.compras.concat(data.recorrentes).some((r) => r.conta === id) || data.contas.some((c) => c.debita === id)
  || Object.values(data.db).some((l) => l.some((c) => c.transactions.some((t) => t.conta === id))) || Object.values(data.rendas).some((l) => l.some((e) => e.conta === id));
/** Na tela de escolher o arquivo: o que já veio, com o caminho de volta. */
function extratosTrazidosHTML() {
  const l = data.extratos.slice().sort((a, b) => b.de.localeCompare(a.de) || b.em.localeCompare(a.em)), linha = (x) => `<div class="linha"><span class="nome">${esc(mesesFalados([...new Set([x.de.slice(0, 7), x.ate.slice(0, 7)])]).replace(/^./, (a) => a.toUpperCase()))}<small>${esc((contaById(x.conta) || x).nome)}, ${plural(x.n, 'lançamento', 'lançamentos')}</small></span><button type="button" class="btn btn-secondary btn-sm" data-act="ex-desfazer" data-id="${esc(x.id)}">Desfazer</button></div>`;
  return l.length ? `<div class="section-head"><h3 class="section-title">Extratos trazidos</h3></div>${l.slice(0, 4).map(linha).join('')}${l.length > 4 ? `<details class="mais"><summary>Ver mais ${l.length - 4}${icon('chev-d')}</summary>${l.slice(4).map(linha).join('')}</details>` : ''}` : '';
}

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  'ex-inverter': () => { imp.ex.inverter = !imp.ex.inverter; imp.ex.itens = []; montarExtrato(); refreshImport(); },
  'ex-dica': (el) => { const g = el.dataset.g, i = imp.ex.itens.find((x) => x.g === g), d = i.dica; if (!existeCat(d)) { const r = AUTO_RULES.find((x) => x.cat === d); criarCat(d, (r && r.tipo) || inferTipo(d)); save(); } escolherEx(g, d); refreshImport(); },
  'ex-mais': (el) => { imp.ex.ver[`+${el.dataset.id}`] = true; refreshImport(); },
  'ex-trazer': () => trazerExtrato(),
  'ex-outro': () => openImport('file'),
  'ex-resolver': () => { closeModal('import'); openReclas(semCategoria().map((e) => e.nome), 'Sem categoria'); },
  'ex-desfazer': async (el) => {
    const x = data.extratos.find((y) => y.id === el.dataset.id);
    if (!x || !await confirmDialog({ title: 'Desfazer este extrato?', text: `Saem os lançamentos que vieram nele, ${(contaById(x.conta) || x).nome}, ${mesesFalados([...new Set([x.de.slice(0, 7), x.ate.slice(0, 7)])])}. O que você anotou à mão fica.`, confirm: 'Desfazer', danger: true })) return;
    const snap = snapshot(), n = desfazerExtrato(x.id);
    save({ immediate: true }); renderAll(); refreshOpenModals();
    if (isOpen('import')) { if (imp.step === 4) openImport('file'); else refreshImport(); }
    undoToast(n === 1 ? '1 lançamento saiu' : `${n} lançamentos saíram`, snap);
  }
});
Object.assign(INPUTS, {
  'ex-nome': (el) => { imp.ex.nome = el.value; },
  'ex-saldo': (el) => { imp.ex.saldoNovo = el.value; pintarNumerosEx(); }
});
Object.assign(CHANGES, {
  'ex-conta': (el) => { imp.ex.conta = el.value; imp.ex.hist = null; montarExtrato(); refreshImport(); },
  'ex-manter': (el) => { imp.ex.manter = el.checked; pintarNumerosEx(); },
  'ex-lembrar': (el) => { imp.ex.lembrar = el.checked; },
  'ex-hist': (el) => { imp.ex.hist = el.value || null; },
  'ex-on': (el) => { const i = imp.ex.itens.find((x) => x.id === el.dataset.id); i.on = el.checked; i.onMao = true; refreshImport(); },
  'ex-para': (el) => {
    const g = el.dataset.g;
    if (el.value !== '__nova') { escolherEx(g, el.value); return; }
    refreshImport();
    openCatEdit('', (nome) => { escolherEx(g, nome); refreshImport(); });
  }
});
/* Guarda quais partes da prévia estão abertas, para a lista não fechar quando ela é refeita */
document.addEventListener('toggle', (e) => { const d = e.target; if (d.dataset && d.dataset.exSec && imp && imp.ex) imp.ex.ver[d.dataset.exSec] = d.open; }, true);
