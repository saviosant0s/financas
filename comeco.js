'use strict';
/* =====================================================================
   COMEÇO — quatro perguntas para quem chega, o passeio pelos botões de
   verdade, um próximo passo por vez na tela Hoje e o "Como usar".
   ===================================================================== */

/* ─── A tela de entrada ────────────────────────────────────────────── */
/* O campo da cor da marca, um pedaço da tela Hoje montado com as peças do app e o muro do castelo na frente. */
const semMovimento = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const corCSS = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function corDaBarra() { const m = $('meta[name="theme-color"]'); if (m) m.content = corCSS('--h'); }
const PREVIA = { renda: 3100, sobra: 1282.9, gasto: 42.9 };
function previaHTML(sobra, gastou) {
  const h = todayISO(), k = currentKey(), t = (txt, feita) => tarefaHTML({ id: 0, txt, area: '', data: h, feita: feita ? h : '' });
  const hab = (nome, alvo, n) => habHTML({ id: 0, nome, alvo, vezes: 7, log: { [h]: n } }, h);
  const acao = (l, ic) => `<button type="button">${icon(ic)}${l}</button>`;
  return `<div class="janela">
    <div class="janela-topo"><b>Hoje</b><span>${esc(monthName(k))}</span></div>
    <div class="sobra"><span class="lbl">Sobra em ${esc(monthName(k).toLowerCase())}${icon('chev-r', 'i-sm')}</span><span class="num">${fmt(sobra)}</span><span class="sub">${fmt(sobra / 16)} por dia</span>${paredeHTML(sobra / PREVIA.renda)}</div>
    <div class="acoes">${acao('Gastei', 'menos')}${acao('Recebi', 'plus')}${acao('Fatura', 'file')}</div>
    <div class="ag-semana">${semanaDe(h).map((x, i) => `<div class="ag-d ${x === h ? 'hoje' : ''}" aria-pressed="${x === h}"><span>${DIAS_CURTOS[i]}</span><b>${+x.slice(8)}</b>${i % 3 === 1 ? '<i class="ponto"></i>' : ''}</div>`).join('')}</div>
    <div class="ag-dia">
      ${gastou ? `<div class="linha novo"><span class="nome">iFood</span><span class="val">${fmt(PREVIA.gasto)}</span></div>` : ''}
      ${contaFixaHTML({ id: 0, cat: 'Internet', k, ok: true, pago: 99.9, plan: 99.9, falta: 0 })}${temModulo('rotina') ? t('Marcar o dentista') + `<div class="habs">${hab('Beber água', 8, 5)}${hab('Ler um pouco', 1, 1)}${hab('Estudar', 1, 0)}</div>` : contaFixaHTML({ id: 0, cat: 'Luz', k, ok: false, pago: 0, plan: 180, falta: 180 })}
    </div></div>`;
}
let entrada = [];           // relógios da cena
/** Um gasto acontece uma vez, na frente da pessoa: o botão afunda, a sobra desce e o tijolo esvazia. */
function pintarEntrada() {
  limparEntrada();
  corDaBarra();
  const fim = PREVIA.sobra - PREVIA.gasto, el = $('#previa');
  el.innerHTML = previaHTML(semMovimento() ? fim : PREVIA.sobra, semMovimento());
  botaoGoogle();
  if (semMovimento()) return;
  el.classList.add('chegando');
  entrada.push(setTimeout(() => { const b = $('.acoes button', el); if (b) b.classList.add('toque'); }, 1500), setTimeout(() => {
    if (!el.firstChild) return;
    el.classList.remove('chegando');
    $('.acoes button', el).classList.remove('toque');
    $('.ag-dia', el).insertAdjacentHTML('afterbegin', `<div class="linha novo"><span class="nome">iFood</span><span class="val">${fmt(PREVIA.gasto)}</span></div>`);
    const t0 = performance.now(), num = $('.num', el), sub = $('.sub', el), tij = $$('.parede i', el), passo = (t) => {
      const p = clamp((t - t0) / 650, 0, 1), v = PREVIA.sobra - PREVIA.gasto * (1 - (1 - p) ** 3), f = v / PREVIA.renda;
      num.textContent = fmt(v); sub.textContent = `${fmt(v / 16)} por dia`;
      tij.forEach((x, i) => x.style.setProperty('--f', clamp(f * 12 - i, 0, 1).toFixed(2)));
      if (p < 1 && num.isConnected) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }, 1750));
}
function limparEntrada() { entrada.forEach(clearTimeout); entrada = []; const el = $('#previa'); el.innerHTML = ''; el.classList.remove('chegando'); Marca.pintar(); }

/** O castelo da marca sendo construído: 4 peças. */
function obraSVG(n) {
  const peca = (i, forma) => (n >= i ? `<g class="${n === i ? 'nova' : ''}">${forma}</g>` : `<g opacity=".16">${forma.replace(/var\(--[^)]+\)/, 'currentColor')}</g>`);
  return `<svg viewBox="4 -7 44 53" aria-hidden="true">${peca(1, '<path d="M8 35h36v9H8z" fill="var(--l1)"/>')}${peca(2, '<path d="M8 25h36v8H8z" fill="var(--l2)"/>')}${peca(3, '<path d="M8 23V9h9v6h5V9h8v6h5V9h9v14z" fill="var(--l4)"/>')}${peca(4, '<path d="M25 9V-5h11l-3 3.5L36 2h-9v7z" fill="var(--ac)"/>')}</svg>`;
}

/* ─── Próximo passo na tela Hoje ───────────────────────────────────── */
const PASSOS = [
  { id: 'renda', txt: 'Diga quanto entra por mês', act: 'open-income', ok: () => data.recorrentes.some((r) => r.kind === 'in') || Object.values(data.rendas).some((l) => l.length) },
  { id: 'contas', txt: 'Ponha suas contas fixas', act: 'comeco-contas', ok: () => data.recorrentes.some((r) => r.kind === 'out') || Object.values(data.db).some((l) => l.some((c) => c.fixa)) },
  { id: 'gasto', txt: 'Anote o gasto de hoje', act: 'gastei', ok: () => Object.values(data.db).some((l) => l.some((c) => c.transactions.some((t) => !t.pg))) },
  { id: 'cartao', txt: 'Cadastre seu cartão', act: 'cartao-novo', ok: () => cartoes().length > 0 },
  { id: 'fatura', txt: 'Traga a fatura do cartão', act: 'fatura', ok: () => false },
  { id: 'tarefa', txt: 'Ponha uma tarefa na agenda', act: 'agenda-tarefa', rotina: true, ok: () => data.tarefas.length > 0 },
  { id: 'habito', txt: 'Escolha um hábito', act: 'go-habitos', rotina: true, ok: () => data.habitos.length > 0 },
  { id: 'meta', txt: 'Faça um cofrinho para juntar', act: 'cofre-novo', ok: () => data.objetivos.length > 0 || cofrinhos().length > 0 }
];
function marcarPasso(id) { if (!data.guia.passos.includes(id)) data.guia.passos.push(id); }
function passoHTML() {
  const g = data.guia, faixa = (n, act, txt, small, fechar) => `<div class="passo"><span class="torrinha">${obraSVG(n)}</span><button class="ir" data-act="${act}">${txt}${small ? `<small>${small}</small>` : ''}</button><button class="icon-btn" data-act="${fechar}" aria-label="Dispensar">${icon('x', 'i-sm')}</button></div>`;
  if (!g.visto) return hasAnyData(data) ? faixa(4, 'passeio', 'Primeira vez aqui?', 'Veja onde fica cada coisa', 'passeio-nao') : '';
  if (!g.novo) return '';
  const l = PASSOS.filter((p) => !p.rotina || temModulo('rotina')), feitos = l.filter((p) => g.passos.includes(p.id) || p.ok()), prox = l.find((p) => !feitos.includes(p));
  return prox ? faixa(Math.floor((feitos.length / l.length) * 4), prox.act, prox.txt, `Passo ${feitos.length + 1} de ${l.length}`, 'passo-pular').replace('data-act="passo-pular"', `data-act="passo-pular" data-id="${prox.id}"`) : '';
}

/* ─── As perguntas ─────────────────────────────────────────────────── */
const CONTAS_COMUNS = [['Aluguel', 'N'], ['Luz', 'N'], ['Internet', 'N'], ['Faculdade', 'N'], ['Assinaturas', 'D']];
let comeco = null;
/** Conta nova e vazia: começa pelas perguntas. */
function comecar() { if (!data.guia.visto && !hasAnyData(data)) openComeco(); }
function openComeco(so) {
  comeco = { passo: so || 0, so: so != null, habitos: new Set([HAB_GASTOS.nome]) };
  if (!comeco.so) { data.guia.visto = true; data.guia.novo = true; }
  openModal({ id: 'comeco', title: '<span class="sr-only">Começo</span>', width: 460, body: ' ', foot: ' ', onClose: () => { comeco = null; save(); renderAll(); } });
  pintarComeco();
}
const PERGUNTAS = [
  { t: 'Quanto entra por mês?', html: () => `<div class="field"><input class="input input-money" name="val" inputmode="decimal" placeholder="R$ 0,00" aria-label="Quanto entra por mês" autofocus enterkeyhint="next"></div><div class="field"><label for="cmDia">Que dia cai? <span class="opt">(opcional)</span></label><input class="input" id="cmDia" name="dia" type="number" inputmode="numeric" min="1" max="31" placeholder="Ex.: 5"><span class="hint">Com o dia, ele aparece sozinho todo mês.</span></div>`,
    salvar: (f) => {
      if (!f.val.value.trim()) return true;
      const v = parseMoney(f.val.value), k = currentKey();
      if (!(v > 0)) return markInvalid(f.val, 'Informe um valor');
      const dia = Math.round(+f.dia.value || 0);
      if (dia < 0 || dia > 31) return markInvalid(f.dia, 'O dia vai de 1 a 31');
      if (dia && !data.recorrentes.some((r) => r.kind === 'in')) {
        const r = { id: novoId('rc'), kind: 'in', desc: 'Salário', val: v, cat: 'Salário', tipo: '', conta: '', dia, ini: k, fim: '', pulos: [] };
        data.recorrentes.push(r);
        if (!incomes(k).length && diaDaRec(r, k) <= todayISO()) confirmarRec(r, k, { date: diaDaRec(r, k) });       // já caiu neste mês
      } else if (!incomes(k).length) data.rendas[k] = [{ id: newId(), desc: 'Entrada do mês', val: v }];
      return true;
    } },
  { t: 'Quais contas vêm todo mês?', html: () => `<div class="conta-cab" aria-hidden="true"><span></span><span>Valor</span><span>Dia</span></div><div id="comecoContas">${CONTAS_COMUNS.map(([n]) => contaLinhaHTML(n)).join('')}</div><button type="button" class="btn btn-secondary btn-sm" data-act="comeco-outra">Outra conta</button>`,
    salvar: (f) => {
      const k = currentKey(), h = todayISO();
      for (const l of $$('.conta-linha', f)) {
        const [n, v, d] = ['cnome', 'cval', 'cdia'].map((x) => l.querySelector(`[name="${x}"]`));
        const nome = nomeAtual(str(n.value).slice(0, 60)), val = parseMoney(v.value), dia = Math.round(+d.value || 0);
        if (!nome || !v.value.trim()) continue;
        if (!(val > 0)) return markInvalid(v, 'Informe um valor');
        if (dia < 0 || dia > 31) return markInvalid(d, 'O dia vai de 1 a 31');
        let c = findCatByName(k, nome);
        if (!c) { c = { id: newId(), cat: nome, plan: null, banco: '', tipo: (CONTAS_COMUNS.find((x) => x[0] === nome) || [0, inferTipo(nome) || 'N'])[1], done: false, fixa: true, transactions: [] }; catsMut(k).push(c); }
        c.plan = val; c.fixa = true;
        if (dia) c.dia = dia;
        // Já venceu neste mês: entra como paga
        const venc = dia ? `${k}-${pad2(Math.min(dia, daysInKey(k)))}` : '';
        if (venc && venc < h && !c.transactions.length) { c.transactions.push({ id: newId(), desc: nome, val, date: venc, pg: true }); c.done = true; }
      }
      return true;
    } },
  { t: 'Quer juntar para alguma coisa?', html: () => `<div class="field"><label for="cmNome">Para quê</label><input class="input" id="cmNome" name="nome" maxlength="60" placeholder="Ex.: viagem" autofocus></div><div class="row-2 keep"><div class="field"><label for="cmVal">Quanto</label><input class="input" id="cmVal" name="val" inputmode="decimal" placeholder="R$ 0,00"></div><div class="field"><label for="cmPrazo">Até quando</label><input class="input" id="cmPrazo" name="prazo" type="month" min="${currentKey()}" value="${shiftKey(currentKey(), 10)}"></div></div>`,
    salvar: (f) => {
      const nome = str(f.nome.value), v = parseMoney(f.val.value);
      if (!nome && !f.val.value.trim()) return true;
      if (!nome) return markInvalid(f.nome, 'Diga para que é');
      if (!(v > 0)) return markInvalid(f.val, 'Informe quanto custa');
      data.objetivos.push({ id: newId(), nome: nome.slice(0, 60), total: v, tenho: 0, prio: 'Media', status: 'Nao comprado', meses: [], pagamentos: {}, aportes: {}, prazo: isKey(f.prazo.value) ? f.prazo.value : '' });
      return true;
    } },
  { t: 'O que você quer fazer toda semana?', rotina: true, html: () => `<div class="chips" style="justify-content:center">${habitosComeco().map((h) => `<button type="button" class="chip" data-act="comeco-hab" data-nome="${esc(h.nome)}" aria-pressed="${comeco.habitos.has(h.nome)}">${esc(h.nome)}</button>`).join('')}</div>`,
    salvar: () => { habitosComeco().filter((h) => comeco.habitos.has(h.nome)).forEach((h) => { if (!data.habitos.some((x) => norm(x.nome) === norm(h.nome))) novoHabito(h); }); return true; } }
];
const habitosComeco = () => [HAB_GASTOS].concat(marca().habitos);
const contaLinhaHTML = (nome) => `<div class="conta-linha">${nome ? `<span>${esc(nome)}</span><input type="hidden" name="cnome" value="${esc(nome)}">` : '<input class="input" name="cnome" maxlength="60" placeholder="Qual conta" aria-label="Nome da conta">'}<input class="input" name="cval" inputmode="decimal" placeholder="R$ 0,00" aria-label="Valor${nome ? ' de ' + esc(nome) : ''}"><input class="input" name="cdia" type="number" inputmode="numeric" min="1" max="31" placeholder="dia" aria-label="Dia em que vence${nome ? ' ' + esc(nome) : ''}"></div>`;
const perguntasDaqui = () => PERGUNTAS.filter((p) => !p.rotina || temModulo('rotina'));
function pintarComeco() {
  const l = perguntasDaqui(), p = l[comeco.passo], corpo = $('#m-comeco .modal-body'), pe = $('#m-comeco .modal-foot');
  if (!p) {
    const c = camadasDoMes(currentKey()), tem = c.renda > 0 && c.livre >= 0;
    corpo.innerHTML = `<div class="comeco"><div class="comeco-obra">${obraSVG(4)}</div><h3>${tem ? `Neste mês sobram ${money(c.livre)}` : 'Tudo pronto'}</h3><p class="hint" style="text-align:center;font-size:17px">Agora veja onde fica cada coisa.</p></div>`;
    pe.innerHTML = '<button type="button" class="btn btn-ghost" data-close>Agora não</button><button type="button" class="btn btn-primary" data-act="passeio">Ver</button>';
    pe.querySelector('.btn-primary').focus();
    return;
  }
  corpo.innerHTML = `<form class="comeco" data-form="comeco" id="comecoForm" autocomplete="off" novalidate>${comeco.so ? '' : `<div class="comeco-obra">${obraSVG(comeco.passo)}</div>`}<h3>${p.t}</h3>${p.html()}</form>`;
  pe.innerHTML = `${comeco.so ? '' : '<button type="button" class="btn btn-ghost" data-act="comeco-pular">Pular</button>'}<button type="submit" class="btn btn-primary" form="comecoForm">${comeco.so ? 'Salvar' : 'Continuar'}</button>`;
  const f = corpo.querySelector('[autofocus]'); if (f) setTimeout(() => f.focus(), 80);
}
function avancarComeco() {
  save();
  if (comeco.so) { closeModal('comeco'); return; }
  comeco.passo++; pintarComeco();
}

/* ─── O passeio: um botão de verdade por vez ───────────────────────── */
const PASSEIO = [
  { sel: '[data-tour="sobra"]', t: 'Quanto ainda sobra', p: 'Toque para ver a conta do mês.' },
  { sel: '[data-tour="gastei"]', t: 'Gastou? Toque aqui', p: 'Diga quanto e onde foi. Leva segundos.' },
  { sel: '[data-tour="recebi"]', t: 'Entrou dinheiro?', p: 'Salário, freela, Pix: é aqui.' },
  { sel: '[data-tour="fatura"]', t: 'A fatura do cartão', p: 'Escolha o PDF, veja para onde foi o dinheiro e onde segurar no mês que vem.' },
  { sel: '[data-tour="agenda"]', t: 'Seu dia', p: () => (temModulo('rotina') ? 'Contas a pagar, tarefas e hábitos. Toque em outro dia para planejar.' : 'As contas a pagar e o que você gastou em cada dia.') },
  { sel: '[data-tour="menu"]', t: 'O resto fica aqui', p: () => (temModulo('rotina') ? 'Em Dinheiro: contas, cartões, investimentos e o mês que vem. Em Guardado, os cofrinhos. Em Rotina, tarefas e hábitos.' : 'Em Dinheiro: contas, cartões, investimentos e o mês que vem. Em Guardado, os cofrinhos.') }
];
let guia = null;
const visivel = (sel) => $$(sel).find((x) => x.getClientRects().length);
function guiar(passos, aoFim) {
  fecharGuia();
  const el = document.createElement('div');
  el.className = 'guia';
  el.innerHTML = '<div class="guia-luz"></div><div class="guia-balao" role="dialog" aria-modal="true" aria-labelledby="guiaT" tabindex="-1"></div>';
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  guia = { el, passos, i: 0, aoFim, foco: document.activeElement };
  pintarGuia();
}
function pintarGuia() {
  const { passos, i, el } = guia, p = passos[i], alvo = visivel(p.sel), ultimo = i === passos.length - 1;
  const balao = $('.guia-balao', el), diz = typeof p.p === 'function' ? p.p() : p.p;
  balao.innerHTML = `<h3 id="guiaT">${p.t}</h3><p>${diz}</p><div class="guia-pe">${passos.length > 1 ? `<span class="n">${i + 1} de ${passos.length}</span>` : '<span class="n"></span>'}${ultimo ? '' : '<button type="button" class="btn btn-ghost btn-sm" data-act="guia-fim">Sair</button>'}<button type="button" class="btn btn-primary btn-sm" data-act="${ultimo ? 'guia-fim' : 'guia-prox'}">${ultimo ? 'Entendi' : 'Próximo'}</button></div>`;
  if (alvo) {
    const fixo = getComputedStyle(alvo).position === 'fixed' || alvo.closest('.sidebar');
    if (!fixo) { const r = alvo.getBoundingClientRect(), topo = r.height > innerHeight * 0.45 ? 90 : Math.max((innerHeight - r.height) / 2 - 60, 90); window.scrollTo({ top: Math.max(window.scrollY + r.top - topo, 0), behavior: 'instant' }); }
  }
  posicionarGuia();
  balao.focus({ preventScroll: true });
}
function posicionarGuia() {
  if (!guia) return;
  const alvo = visivel(guia.passos[guia.i].sel), luz = $('.guia-luz', guia.el), b = $('.guia-balao', guia.el), m = 14, W = innerWidth, H = innerHeight;
  if (!alvo) { Object.assign(luz.style, { left: W / 2 + 'px', top: H / 2 + 'px', width: 0, height: 0 }); Object.assign(b.style, { left: (W - b.offsetWidth) / 2 + 'px', top: (H - b.offsetHeight) / 2 + 'px' }); return; }
  const bw0 = b.offsetWidth + m * 3, r = alvo.getBoundingClientRect(), folga = 6, lado = r.height > H * 0.8;      // menu lateral: balão ao lado
  const topo = Math.max(r.top - folga - (alvo.matches('.sobra') ? 14 : 0), 4), base = Math.min(r.bottom + folga, H - 4, lado || r.left > bw0 ? H : topo + H * 0.5);
  Object.assign(luz.style, { left: Math.max(r.left - folga, 2) + 'px', top: topo + 'px', width: Math.min(r.width + folga * 2, W - 4) + 'px', height: base - topo + 'px' });
  const bw = b.offsetWidth, bh = b.offsetHeight;
  if (lado && r.right + m + bw < W) { Object.assign(b.style, { left: r.right + m + folga + 'px', top: clamp(H / 3, m, H - bh - m) + 'px' }); return; }
  if (r.height > H * 0.5 && r.left - m * 2 - bw > 0) { Object.assign(b.style, { left: r.left - folga - m - bw + 'px', top: clamp(topo + 40, m, H - bh - m) + 'px' }); return; }      // agenda no computador
  const y = base + m + bh < H ? base + m : topo - m - bh > 0 ? topo - m - bh : H - bh - m;
  Object.assign(b.style, { left: clamp(r.left + r.width / 2 - bw / 2, m, W - bw - m) + 'px', top: y + 'px' });
}
function fecharGuia() {
  if (!guia) return;
  const g = guia; guia = null;
  g.el.remove();
  if (!modalStack.length) document.body.style.overflow = '';
  if (g.foco && g.foco.isConnected) g.foco.focus({ preventScroll: true });
  if (g.aoFim) g.aoFim();
}
window.addEventListener('resize', posicionarGuia);
document.addEventListener('keydown', (e) => {
  if (!guia) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecharGuia(); }
  else if (e.key === 'Tab') { const bts = $$('button', guia.el), n = bts.indexOf(document.activeElement); e.preventDefault(); bts[(n + (e.shiftKey ? -1 : 1) + bts.length) % bts.length].focus(); }
}, true);
function passeio() {
  closeAllModals(); closePopover();
  go('home');
  guiar(PASSEIO, () => { data.guia.visto = true; save(); renderView(); window.scrollTo({ top: 0 }); });
}

