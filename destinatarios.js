/* =====================================================================
   DESTINATÁRIOS — para quem foi e de quem veio cada Pix.

   data.pessoas: { id, nome: apelido, nomes: como o banco escreve [{ id, nome }], cat: categoria padrão, eu: é a própria pessoa, certo: ela confirmou isso }
   O lançamento, a entrada ou a transferência guarda quem (o id). O nome do extrato continua no lançamento.
   Ao trazer um extrato, o nome do Pix vira destinatário sozinho (extrato.js). Juntar, separar e a categoria padrão são escolhas da pessoa.
   Nada daqui apaga lançamento: apagar um destinatário só tira o vínculo.
   ===================================================================== */
'use strict';

/* ─── O nome que vem no Pix ────────────────────────────────────────── */
/** Impressão digital curta de um texto. */
function digital(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const RE_OPERACAO = /^(?:transf\w*|pix|ted|doc|tev|compra|pagamento|pagto|pgto|pag|debito|credito|deposito|recebimento|boleto|qr|code|codigo|qrcode|envio|enviad[oa]s?|recebid[oa]s?|efetuad[oa]|realizad[oa]|agendad[oa]|nupay|reembolso|devolucao|pelo|pela|por|via|de|do|da|com|no|na|em|para|o|a|interna|des|rem)$/;
const RE_SOBRA = /•|\*{2,}|x{3,}|agencia|\bconta\b|\(\d{3,4}\)|^[\d./-]{6,}$|^(?:nu pagamentos|bco|banco|caixa economica)\b|^(?:coop\w*|ccpi|sicredi|sicoob)\b.*\b(?:cred\w*|poup\w*)|^(?:ip|sa|s\.a\.?)$/;
const RE_PREFIXO = /^(?:transf\w*\.? pix(?: (?:des|rem)\w*)?|transfer[eê]ncia (?:pix )?(?:enviada|recebida|realizada)(?: (?:pelo|por|via) pix| pix)?|pagamento com (?:c[oó]digo )?qr(?: code)?(?: pix)?|pagamento (?:de|com|via) (?:boleto|pix)(?: efetuado)?|pix (?:enviado|recebido|transf\w*|qr ?code?)|compra (?:no|com|de) (?:cart[aã]o )?(?:de )?(?:d[eé]bito|cr[eé]dito)(?: via nupay)?|pix|ted|doc)(?:\s+(?:para|pra|pro|de|p\/))?\s+(?=\S)/i;
/** O pedaço só diz que tipo de movimento é, sem nome nenhum. */
const soOperacao = (x) => { const w = idNome(x).split(' '); return w.some((y) => RE_OPERACAO.test(y)) && w.every((y) => RE_OPERACAO.test(y) || !/[a-z]{2}/.test(y)); };
/** O extrato em pedaços, e onde acaba o que interessa: depois do nome vêm o documento, o banco e a conta da outra pessoa. */
function pedacos(desc) {
  const s = str(desc).replace(/["“”]/g, '').replace(/\s+/g, ' ').trim(), l = s.split(/\s+[-–—|]\s+|:\s+/).map((x) => x.trim()).filter(Boolean);
  let i = 0;
  while (i < l.length - 1 && soOperacao(l[i])) i++;
  const fim = l.findIndex((x, j) => j > i && (RE_SOBRA.test(norm(x)) || soOperacao(x)));
  return { s, l, i, fim: fim < 0 ? l.length : fim };
}
/** O texto sem os dados do banco da outra pessoa: "Cooperativa de poupança" no fim da linha não faz de um Pix uma aplicação. */
const semOBanco = (desc) => { const p = pedacos(desc); return p.l.length > 1 && (p.i || RE_PREFIXO.test(p.l[0])) ? p.l.slice(0, p.fim).join(' - ') : p.s; };
/**
 * "Transferência enviada pelo Pix - FULANO DE TAL - •••.123.456-•• - BANCO (0001) Agência: 1 Conta: 2" vira "FULANO DE TAL".
 * O que não tem nome nenhum ("Pagamento de fatura") volta inteiro.
 */
function nomeCurto(desc) {
  const { s, l, i, fim } = pedacos(desc);
  let n = s;
  if (l.length > 1 && (i || RE_PREFIXO.test(l[0]))) n = l.slice(i, fim).join(' - ');
  n = n.replace(/^cp ?:?\s*\d+\s*-\s*/i, '').replace(/^\d{2}\/\d{2}(?:\/\d{2,4})?(?:\s+\d{2}:\d{2}(?::\d{2})?)?\s+/, '').replace(RE_PREFIXO, '')
    .replace(/\s*\d{2}\/\d{2}$/, '').replace(/\s*(?:•{2,}|\*{3,}).*$/, '').replace(/^[\d./-]{6,}\s+(?=\S)/, '').replace(/^\d{4}\s+[\d.-]{4,}\s+(?=\p{L})/u, '').trim();
  return (n.match(/\p{L}/gu) || []).length >= 2 && !soOperacao(n) ? n.slice(0, 80) : s.slice(0, 80);
}
/** De quem é este Pix (ou TED), como o banco escreveu. Vazio quando não é um, ou quando não diz o nome. */
function quemDoPix(desc) {
  const n = norm(semOBanco(desc));
  if (!/\bpix\b|\btransf\w*\.? (?:enviada|recebida|realizada)|\bted\b|\btransfe\b/.test(n) || RE_APLICA.test(n) || RE_TESOURO.test(n)) return '';
  const nome = nomeCurto(desc), i = idNome(nome);
  return i.length > 1 && i !== idNome(desc) ? nome : '';
}
/** GRITO vira Nome. */
const semGrito = (d) => (d === d.toUpperCase() && /[A-ZÀ-Ú]{3}/.test(d) ? d.toLowerCase().replace(/(^|[\s.-])\p{L}/gu, (x) => x.toUpperCase()).replace(/ (D[aeo]s?|E) /g, (x) => x.toLowerCase()).replace(/ (Sa|Me|Mei)$/, (x) => x.toUpperCase()) : d);

/* ─── Ler e achar ──────────────────────────────────────────────────── */
const idNome = (n) => norm(n).replace(/[^a-z0-9]+/g, ' ').trim();
const pessoaById = (id) => (id ? data.pessoas.find((p) => p.id === id) : null) || null;
const pessoaPeloNome = (nome) => { const n = idNome(nome); return (n && data.pessoas.find((p) => p.nomes.some((x) => x.id === n))) || null; };
/** O apelido de quem recebeu ou mandou. Vazio se não há vínculo. */
const nomeQuem = (t) => { const p = t && t.quem ? pessoaById(t.quem) : null; return p ? p.nome : ''; };
/** Um nome do banco leva a uma pessoa só. Dois aparelhos que criaram a mesma viram uma, e o vínculo acompanha. */
function lerPessoas(l, d) {
  const out = [], dono = new Map(), troca = new Map();
  (Array.isArray(l) ? l : []).filter((p) => p && str(p.id)).forEach((p) => {
    const nomes = [], id = str(p.id);
    (Array.isArray(p.nomes) ? p.nomes : []).forEach((x) => { const n = x && str(x.nome).slice(0, 80), i = n && idNome(n); if (i && !nomes.some((y) => y.id === i)) nomes.push({ id: i, nome: n }); });
    const nome = str(p.nome).slice(0, 60) || (nomes[0] || {}).nome, ja = out.find((x) => x.id === id) || nomes.map((x) => dono.get(x.id)).find(Boolean);
    if (!nome) return;
    const o = ja || { id, nome, nomes: [], cat: str(p.cat).slice(0, 60) };
    if (ja) { if (ja.id !== id) troca.set(id, ja.id); ja.cat = ja.cat || str(p.cat).slice(0, 60); } else out.push(o);
    if (p.eu) { o.eu = true; if (p.certo) o.certo = true; }
    if (str(p.lote) && !ja) o.lote = str(p.lote);
    nomes.forEach((x) => { if (!dono.has(x.id)) { dono.set(x.id, o); o.nomes.push(x); } });
  });
  d.pessoas = out;
  const tem = new Set(out.map((p) => p.id)), acerta = (t) => { if (!t.quem || tem.has(t.quem)) return; if (troca.has(t.quem)) t.quem = troca.get(t.quem); else delete t.quem; };
  Object.values(d.db).forEach((cs) => cs.forEach((c) => c.transactions.forEach(acerta)));
  Object.values(d.rendas).forEach((es) => es.forEach(acerta));
  d.transf.forEach(acerta);
}
function criarPessoa(nome, doBanco = '', extra = {}) {
  let id = 'q' + digital(idNome(doBanco || nome));
  while (pessoaById(id)) id = 'q' + Math.random().toString(36).slice(2, 11);
  const p = { id, nome: str(nome).slice(0, 60), nomes: doBanco ? [{ id: idNome(doBanco), nome: str(doBanco).slice(0, 80) }] : [], cat: '', ...extra };
  data.pessoas.push(p);
  return p;
}

/* ─── O que foi e o que veio ───────────────────────────────────────── */
/** Tudo que tem destinatário: { tipo: 'g' gasto | 'e' entrada | 't' transferência, k, t, cat, val, date, foi: saiu daqui }. */
function comQuem() {
  const l = [];
  Object.keys(data.db).forEach((k) => cats(k).forEach((c) => c.transactions.forEach((t) => { if (t.quem) l.push({ tipo: 'g', k, t, c, cat: c.cat, val: t.val, date: t.date, foi: true }); })));
  Object.keys(data.rendas).forEach((k) => incomes(k).forEach((t) => { if (t.quem) l.push({ tipo: 'e', k, t, cat: t.cat || '', val: t.val, date: t.date || '', foi: false }); }));
  data.transf.forEach((t) => { if (t.quem) l.push({ tipo: 't', k: (t.date || '').slice(0, 7), t, cat: 'Transferência', val: t.val, date: t.date, foi: !!contaById(t.de) }); });
  return l;
}
const somaQuem = (l) => ({ n: l.length, foi: round2(sum(l.filter((x) => x.foi), (x) => x.val)), veio: round2(sum(l.filter((x) => !x.foi), (x) => x.val)) });
/** Pix que já estavam no app e dizem um nome, mas ainda não têm destinatário. */
function pixSoltos(so) {
  const l = [], ve = (t) => { if (t.quem || t.compra) return; const nome = quemDoPix(t.desc), p = pessoaPeloNome(nome || nomeCurto(t.desc)); if (so ? p === so : (nome && !ehEu(nome)) || (p && !p.eu)) l.push({ t, nome: nome || nomeCurto(t.desc), p }); };
  Object.keys(data.db).forEach((k) => cats(k).forEach((c) => c.transactions.forEach(ve)));
  Object.keys(data.rendas).forEach((k) => incomes(k).forEach(ve));
  return l;
}
function vincular(l) { l.forEach(({ t, nome }) => { t.quem = (pessoaPeloNome(nome) || criarPessoa(semGrito(nome), nome)).id; }); }

/* ─── A tela ───────────────────────────────────────────────────────── */
const quemTela = { q: '', per: '' };
function periodosQuem(l) { return [['', 'Tudo'], [currentKey(), 'Este mês'], ...[...new Set(l.map((x) => x.k.slice(0, 4)).filter(Boolean))].sort().reverse().map((a) => [a, a])]; }
function viewDestinatarios() {
  const l = comQuem(), soltos = pixSoltos().length;
  const chama = soltos ? `<button class="linha prox arrumar" data-act="quem-antigos"><span class="nome">${soltos === 1 ? 'Um Pix antigo diz o nome' : `${soltos} Pix antigos dizem o nome`}<small>Toque para vincular</small></span>${icon('chev-r', 'i-sm')}</button>` : '';
  if (!data.pessoas.length) return `<section class="empty"><h3>Para quem foi cada Pix?</h3><p>Traga o extrato do banco: cada nome que vem no Pix vira um destinatário, com o total e o histórico.</p><div class="actions"><button class="btn btn-primary" data-act="open-import" data-tab="file">Trazer extrato</button><button class="btn btn-secondary" data-act="quem-novo">Criar um</button></div></section>${chama}`;
  if (quemTela.per && !periodosQuem(l).some(([v]) => v === quemTela.per)) quemTela.per = '';
  return `<div class="toolbar" style="margin-top:0"><label class="search">${icon('search', 'i-sm')}<span class="sr-only">Buscar destinatário</span><input class="input" type="search" placeholder="Nome ou apelido" value="${esc(quemTela.q)}" data-input="quem-busca"></label>
      <select class="input quem-per" data-change="quem-per" aria-label="Período">${periodosQuem(l).map(([v, t]) => `<option value="${v}" ${v === quemTela.per ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    ${chama}<div data-quem-lista>${listaQuemHTML(l)}</div>
    <div class="hist-pe"><button class="link-btn" data-act="quem-novo">${icon('plus', 'i-sm')}Novo destinatário</button><button class="link-btn" data-act="quem-csv">${icon('download', 'i-sm')}Baixar relatório</button></div>`;
}
/** Cada destinatário com o que foi e o que veio no período, do maior para o menor. */
function linhasQuem(l = comQuem()) {
  const q = norm(quemTela.q), por = new Map(data.pessoas.map((p) => [p.id, []]));
  l.forEach((x) => { if (x.k.startsWith(quemTela.per)) por.get(x.t.quem)?.push(x); });
  return data.pessoas.filter((p) => !q || norm(p.nome).includes(q) || p.nomes.some((x) => norm(x.nome).includes(q))).map((p) => ({ p, l: por.get(p.id), ...somaQuem(por.get(p.id)) }))
    .filter((x) => x.n || q || !quemTela.per).sort((a, b) => b.foi - a.foi || b.veio - a.veio || a.p.nome.localeCompare(b.p.nome, 'pt-BR'));
}
function listaQuemHTML(l) {
  const L = linhasQuem(l), T = { foi: round2(sum(L, (x) => x.foi)), veio: round2(sum(L, (x) => x.veio)), n: sum(L, (x) => x.n) };
  if (!L.length) return `<p class="hint" style="padding:18px 0">${quemTela.q ? 'Ninguém com esse nome.' : 'Nenhum Pix neste período.'}</p>`;
  return `<div class="duo tres"><div><span>Enviado</span><b>${money(T.foi)}</b></div><div><span>Recebido</span><b>${money(T.veio)}</b></div><div><span>Pix</span><b>${T.n}</b></div></div>
    <div class="quem-lista">${L.map(({ p, n, foi, veio }) => { const sub = [n ? `${n} Pix` : 'nenhum Pix', p.eu ? 'conta sua' : p.cat].filter(Boolean).join(', ');
    return `<button class="linha" data-act="quem-ver" data-id="${esc(p.id)}"><span class="nome">${esc(p.nome)}<small>${esc(sub)}</small></span><span class="val">${foi || !veio ? money(foi) : ''}${veio ? `<small class="pos">+${money(veio)}</small>` : ''}</span>${icon('chev-r', 'i-sm')}</button>`; }).join('')}</div>`;
}

/* ─── Um destinatário por dentro ───────────────────────────────────── */
let quemVer = null;       // { id, per: 12 | 0 (tudo), k: mês aberto ou '' }
function openQuem(id) {
  const p = pessoaById(id);
  if (!p) return;
  quemVer = { id, per: 0, k: '' };
  openModal({ id: 'quemver', title: esc(p.nome), sub: esc(subQuem(p)), width: 560, body: `<div data-quemver>${quemHTML(p)}</div>`,
    foot: `<button type="button" class="btn btn-danger shrink" data-act="quem-apagar" aria-label="Apagar destinatário" title="Apagar">${icon('trash', 'i-sm')}</button><button type="button" class="btn btn-secondary" data-act="quem-juntar" aria-label="Juntar com outro destinatário">Juntar</button><button type="button" class="btn btn-primary" data-act="quem-editar">Mudar o apelido</button>` });
  rolarCols($('[data-quemver]'));
}
/** O nome do banco só aparece quando é diferente do apelido. */
const subQuem = (p) => { const l = p.nomes.filter((x) => x.id !== idNome(p.nome)); return l.length === 1 ? semGrito(l[0].nome) : l.length ? `${l.length} nomes no banco` : ''; };
function refreshQuem() {
  const p = quemVer && pessoaById(quemVer.id), box = $('[data-quemver]');
  if (!p) { closeModal('quemver'); return; }
  $('#m-quemver-title').innerHTML = `${esc(p.nome)}${subQuem(p) ? `<span class="sub">${esc(subQuem(p))}</span>` : ''}`;
  box.innerHTML = quemHTML(p);
  rolarCols(box);
}
function quemHTML(p) {
  const todos = comQuem().filter((x) => x.t.quem === p.id), cur = currentKey(), ks = todos.map((x) => x.k).filter(Boolean).sort();
  const ini = quemVer.per ? shiftKey(cur, 1 - quemVer.per) : ks[0] && ks[0] < shiftKey(cur, -5) ? ks[0] : shiftKey(cur, -5), fim = ks.length && ks[ks.length - 1] > cur ? ks[ks.length - 1] : cur;
  const l = todos.filter((x) => !quemVer.per || (x.k >= ini && x.k <= fim)), T = somaQuem(l), meses = Array.from({ length: monthsBetween(ini, fim) + 1 }, (_, i) => shiftKey(ini, i));
  if (quemVer.k && !meses.includes(quemVer.k)) quemVer.k = '';
  const cols = meses.map((k) => { const s = somaQuem(l.filter((x) => x.k === k)); return { k, vazio: !s.n, v: T.veio && T.foi ? [{ val: s.veio, cls: 'entrou' }, { val: s.foi, cls: 'saiu' }] : [{ val: T.veio ? s.veio : s.foi, cls: 'um' }], fala: `${mesFalado(k)}: enviado ${fmt(s.foi)}, recebido ${fmt(s.veio)}` }; });
  const lista = l.filter((x) => !quemVer.k || x.k === quemVer.k).sort((a, b) => (b.date || b.k).localeCompare(a.date || a.k) || b.t.id - a.t.id), M = somaQuem(lista);
  const seg = (n, t) => `<button type="button" data-act="quem-meses" data-n="${n}" aria-pressed="${quemVer.per === n}">${t}</button>`;
  const at = (x) => (x.tipo === 'g' ? `data-act="edit-tx" data-k="${x.k}" data-cat="${x.c.id}" data-tx="${x.t.id}"` : x.tipo === 't' ? `data-act="tf-edit" data-id="${x.t.id}"` : `data-act="quem-entrada" data-k="${x.k}"`);
  const outras = todos.filter((x) => x.tipo === 'g' && p.cat && norm(x.cat) !== norm(p.cat) && !x.t.compra), soltos = pixSoltos(p);
  const virar = doMesmoNome(p.id).filter((x) => (x.tipo === 't') !== !!p.eu).length;
  return `<div class="duo tres" style="margin-top:0"><div><span>Enviado</span><b>${money(T.foi)}</b></div><div><span>Recebido</span><b>${money(T.veio)}</b></div><div><span>Pix</span><b>${T.n}</b></div></div>
    <div class="field quem-cat"><label for="quemCat">Pix novo entra em</label><select class="input" id="quemCat" data-change="quem-cat">${destinosHTML([], p.eu ? '' : p.cat, 'Sem categoria fixa', true)}<option value="__eu" ${p.eu ? 'selected' : ''}>É conta minha, não soma</option></select></div>
    ${virar ? `<button type="button" class="link-btn" data-act="quem-virar">${p.eu ? `Tirar da soma também ${virar === 1 ? 'o que já está anotado' : `os ${virar} já anotados`}` : `Somar também ${virar === 1 ? 'o que está fora' : `os ${virar} que estão fora`}`}</button>` : ''}
    ${outras.length ? `<button type="button" class="link-btn" data-act="quem-levar">${outras.length === 1 ? `Passar para ${esc(p.cat)} também o que já está anotado` : `Passar para ${esc(p.cat)} também os ${outras.length} já anotados`}</button>` : ''}
    ${soltos.length ? `<button type="button" class="link-btn" data-act="quem-soltos">${soltos.length === 1 ? 'Um lançamento antigo tem este nome. Vincular' : `${soltos.length} lançamentos antigos têm este nome. Vincular`}</button>` : ''}
    ${T.n ? `<div class="toolbar"><div class="seg" role="group" aria-label="Período">${seg(12, '12 meses')}${seg(0, 'Tudo')}</div></div>
    ${colunasHTML({ id: 'quem', cols, sel: quemVer.k, nome: `${p.nome}, mês a mês` })}
    ${T.veio && T.foi ? legendaHTML([['entrou', 'Recebido'], ['saiu', 'Enviado']]) : ''}` : ''}
    <div class="section-head"><h3 class="section-title">${quemVer.k ? mesTitulo(quemVer.k) : 'Cada Pix'}</h3>${quemVer.k ? `<span class="lado">${[M.foi ? fmt(M.foi) : '', M.veio ? `+${fmt(M.veio)}` : ''].filter(Boolean).join(' · ')}</span><button type="button" class="link-btn" data-act="quem-todos">Ver todos</button>` : ''}</div>
    ${lista.length ? lista.map((x) => `<button type="button" class="linha" ${at(x)}><span class="nome">${esc(x.date ? fmtDiaAno(x.date) : mesFalado(x.k))}<small>${esc(x.cat || 'Entrada')}</small></span><span class="val ${x.foi ? '' : 'pos'}">${x.foi ? '' : '+'}${money(x.val)}</span></button>`).join('') : '<p class="hint">Nenhum Pix ainda.</p>'}
    ${p.nomes.length > 1 ? `<div class="section-head"><h3 class="section-title">Nomes no banco</h3></div>${p.nomes.map((x) => `<div class="linha"><span class="nome">${esc(semGrito(x.nome))}</span><button type="button" class="btn btn-secondary btn-sm" data-act="quem-separar" data-nome="${esc(x.id)}">Separar</button></div>`).join('')}` : ''}`;
}

/* ─── Criar, juntar, separar e apagar ──────────────────────────────── */
let depoisDaPessoa = null;
function openQuemEdit(id = '', depois = null) {
  const p = pessoaById(id);
  depoisDaPessoa = depois;
  openModal({ id: 'quemedit', title: p ? 'Apelido' : 'Novo destinatário', width: 420, body: `<form data-form="quemedit" id="quemEditForm" data-id="${esc(id)}" autocomplete="off" novalidate><div class="field"><label for="qeNome">Como você chama</label><input class="input" id="qeNome" name="nome" maxlength="60" value="${esc(p ? p.nome : '')}" placeholder="Ex.: Mãe, Mercearia da esquina" autofocus></div>${p && p.nomes.length ? `<p class="hint">No banco: ${esc(p.nomes.map((x) => semGrito(x.nome)).join(', '))}</p>` : ''}</form>`,
    foot: `<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="quemEditForm">${p ? 'Salvar' : 'Criar'}</button>` });
}
function saveQuemEdit(f) {
  const nome = str(f.nome.value).replace(/\s+/g, ' '), p = pessoaById(f.dataset.id), ja = data.pessoas.find((x) => x !== p && norm(x.nome) === norm(nome));
  if (!nome) return markInvalid(f.nome, 'Dê um nome');
  if (ja) return markInvalid(f.nome, p ? `Já existe ${ja.nome}. Para virar um só, use Juntar` : `Já existe ${ja.nome}`);
  const snap = snapshot();
  if (p) p.nome = nome;
  const novo = p || criarPessoa(nome);
  save(); closeModal('quemedit'); renderAll(); refreshOpenModals();
  if (depoisDaPessoa) { depoisDaPessoa(novo); depoisDaPessoa = null; } else undoToast(p ? 'Apelido salvo' : `${nome} criado`, snap);
}
/** Todos os Pix de um passam para o outro, que fica com os dois nomes do banco. */
function juntarPessoas(de, para) {
  comQuem().forEach(({ t }) => { if (t.quem === de.id) t.quem = para.id; });
  de.nomes.forEach((x) => { if (!para.nomes.some((y) => y.id === x.id)) para.nomes.push(x); });
  para.cat = para.cat || de.cat;
  data.pessoas = data.pessoas.filter((p) => p !== de);
}
function separarNome(p, id) {
  const x = p.nomes.find((y) => y.id === id);
  if (!x || p.nomes.length < 2) return null;
  p.nomes = p.nomes.filter((y) => y !== x);
  const n = criarPessoa(semGrito(x.nome), x.nome);
  comQuem().forEach(({ t }) => { if (t.quem === p.id && [idNome(t.desc), idNome(nomeCurto(t.desc))].includes(id)) t.quem = n.id; });
  return n;
}
/** Só tira o vínculo: cada lançamento continua onde está, com o nome que veio do banco. */
function apagarPessoa(p) {
  comQuem().forEach(({ t }) => { if (t.quem === p.id) delete t.quem; });
  data.pessoas = data.pessoas.filter((x) => x !== p);
}
function openQuemJuntar(p) {
  const pal = new Set(p.nomes.concat(p).flatMap((x) => idNome(x.nome).split(' ')).filter((w) => w.length > 2)), l = data.pessoas.filter((x) => x !== p).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const par = l.filter((x) => x.nomes.concat(x).some((y) => idNome(y.nome).split(' ').some((w) => pal.has(w)))), op = (x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`;
  if (!l.length) { toast('Só há um destinatário por enquanto', 'info'); return; }
  openModal({ id: 'quemjuntar', title: `Juntar ${esc(p.nome)}`, width: 440, body: `<form data-form="quemjuntar" id="quemJuntarForm" data-id="${esc(p.id)}"><div class="field"><label for="qjPara">É a mesma pessoa que</label><select class="input" id="qjPara" name="para" data-change="quem-junta-para"><option value="">Escolha</option>${par.length ? `<optgroup label="Nome parecido">${par.map(op).join('')}</optgroup>` : ''}<optgroup label="${par.length ? 'Outros' : 'Destinatários'}">${l.filter((x) => !par.includes(x)).map(op).join('')}</optgroup></select></div><div data-junta-efeito></div></form>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="quemJuntarForm" data-junta-ok disabled>Juntar</button>' });
}
/** Campo do gasto. Só aparece para quem já usa destinatários. */
function quemFieldHTML(id, t) {
  if (!data.pessoas.length) return '';
  return `<div class="field"><label for="${id}">Destinatário</label><select class="input" id="${id}" name="quem" data-change="quem-campo"><option value="">Nenhum</option>${data.pessoas.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((p) => `<option value="${esc(p.id)}" ${p.id === t.quem ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}<option value="__novo">+ Novo destinatário…</option></select></div>`;
}
function baixarQuem() {
  const q = (s) => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`, n = (v) => round2(v).toFixed(2).replace('.', ',');
  const L = linhasQuem(), linhas = [['Destinatário', 'Nome no banco', 'Data', 'Enviado', 'Recebido', 'Categoria'].map(q).join(';')];
  L.forEach(({ p, l }) => l.slice().sort((a, b) => (a.date || a.k).localeCompare(b.date || b.k)).forEach((x) => linhas.push([p.nome, x.t.desc, x.date || x.k, x.foi ? n(x.val) : '', x.foi ? '' : n(x.val), x.cat].map(q).join(';'))));
  if (linhas.length < 2) { toast('Nenhum Pix neste período', 'info'); return; }
  download(`${norm(marca().nome)}-destinatarios-${quemTela.per || todayISO()}.csv`, '\ufeff' + linhas.join('\r\n'), 'text/csv;charset=utf-8');
  toast('Relatório baixado');
}

/* ─── Ligações com a página ────────────────────────────────────────── */
/** Faz a mudança, salva, repinta e oferece desfazer. */
function mudarQuem(fn, msg) { const snap = snapshot(), r = fn(); save(); renderAll(); refreshOpenModals(); undoToast(typeof msg === 'function' ? msg(r) : msg, snap); return r; }
Object.assign(ACTIONS, {
  'quem-ver': (el) => openQuem(el.dataset.id),
  'quem-novo': () => openQuemEdit(),
  'quem-csv': () => baixarQuem(),
  'quem-editar': () => openQuemEdit(quemVer.id),
  'quem-juntar': () => openQuemJuntar(pessoaById(quemVer.id)),
  'quem-meses': (el) => { quemVer.per = +el.dataset.n; refreshQuem(); },
  'quem-todos': () => { quemVer.k = ''; refreshQuem(); },
  'quem-entrada': (el) => { closeAllModals(); setMonth(el.dataset.k); go('tx'); openIncome(); },
  'quem-antigos': () => { const l = pixSoltos(); mudarQuem(() => vincular(l), l.length === 1 ? '1 Pix vinculado' : `${l.length} Pix vinculados`); },
  'quem-soltos': () => { const p = pessoaById(quemVer.id), l = pixSoltos(p); mudarQuem(() => l.forEach(({ t }) => { t.quem = p.id; }), l.length === 1 ? '1 lançamento vinculado' : `${l.length} lançamentos vinculados`); },
  'quem-levar': () => { const p = pessoaById(quemVer.id), l = comQuem().filter((x) => x.tipo === 'g' && x.t.quem === p.id && norm(x.cat) !== norm(p.cat) && !x.t.compra); mudarQuem(() => moverTxs(l, p.cat, false), l.length === 1 ? `1 lançamento em ${p.cat}` : `${l.length} lançamentos em ${p.cat}`); },
  'quem-virar': () => { const p = pessoaById(quemVer.id); mudarQuem(() => (p.eu ? tirarNome(p.id) : contarNome(p.id)), p.eu ? 'Fora da soma' : 'Agora soma'); },
  'quem-separar': (el) => { const p = pessoaById(quemVer.id); mudarQuem(() => separarNome(p, el.dataset.nome), (n) => `${n ? n.nome : 'O nome'} voltou a ser um destinatário`); },
  'quem-apagar': async () => {
    const p = pessoaById(quemVer.id), n = comQuem().filter((x) => x.t.quem === p.id).length;
    if (!await confirmDialog({ title: `Apagar ${p.nome}?`, text: n ? `${n === 1 ? 'O Pix continua anotado, só deixa' : `Os ${n} Pix continuam anotados, só deixam`} de ter destinatário.` : 'Nenhum Pix está ligado a este destinatário.', confirm: 'Apagar', danger: true })) return;
    mudarQuem(() => apagarPessoa(p), `${p.nome} apagado. Nenhum lançamento mudou`);
  }
});
Object.assign(FORMS, {
  quemedit: (f) => saveQuemEdit(f),
  quemjuntar: (f) => {
    const um = pessoaById(f.dataset.id), outro = pessoaById(f.para.value);
    if (!um || !outro) return;
    const [de, para] = f.fica.value === outro.id ? [um, outro] : [outro, um];
    closeModal('quemjuntar'); quemVer.id = para.id; quemVer.k = '';
    mudarQuem(() => juntarPessoas(de, para), `${de.nome} e ${para.nome} agora são um só`);
  }
});
Object.assign(INPUTS, { 'quem-busca': (el) => { quemTela.q = el.value; $('[data-quem-lista]').innerHTML = listaQuemHTML(comQuem()); } });
Object.assign(CHANGES, {
  'quem-per': (el) => { quemTela.per = el.value; renderView(); },
  'quem-junta-para': (el) => {
    const um = pessoaById(el.form.dataset.id), outro = pessoaById(el.value), op = (p, sim) => `<button type="button" data-act="seg" data-value="${esc(p.id)}" aria-pressed="${sim}">${esc(p.nome)}</button>`;
    $('[data-junta-ok]').disabled = !outro;
    $('[data-junta-efeito]').innerHTML = outro ? `<div class="field"><span class="label">Que nome fica</span><input type="hidden" name="fica" value="${esc(um.id)}"><div class="seg block dois" data-seg="fica" role="group" aria-label="Que nome fica">${op(um, true)}${op(outro, false)}</div></div>` : '';
  },
  'quem-cat': (el) => {
    const p = pessoaById(quemVer.id), por = (cat) => mudarQuem(() => { p.cat = cat === '__eu' ? '' : cat; if (cat === '__eu') { p.eu = true; p.certo = true; } else { delete p.eu; delete p.certo; } }, cat === '__eu' ? 'Os próximos ficam fora da soma' : cat ? `Os próximos entram em ${cat}` : 'Sem categoria fixa');
    if (el.value === '__nova') { refreshQuem(); openCatEdit('', por); return; }
    por(el.value);
  },
  'quem-campo': (el) => {
    if (el.value !== '__novo') return;
    el.value = '';
    openQuemEdit('', (p) => { el.insertAdjacentHTML('beforeend', `<option value="${esc(p.id)}">${esc(p.nome)}</option>`); el.value = p.id; });
  }
});
