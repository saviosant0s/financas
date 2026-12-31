'use strict';
/* =====================================================================
   HOJE — quanto sobra, os três botões e a agenda do dia.
   A agenda junta tarefas, contas a pagar, hábitos e gastos do dia tocado.
   ===================================================================== */
const DIAS_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const telaLarga = () => !!(window.matchMedia && matchMedia('(min-width: 1081px)').matches);
/** Dia escolhido na agenda, sempre dentro do mês da tela. */
function diaSel() {
  if (!isISO(ui.dia) || ui.dia.slice(0, 7) !== ui.month) ui.dia = ui.month === currentKey() ? todayISO() : `${ui.month}-01`;
  return ui.dia;
}
function irParaDia(d) {
  ui.dia = d;
  const k = d.slice(0, 7);
  if (k !== ui.month) setMonth(k); else renderView();
}

/* ─── Quanto sobra ─────────────────────────────────────────────────── */
/** A parede: 12 tijolos, os cheios são a parte do dinheiro que ainda está de pé. */
function paredeHTML(fracao) {
  return `<span class="parede" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i style="--f:${clamp(fracao * 12 - i, 0, 1).toFixed(2)};--i:${i}"></i>`).join('')}</span>`;
}
function sobraHTML(k) {
  const c = camadasDoMes(k), s = c.s, atual = k === currentKey(), mes = esc(monthName(k).toLowerCase());
  const num = (v) => `<span class="num" style="--n:${fmt(v).length}">${money(v)}</span>`;
  if (!c.renda) {
    const antes = lastIncomeMonth(k), saiu = c.fixas + c.dia;
    return `<section class="sobra" data-tour="sobra"><span class="lbl">Quanto entra em ${mes}?</span>
      ${saiu ? `<span class="sub">Já ${k > currentKey() ? 'previstos' : 'saíram'}: ${money(saiu)}</span>` : ''}
      <div class="botoes"><button class="btn" data-act="open-income">Dizer quanto</button>${antes ? `<button class="btn" data-act="repetir-renda">Repetir ${money(incomeTotal(antes))}</button>` : ''}</div></section>`;
  }
  if (c.livre < 0 && atual) {
    return `<section class="sobra" data-tour="sobra"><button class="lbl" data-act="ver-mes">Passou em ${mes}${icon('chev-r', 'i-sm')}</button>${num(-c.livre)}
      <div class="botoes"><button class="btn" data-act="ver-plano">Voltar ao verde</button></div></section>`;
  }
  const falta = daysInKey(k) - new Date().getDate() + 1;
  const entra = round2(c.renda - s.renda), sub = [atual && falta > 1 && c.livre > 0 ? `${money(c.livre / falta)} por dia` : '', atual && entra > 0 ? `contando ${money(entra)} que ainda ${entra === 1 ? 'entra' : 'entram'}` : ''].filter(Boolean).join(', ').replace(/^contando/, 'Contando');
  return `<button class="sobra" data-act="ver-mes" data-tour="sobra"><span class="lbl">${c.livre < 0 ? (k > currentKey() ? 'Vai passar' : 'Passou') : atual ? 'Sobra' : k > currentKey() ? 'Deve sobrar' : 'Sobrou'} em ${mes}${icon('chev-r', 'i-sm')}</span>${num(Math.abs(c.livre))}${sub ? `<span class="sub">${sub}</span>` : ''}${c.livre < 0 ? '' : paredeHTML(c.livre / c.renda)}</button>`;
}
/** Só quando pede uma decisão, e o mais urgente primeiro. Fatura vencendo ou fechando passa na frente de tudo, até do convite para conhecer o app. */
function avisoHTML(k) {
  const n = data.pendentes.length;
  if (n) return `<button class="aviso c2" data-act="open-pending"><span>${plural(n, 'lançamento do banco', 'lançamentos do banco')} para revisar</span>${icon('chev-r', 'i-sm')}</button>`;
  const pior = stats(k).over.filter((c) => !c.fixa).sort((a, b) => (txTotal(b) - b.plan) - (txTotal(a) - a.plan))[0];
  if (pior && k === currentKey()) return `<button class="aviso c2" data-act="cat-tx" data-id="${pior.id}"><span>${esc(pior.cat)} passou ${money(txTotal(pior) - pior.plan)} do limite</span>${icon('chev-r', 'i-sm')}</button>`;
  return '';
}

/** Mês que vem em uma linha: quanto sobra livre depois das faturas e das contas de todo mês. */
function proximoLinhaHTML() {
  if (!data.recorrentes.length && !data.compras.length && !cartoes().some(temDatas)) return '';
  const K = shiftKey(currentKey(), 1), m = contaDoMes(K), livre = round2(m.entra - m.sai), nome = monthName(K);
  if (!m.entra && !m.sai) return '';
  return `<button class="linha prox" data-act="go-proximo"><span class="nome">${nome}</span><span class="val ${m.entra && livre < 0 ? 'neg' : ''}">${m.entra ? `${livre < 0 ? 'faltam' : 'livres'} ${money(Math.abs(livre))}` : `comprometido ${money(m.sai)}`}</span>${icon('chev-r', 'i-sm')}</button>`;
}

/* ─── Agenda ───────────────────────────────────────────────────────── */
/**
 * O que tem dia certo no mês: contas fixas, contas de todo mês e faturas. { d: dia, ate: até quando está no prazo, h: linha(atraso) }
 * Item de cartão atrasado há mais de 45 dias fica só na tela Cartões.
 */
function compromissos(k, porCartao = cartoes().filter(temDatas).map((c) => faturasDo(c))) {
  const h = todayISO(), l = contasFixas(k).filter((f) => !f.ok && f.vence && (f.plan != null || k >= currentKey())).map((f) => ({ d: f.vence, ate: f.vence, html: (x) => contaFixaHTML(f, x) }));
  ocorrencias(k).filter(falta).forEach((o) => l.push({ d: o.date, ate: o.ate, html: (x) => recLinhaHTML(o, x) }));
  porCartao.forEach((fats) => { const f = fats.get(k); if (f && f.falta > 0 && f.estado !== 'antiga' && f.vence >= somaDias(h, -45)) l.push({ d: f.vence, ate: f.vence, html: (x) => faturaLinhaHTML(f, x) }); });
  return l;
}
/** O que passou do mês anterior e ninguém marcou: continua aparecendo por 15 dias. */
const pendentesDeAntes = (por) => compromissos(shiftKey(currentKey(), -1), por).filter((x) => x.ate >= somaDias(todayISO(), -15));
const faturaLinhaHTML = (f, atraso) => `<div class="tarefa"><button class="quadro" data-act="fat-pagar" data-id="${esc(f.c.id)}" data-f="${f.K}" aria-label="Pagar a fatura ${esc(f.c.nome)}"><i>${icon('check')}</i></button>
    <button class="txt" data-act="fat-ver" data-id="${esc(f.c.id)}" data-f="${f.K}">Fatura ${esc(f.c.nome)}</button><span class="lado ${atraso ? 'atraso' : 'valor'}">${atraso ? atraso + ', ' : ''}${money(f.falta)}</span></div>`;
/** Dias com algo para fazer: tarefa aberta ou conta a pagar. */
function diasMarcados(meses) {
  const m = new Set(), h = todayISO();
  if (temModulo('rotina')) data.tarefas.forEach((t) => { if (!t.feita && t.data && !ehHist(t.txt)) m.add(t.data < h ? h : t.data); });
  const por = cartoes().filter(temDatas).map((c) => faturasDo(c));
  meses.forEach((k) => compromissos(k, por).forEach((x) => { if (x.d >= h || k !== currentKey()) m.add(x.d); else m.add(h); }));
  if (pendentesDeAntes(por).length) m.add(h);
  return m;
}
function agendaHTML() {
  const d = diaSel(), h = todayISO(), k = ui.month, sem = semanaDe(d);
  const ini = segundaDe(`${k}-01`), nSem = Math.ceil(((isoToDate(`${k}-01`).getDay() + 6) % 7 + daysInKey(k)) / 7);
  const mes = Array.from({ length: nSem * 7 }, (_, i) => somaDias(ini, i));
  const marcados = diasMarcados([...new Set(sem.concat(mes).map((x) => x.slice(0, 7)))]);
  const dia = (x, nome) => `<button type="button" class="ag-d ${x === h ? 'hoje' : ''} ${!nome && x.slice(0, 7) !== k ? 'fora' : ''}" data-act="ag-dia" data-d="${x}" aria-pressed="${x === d}" aria-label="${DIAS_LONGOS[isoToDate(x).getDay()]}, ${+x.slice(8)} de ${esc(monthName(x.slice(0, 7)).toLowerCase())}${marcados.has(x) ? ', tem compromisso' : ''}">${nome ? `<span>${nome}</span>` : ''}<b>${+x.slice(8)}</b>${marcados.has(x) ? '<i class="ponto"></i>' : ''}</button>`;
  return `<section class="agenda ${ui.agAberta ? 'aberta' : ''}" data-tour="agenda" aria-label="Agenda">
    <div class="ag-cab"><button class="ag-titulo" data-act="ag-abrir" aria-expanded="${!!ui.agAberta}">${esc(monthName(k))}${k.slice(0, 4) !== h.slice(0, 4) ? ` ${k.slice(0, 4)}` : ''}${icon('chev-d', 'i-sm')}</button>
      ${d !== h ? '<button class="link-btn" data-act="ag-hoje" style="padding:0 8px">Hoje</button>' : ''}
      <button class="icon-btn" data-act="ag-mover" data-n="-1" aria-label="Voltar">${icon('chev-l')}</button><button class="icon-btn" data-act="ag-mover" data-n="1" aria-label="Avançar">${icon('chev-r')}</button></div>
    <div class="ag-semana">${sem.map((x, i) => dia(x, DIAS_CURTOS[i])).join('')}</div>
    <div class="ag-nomes" aria-hidden="true">${DIAS_CURTOS.map((n) => `<span>${n}</span>`).join('')}</div>
    <div class="ag-mes">${mes.map((x) => dia(x, '')).join('')}</div>
    ${diaHTML(d)}</section>`;
}
function diaHTML(d) {
  const h = todayISO(), k = d.slice(0, 7), rotina = temModulo('rotina'), sem = DIAS_LONGOS[isoToDate(d).getDay()];
  const titulo = d === h ? `Hoje, ${sem}` : `${sem[0].toUpperCase()}${sem.slice(1)}, dia ${+d.slice(8)}`;
  // Conta atrasada e tarefa atrasada aparecem em hoje, com o dia em que eram
  const contas = compromissos(k).filter((x) => x.d === d || (d === h && x.d < h)).concat(d === h ? pendentesDeAntes() : []).sort((a, b) => a.d.localeCompare(b.d));
  const tarefas = !rotina ? [] : data.tarefas.filter((t) => !ehHist(t.txt)).filter((t) => (t.feita ? t.feita === d : t.data === d || (d === h && t.data && t.data < h))).sort((a, b) => !!a.feita - !!b.feita || ordemTarefa(a, b));
  const MAX = 5, listaC = contas.slice(0, MAX).map((x) => x.html(x.ate < h && x.d < d ? (x.d.slice(0, 7) === k ? `dia ${+x.d.slice(8)}` : fmtDateShort(x.d)) : '')).join('');
  const maisC = contas.length > MAX ? `<button class="link-btn" data-act="go-todomes">Mais ${contas.length - MAX}</button>` : '';
  const nova = rotina ? `<form class="ag-nova" data-form="tarefa-dia" autocomplete="off"><span class="mais-i" aria-hidden="true">${icon('plus')}</span><input name="txt" placeholder="Nova tarefa" aria-label="Nova tarefa para este dia" enterkeyhint="done"><button class="btn btn-primary btn-sm" type="submit">Pôr</button></form>` : '';
  const habs = rotina && d <= h && data.habitos.length ? `<div class="ag-bloco"><div class="section-label">Hábitos</div><div class="habs">${data.habitos.map((x) => habHTML(x, d)).join('')}</div></div>` : '';
  return `<div class="ag-dia"><h2>${titulo}</h2>${listaC}${maisC}${tarefas.map((t) => tarefaHTML(t)).join('')}${nova}${habs}${dinheiroDoDiaHTML(d)}</div>`;
}
/** Hábito do dia em um toque: o bloco enche. */
function habHTML(x, d) {
  const v = feitoNoDia(x, d), f = clamp(v / x.alvo, 0, 1);
  const st = f >= 1 ? icon('check', 'i-sm') : x.alvo > 1 ? `${v}/${x.alvo}` : '';
  return `<button class="hab ${f > 0 && f < 1 ? 'meio' : ''}" data-act="hab-toque" data-id="${x.id}" data-d="${d}" aria-pressed="${f >= 1}" style="--cheio:${f.toFixed(2)}" aria-label="${esc(x.nome)}${x.alvo > 1 ? `, ${v} de ${x.alvo} ${esc(x.un || '')}`.trimEnd() : ''}"><span>${esc(x.nome)}</span><span class="st">${st}</span></button>`;
}
function dinheiroDoDiaHTML(d) {
  const h = todayISO(), k = d.slice(0, 7);
  const saiu = sortTxRecent(allTx(k).filter((t) => t.date === d && !isNeutral(t.tipo))), entrou = incomes(k).filter((e) => e.date === d);
  if (!saiu.length && !entrou.length) {
    if (d > h) return '';
    const zero = data.diario.includes(d);
    return `<div class="ag-bloco"><div class="section-label">Gastos</div><button class="chip" data-act="dia-zero" data-d="${d}" aria-pressed="${zero}">${zero ? icon('check', 'i-sm') : ''}Não gastei nada</button></div>`;
  }
  const MAX = 4;
  return `<div class="ag-bloco"><div class="card-head" style="margin:0"><div class="section-label" style="margin:0">Gastos</div>${saiu.length ? `<b>${money(sum(saiu, (t) => t.val))}</b>` : ''}</div>
    ${entrou.map((e) => `<div class="linha" data-act="open-income" role="button" tabindex="0"><span class="nome">${esc(nomeQuem(e) || e.desc || 'Entrada')}</span><span class="val pos">+${money(e.val)}</span></div>`).join('')}
    ${saiu.slice(0, MAX).map((t) => txRowHTML(t, k)).join('')}${saiu.length > MAX ? `<button class="link-btn" data-act="go-tx">Mais ${saiu.length - MAX}</button>` : ''}</div>`;
}

/* ─── A tela ───────────────────────────────────────────────────────── */
function viewHome() {
  diaSel();
  const k = ui.month, r = raioX(k, 'lugar');
  const acao = (act, l, ic) => `<button data-act="${act}" data-tour="${act}">${icon(ic)}${l}</button>`;
  return `<div class="casa"><div>
      ${sobraHTML(k)}
      <div class="acoes">${acao('gastei', 'Gastei', 'menos')}${acao('recebi', 'Recebi', 'plus')}${acao('fatura', 'Fatura', 'file')}</div>
      ${(k === currentKey() && avisosDeCartaoHTML()) || passoHTML() || avisoHTML(k)}
      ${k === currentKey() ? proximoLinhaHTML() : ''}
      ${r.lista.length ? `<section class="so-largo section"><div class="card-head" style="margin:0"><div class="section-title">Onde gastei</div><button class="link-btn" data-act="go-raiox">Ver tudo</button></div>${r.lista.slice(0, 5).map((e) => lugarHTML(e, r.lista[0].val)).join('')}</section>` : ''}
    </div>${agendaHTML()}</div>`;
}

/* ─── Botão de + ───────────────────────────────────────────────────── */
function maisMenuHTML() {
  const it = (act, l, ic) => `<button class="menu-item" data-act="${act}">${icon(ic)}${l}</button>`;
  return it('gastei', 'Gastei', 'menos') + it('recebi', 'Recebi', 'plus') + it('fatura', 'Fatura do cartão', 'file') + it('rec-nova', 'Todo mês', 'repeat') + (temModulo('rotina') ? it('nova-tarefa', 'Tarefa', 'tarefas') : '') + it('go-goals', 'Guardar', 'coins');
}

/* ─── Ligações com a página ────────────────────────────────────────── */
/** O dia da agenda, se já chegou: é nele que o gasto entra. */
const diaDoGasto = () => (ui.view === 'home' && isISO(ui.dia) && ui.dia <= todayISO() ? ui.dia : defaultDateFor(ui.month));
const focarDia = () => { const b = $$('.ag-d[aria-pressed="true"]').find((x) => x.offsetParent); if (b) b.focus({ preventScroll: true }); };
Object.assign(ACTIONS, {
  gastei: () => { closePopover(); openQuick({ kind: 'out', date: diaDoGasto() }); },
  recebi: () => { closePopover(); openQuick({ kind: 'in', date: diaDoGasto() }); },
  fatura: () => { closePopover(); openImport('pdf'); },
  mais: (el) => openPopover('userMenu', el, maisMenuHTML()),
  'nova-tarefa': () => { closePopover(); go('tarefas'); const n = $('#novaTxt'); if (n) n.focus(); },
  'repetir-renda': () => {
    const k = ui.month, de = lastIncomeMonth(k), snap = snapshot();
    data.rendas[k] = incomes(de).map((e) => ({ id: newId(), desc: e.desc, val: e.val, ...(e.cat ? { cat: e.cat } : {}), ...(e.conta ? { conta: e.conta } : {}) }));
    save(); renderAll(); undoToast(`Entrada de ${fmt(incomeTotal(k))} em ${monthName(k).toLowerCase()}`, snap);
  },
  'ag-dia': (el) => { irParaDia(el.dataset.d); focarDia(); },
  'ag-hoje': () => irParaDia(todayISO()),
  'ag-abrir': () => { ui.agAberta = !ui.agAberta; renderView(); const b = $('.ag-titulo'); if (b) b.focus({ preventScroll: true }); },
  'ag-mover': (el) => {
    const n = +el.dataset.n, d = diaSel();
    if (telaLarga() || ui.agAberta) { const k = shiftKey(ui.month, n); irParaDia(k === currentKey() ? todayISO() : `${k}-01`); } else irParaDia(somaDias(d, 7 * n));
    const b = $(`[data-act="ag-mover"][data-n="${n}"]`); if (b) b.focus({ preventScroll: true });
  },
  'dia-zero': (el) => { const d = el.dataset.d; data.diario = data.diario.includes(d) ? data.diario.filter((x) => x !== d) : data.diario.concat(d); save(); renderAll(); },
  'hab-toque': (el) => {
    const h = data.habitos.find((x) => x.id === idOf(el)), d = el.dataset.d;
    if (!h) return;
    if (h.auto) { if (!feitoNoDia(h, d)) openQuick({ kind: 'out', date: d }); return; }
    const v = num(h.log[d]);
    marcarHabito(h.id, d, v >= h.alvo ? 0 : v + 1);
    const b = $(`.hab[data-id="${h.id}"]`); if (b) b.focus({ preventScroll: true });
  }
});
Object.assign(FORMS, {
  'tarefa-dia': (f) => { const txt = str(f.txt.value); if (!txt || !porTarefa(txt, { data: diaSel() })) return; const n = $('.ag-nova input'); if (n) n.focus({ preventScroll: true }); }
});