/* ─── Como usar: leva até o botão ──────────────────────────────────── */
const COMO = [
  ['Anotar um gasto', 'menos', 'home', PASSEIO[1]],
  ['Anotar o que entra', 'plus', 'home', PASSEIO[2]],
  ['Ler a fatura do cartão', 'file', 'home', PASSEIO[3]],
  ['Ver para onde foi o dinheiro', 'raiox', 'raiox', { sel: '.abre, .empty', t: 'Para onde foi', p: 'Do maior para o menor. Toque em um nome para ver cada compra.' }],
  ['Segurar no mês que vem', 'shield', 'raiox', { sel: '.chamada, .empty', t: 'Onde segurar', p: 'Escolha quanto cortar em cada coisa e veja se fecha no verde.' }],
  ['Trazer o extrato do banco', 'upload', 'tx', { sel: '[data-act="open-import"]', t: 'Extrato do banco', p: 'Escolha o arquivo CSV do banco. Antes de entrar, você vê quantos são novos e como fica o saldo.' }],
  ['Conferir o gráfico com o banco', 'chart', 'graficos', { sel: '[data-act="og-abrir"], #content .gr-nada', t: 'De onde vem', p: 'Toque em um mês e em De onde vem. Aparece cada valor somado e cada um que ficou fora, com o motivo.' }],
  ['Saber quanto mandei para alguém', 'pessoa', 'destinatarios', { sel: '.quem-lista, .empty', t: 'Destinatários', p: 'Toque em um nome para ver o total e cada Pix, dar um apelido ou juntar com outro.' }],
  ['Arrumar as categorias', 'tag', 'categorias', { sel: '#content .linha, .empty', t: 'Categorias', p: 'Toque em uma para mudar o nome, juntar com outra ou excluir. Você escolhe para onde vai cada gasto.' }],
  ['Ver a fatura do cartão', 'cartao', 'cartoes', { sel: '.cartao, .empty', t: 'Seus cartões', p: 'Diga o dia que fecha e o que vence. Cada compra cai na fatura certa.' }],
  ['Comprar parcelado', 'coins', 'cartoes', { sel: '[data-act="compra-nova"], .empty', t: 'Compra parcelada', p: 'Escolha o cartão e toque em Parcelado. As parcelas vão para as próximas faturas.' }],
  ['Marcar uma conta como paga', 'check', 'todomes', { sel: '#content .tarefa, .empty', t: 'Todo mês', p: 'Pagou, marque o quadradinho. O gasto entra sozinho.' }],
  ['Saber quanto sobra no mês que vem', 'calendar', 'proximo', { sel: '.sobra, .empty', t: 'Mês que vem', p: 'O que entra menos as faturas e as contas de todo mês.' }],
  ['Guardar em um cofrinho', 'coins', 'goals', { sel: '.cofres, .empty', t: 'Cofrinhos', p: 'Toque em Guardar quando separar o dinheiro. Se quiser, diga quanto quer juntar e até quando.' }],
  ['Ver o que cada banco movimentou', 'bank', 'reports', { sel: '.historico', t: 'Histórico por banco', p: 'Anote o que entrou, saiu e o saldo de cada mês, ou cole um texto.' }],
  ['Pôr uma tarefa', 'tarefas', 'home', { sel: '.ag-nova', t: 'Nova tarefa', p: 'Escolha o dia na agenda e escreva aqui.' }, true],
  ['Marcar um hábito', 'tijolos', 'habitos', { sel: '.habito, .empty', t: 'Hábitos', p: 'Fez no dia, toque no bloco e ele enche.' }, true]
];
function openComoUsar() {
  closePopover();
  openModal({ id: 'como', title: 'O que você quer fazer?', width: 440,
    body: COMO.map(([l, ic, , , rot], i) => (rot && !temModulo('rotina') ? '' : `<button class="menu-item" data-act="como-ir" data-i="${i}">${icon(ic)}${l}</button>`)).join(''),
    foot: '<button type="button" class="btn btn-secondary" data-act="passeio">Ver tudo em um passeio</button>' });
}

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  'como-usar': () => openComoUsar(),
  'como-ir': (el) => { const [, , view, passo] = COMO[+el.dataset.i]; closeAllModals(); go(view); guiar([passo]); },
  passeio: () => passeio(),
  'passeio-nao': () => { data.guia.visto = true; save(); renderView(); },
  'guia-prox': () => { guia.i++; pintarGuia(); },
  'guia-fim': () => fecharGuia(),
  'passo-pular': (el) => { marcarPasso(el.dataset.id); save(); renderView(); },
  'comeco-contas': () => openComeco(1),
  'comeco-pular': () => avancarComeco(),
  'comeco-outra': () => { $('#comecoContas').insertAdjacentHTML('beforeend', contaLinhaHTML('')); const l = $$('#comecoContas [name="cnome"]'); l[l.length - 1].focus(); },
  'comeco-hab': (el) => { const n = el.dataset.nome; if (comeco.habitos.has(n)) comeco.habitos.delete(n); else comeco.habitos.add(n); el.setAttribute('aria-pressed', String(comeco.habitos.has(n))); },
  'agenda-tarefa': () => { const n = $('.ag-nova input'); if (n) { n.scrollIntoView({ block: 'center' }); n.focus({ preventScroll: true }); } },
  'go-habitos': () => go('habitos')
});
Object.assign(FORMS, {
  comeco: (f) => { if (perguntasDaqui()[comeco.passo].salvar(f)) avancarComeco(); }
});
