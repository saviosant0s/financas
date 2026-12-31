'use strict';
/* =====================================================================
   ROTINA — tarefas por área e hábitos com meta da semana.
   Tarefa é uma coisa para fazer: título curto, dia, área e, se precisar,
   uma descrição curta. Texto comprido vai para o Arquivo e histórico de
   banco vai para O ano (historico.js).
   Guardado junto com as finanças: data.tarefas, data.areas, data.habitos, data.arquivo.
   ===================================================================== */

/* ─── Tarefas ──────────────────────────────────────────────────────── */
const TITULO_MAX = 100, NOTA_MAX = 200;
const areas = () => data.areas || marca().areas;
const amanha = () => somaDias(todayISO(), 1);
const ordemTarefa = (a, b) => (a.data || '9999').localeCompare(b.data || '9999') || a.id - b.id;
const tarefasDeHoje = () => (temModulo('rotina') ? data.tarefas.filter((t) => !t.feita && t.data && t.data <= todayISO() && !ehHist(t.txt)).sort(ordemTarefa) : []);
function diaFalado(iso) {
  const h = todayISO();
  if (iso === h) return 'hoje';
  if (iso === amanha()) return 'amanhã';
  if (iso === somaDias(h, -1)) return 'ontem';
  if (iso > h && iso <= somaDias(h, 6)) return ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][isoToDate(iso).getDay()];
  return fmtDateShort(iso);
}
let nova = { area: '', data: '' };    // escolhas do campo de nova tarefa
function tarefaHTML(t, opts = {}) {
  const h = todayISO(), atrasada = !t.feita && t.data && t.data < h;
  const lado = atrasada ? diaFalado(t.data) : [opts.dia && t.data && t.data !== h && !t.feita ? diaFalado(t.data) : '', opts.semArea || opts.dia ? '' : t.area].filter(Boolean).join(', ');
  return `<div class="tarefa ${t.feita ? 'feita' : ''}"><button class="quadro" data-act="tarefa-ok" data-id="${t.id}" aria-pressed="${!!t.feita}" aria-label="${t.feita ? 'Reabrir' : 'Concluir'}: ${esc(t.txt.slice(0, TITULO_MAX))}"><i>${icon('check')}</i></button>
    <button class="txt" data-act="tarefa-editar" data-id="${t.id}"><span class="corta">${esc(t.txt)}</span>${t.nota ? `<small class="corta">${esc(t.nota)}</small>` : ''}</button>${lado ? `<span class="lado ${atrasada ? 'atraso' : ''}">${esc(lado)}</span>` : '<span></span>'}</div>`;
}
/** Campo de nova tarefa. Dia, área e repetição aparecem quando a pessoa toca nele. */
function novaTarefaHTML(aberta) {
  const h = todayISO(), sel = nova.data;
  const dia = (v, l) => `<button type="button" class="chip" data-act="nova-dia" data-d="${v}" aria-pressed="${sel === v}">${l}</button>`;
  return `<form class="nova-tarefa ${aberta ? 'aberta' : ''}" data-form="tarefa" autocomplete="off">
      <input class="input" name="txt" id="novaTxt" placeholder="Nova tarefa" aria-label="Nova tarefa" enterkeyhint="done"><button class="btn btn-primary" type="submit">Pôr</button>
      <div class="opcoes">${dia('', 'Sem dia')}${dia(h, 'Hoje')}${dia(amanha(), 'Amanhã')}<input class="input" type="date" name="data" value="${sel && sel !== h && sel !== amanha() ? sel : ''}" aria-label="Outro dia" data-change="nova-data">
        <select class="input" name="area" aria-label="Área" data-change="nova-area"><option value="">Área</option>${areas().map((a) => `<option ${a === nova.area ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
        <select class="input" name="rep" aria-label="Repetir"><option value="">Não repete</option><option value="semana">Toda semana</option><option value="mes">Todo mês</option></select></div>
    </form>`;
}
function viewTarefas() {
  // Histórico de banco que ainda está aqui não é tarefa: aparece só na chamada para conferir
  const h = todayISO(), so = data.tarefas.filter((t) => !ehHist(t.txt)), abertas = so.filter((t) => !t.feita).sort(ordemTarefa), feitas = so.filter((t) => t.feita).sort((a, b) => b.feita.localeCompare(a.feita) || b.id - a.id);
  const longas = abertas.filter((t) => t.txt.length > TITULO_MAX), chamadas = `${chamadaHistHTML() || (longas.length ? `<button class="chamada c1" data-act="tf-longas"><span>${longas.length === 1 ? 'Um texto comprido está nas tarefas' : `${longas.length} textos compridos estão nas tarefas`}<small>Encurte ou mande para o Arquivo</small></span>${icon('chev-r')}</button>` : '')}`;
  if (!data.tarefas.length && !data.arquivo.length) return `${novaTarefaHTML()}<section class="empty"><h3>O que você não pode esquecer?</h3><p>Escreva ali em cima. Se puser um dia, a tarefa aparece na agenda.</p></section>`;
  const modo = ui.tfModo || (ui.tfModo = LS.get('fin-tarefas') || 'dia');
  const seg = (v, l) => `<button type="button" data-act="tf-modo" data-value="${v}" aria-pressed="${modo === v}">${l}</button>`;
  const grupo = (titulo, l, opts) => (l.length ? `<section><div class="section-head"><h2 class="section-title">${titulo}</h2><span class="lado">${l.length}</span></div>${l.map((t) => tarefaHTML(t, opts)).join('')}</section>` : '');
  let grupos;
  if (modo === 'area') {
    const nomes = areas().concat([...new Set(abertas.map((t) => t.area))].filter((a) => a && !areas().includes(a)));
    grupos = nomes.map((a) => grupo(esc(a), abertas.filter((t) => t.area === a), { dia: true })).join('') + grupo('Sem área', abertas.filter((t) => !t.area), { dia: true });
  } else {
    const fim = somaDias(h, 7);
    grupos = [['Hoje', (t) => t.data && t.data <= h], ['Próximos dias', (t) => t.data > h && t.data <= fim, { dia: true }], ['Depois', (t) => t.data > fim, { dia: true }], ['Sem dia', (t) => !t.data]].map(([n, f, o]) => grupo(n, abertas.filter(f), o)).join('');
  }
  const verFeitas = ui.tfMais || 40;
  return `${novaTarefaHTML()}${chamadas}
    <div class="toolbar"><div class="seg" role="group" aria-label="Organizar tarefas">${seg('dia', 'Por dia')}${seg('area', 'Por área')}</div><span class="grow"></span>${modo === 'area' ? '<button class="link-btn" data-act="areas">Mudar áreas</button>' : ''}</div>
    ${grupos || '<section class="empty"><h3>Tudo feito</h3></section>'}
    ${feitas.length ? `<div class="section"><button class="tx-toggle" data-act="tf-feitas" aria-expanded="${!!ui.tfFeitas}">${icon('chev-r', 'i-sm')}Feitas</button>${ui.tfFeitas ? `${feitas.slice(0, verFeitas).map((t) => tarefaHTML(t)).join('')}${feitas.length > verFeitas ? `<button class="link-btn" data-act="tf-mais">Ver mais ${Math.min(feitas.length - verFeitas, 100)}</button>` : ''}` : ''}</div>` : ''}
    ${data.arquivo.length ? `<div class="section arquivo"><button class="tx-toggle" data-act="tf-arquivo" aria-expanded="${!!ui.tfArquivo}">${icon('chev-r', 'i-sm')}Arquivo<span class="lado">${data.arquivo.length}</span></button>${ui.tfArquivo ? data.arquivo.slice().reverse().map((a) => `<button class="linha" data-act="arq-ver" data-id="${esc(a.id)}"><span class="nome">${esc(a.txt)}</span></button>`).join('') : ''}</div>` : ''}`;
}
function criarTarefa(txt, o = {}) {
  const t = { id: newId(), txt: str(txt).slice(0, 200), area: o.area || '', data: isISO(o.data) ? o.data : '', feita: '', rep: o.data && o.rep ? o.rep : '' };
  if (str(o.nota)) t.nota = str(o.nota).slice(0, NOTA_MAX);
  if (t.rep === 'mes') t.dia = o.dia || +t.data.slice(8);
  data.tarefas.push(t);
  return t;
}
/** O que foi escrito no campo de nova tarefa. Histórico e texto comprido não viram tarefa sem a pessoa ver. Devolve true se criou. */
function porTarefa(txt, o = {}) {
  if (ehHist(txt)) { openRevisao([{ txt }]); return false; }
  if (txt.length > TITULO_MAX) { editarTarefa(null, { ...partirTexto(txt), area: o.area || '', data: o.data || '', rep: o.rep || '' }); return false; }
  criarTarefa(txt, o);
  save(); renderAll();
  return true;
}
/** Texto comprido em título e descrição: corta na primeira frase ou, se ela for longa, na última palavra que cabe. */
function partirTexto(txt) {
  const s = str(txt), f = /^.{8,}?(?:[.!?](?=\s)|:(?=\s)|\s[-–—](?=\s)|;)/.exec(s), t = f && f[0].length <= TITULO_MAX ? f[0] : s.slice(0, TITULO_MAX).replace(/\s+\S*$/, '');
  return { txt: t.replace(/[\s.:;–—-]+$/, ''), nota: s.slice(t.length).trim() };
}
/** Tira das tarefas e guarda o texto inteiro no Arquivo. */
function arquivarTarefas(ids) {
  const sai = new Set(ids);
  data.tarefas.filter((t) => sai.has(t.id)).forEach((t) => data.arquivo.push({ id: novoId('ar'), txt: [t.txt, t.nota].filter(Boolean).join('\n'), em: todayISO() }));
  data.tarefas = data.tarefas.filter((t) => !sai.has(t.id));
}
/** Próxima data de uma tarefa que se repete (sempre depois de hoje). */
function proximaData(iso, rep, dia = +iso.slice(8)) {
  const h = todayISO();
  let d = iso;
  for (let i = 0; i < 400 && (d <= h || d === iso); i++) {
    if (rep === 'semana') d = somaDias(d, 7);
    else { const k = shiftKey(d.slice(0, 7), 1); d = `${k}-${pad2(Math.min(dia, daysInKey(k)))}`; }
  }
  return d;
}
/** Feita hoje. A que se repete deixa a próxima pronta e a devolve. */
function marcarFeita(t) {
  t.feita = todayISO();
  if (!t.rep || !t.data) return null;
  const p = criarTarefa(t.txt, { nota: t.nota, area: t.area, data: proximaData(t.data, t.rep, t.dia), rep: t.rep, dia: t.dia });
  t.prox = p.id; t.rep = ''; delete t.dia;
  return p;
}
function concluirTarefa(id) {
  const t = data.tarefas.find((x) => x.id === id);
  if (!t) return;
  const snap = snapshot();
  if (t.feita) {
    t.feita = '';
    // Reabriu uma que se repete: a próxima, que nasceu quando esta foi feita, volta a ser esta
    const p = t.prox && data.tarefas.find((x) => x.id === t.prox && !x.feita);
    if (p) { t.rep = p.rep; if (p.dia) t.dia = p.dia; data.tarefas = data.tarefas.filter((x) => x !== p); }
    delete t.prox;
    save(); renderAll(); return;
  }
  const prox = marcarFeita(t);
  save(); renderAll(); undoToast(prox ? `Feito! A próxima ficou para ${fmtDateShort(prox.data)}.` : 'Feito!', snap);
}
/** Abre uma tarefa para mudar ou, com rascunho, um texto comprido que ainda não virou tarefa. */
function editarTarefa(id, rascunho) {
  const t = rascunho || data.tarefas.find((x) => x.id === id);
  if (!t) return;
  const lista = areas().concat(t.area && !areas().includes(t.area) ? [t.area] : []), v = !rascunho && t.txt.length > TITULO_MAX && !t.nota ? { ...t, ...partirTexto(t.txt) } : t;
  openModal({ id: 'tarefa', title: rascunho ? 'Nova tarefa' : 'Editar tarefa', width: 460,
    body: `<form data-form="tarefa-editar" id="tarefaForm" data-id="${rascunho ? '' : id}" autocomplete="off">${rascunho || v !== t ? '<p class="hint" style="margin:0 0 14px">Texto comprido. Deixe no título só o que é para fazer.</p>' : ''}<div class="field"><label for="tkTxt">Tarefa</label><input class="input" id="tkTxt" name="txt" maxlength="${TITULO_MAX}" value="${esc(v.txt)}" ${rascunho ? '' : 'autofocus'}></div>
      <div class="field"><label for="tkNota">Descrição <span class="opt">(opcional)</span></label><textarea class="input" id="tkNota" name="nota" rows="${v.nota && v.nota.length > 60 ? 4 : 2}">${esc(v.nota || '')}</textarea></div>
      <div class="row-2 keep"><div class="field"><label for="tkData">Dia</label><input class="input" type="date" id="tkData" name="data" value="${t.data}"></div>
      <div class="field"><label for="tkArea">Área</label><select class="input" id="tkArea" name="area"><option value="">Sem área</option>${lista.map((a) => `<option ${a === t.area ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div></div>
      <div class="field"><label for="tkRep">Repetir</label><select class="input" id="tkRep" name="rep">${[['', 'Uma vez só'], ['semana', 'Toda semana'], ['mes', 'Todo mês']].map(([x, l]) => `<option value="${x}" ${t.rep === x ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <button type="button" class="link-btn" data-act="tarefa-arquivar" data-id="${rascunho ? '' : id}">Não é tarefa, guardar no Arquivo</button></form>`,
    foot: `${rascunho ? '<button type="button" class="btn btn-ghost" data-close>Cancelar</button>' : `<button type="button" class="btn btn-danger shrink" data-act="tarefa-apagar" data-id="${id}">Excluir</button>`}<button type="submit" form="tarefaForm" class="btn btn-primary">Salvar</button>` });
}
function longasHTML() {
  const l = data.tarefas.filter((t) => !t.feita && t.txt.length > TITULO_MAX && !ehHist(t.txt));
  return `<p class="hint">O Arquivo guarda o texto inteiro, no fim da tela de tarefas.</p>${l.map((t) => `<section class="rev"><p class="rev-texto">${esc(t.txt)}</p><div class="hist-pe"><button type="button" class="btn btn-secondary btn-sm" data-act="longa-arquivar" data-id="${t.id}">Arquivar</button><button type="button" class="btn btn-secondary btn-sm" data-act="tarefa-editar" data-id="${t.id}">É tarefa, encurtar</button></div></section>`).join('')}${l.length > 1 ? '<button type="button" class="btn btn-primary btn-block" data-act="longa-arquivar" data-id="todas">Arquivar todos</button>' : ''}`;
}
/** Depois de resolver um texto comprido, a lista encolhe; sem nenhum, fecha. */
function pintarLongas() { const el = $('[data-longas]'); if (!el) return; if (data.tarefas.some((t) => !t.feita && t.txt.length > TITULO_MAX && !ehHist(t.txt))) el.innerHTML = longasHTML(); else closeModal('longas'); }
function openArquivo(id) {
  const a = data.arquivo.find((x) => x.id === id);
  if (!a) return;
  openModal({ id: 'arquivo', title: 'Arquivo', sub: a.em ? `Guardado ${esc(fmtDay(a.em).toLowerCase())}` : '', width: 480, body: `<p class="rev-texto inteiro">${esc(a.txt)}</p>`,
    foot: `<button type="button" class="btn btn-danger shrink" data-act="arq-apagar" data-id="${esc(id)}">Excluir</button><button type="button" class="btn btn-secondary" data-act="arq-voltar" data-id="${esc(id)}">Virar tarefa</button>` });
}
function editarAreas() {
  openModal({ id: 'areas', title: 'Suas áreas', width: 440,
    body: `<form data-form="areas" id="areasForm" autocomplete="off"><div class="field"><label for="arTxt">Uma por linha</label><textarea class="input" id="arTxt" name="txt" rows="7">${esc(areas().join('\n'))}</textarea></div></form>`,
    foot: `<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" form="areasForm" class="btn btn-primary">Salvar</button>` });
}

/* ─── Hábitos ──────────────────────────────────────────────────────── */
/** Quanto foi feito no dia. O hábito "anotar os gastos" se marca sozinho. */
const feitoNoDia = (h, d, anot) => (h.auto === 'gastos' ? ((anot || diasAnotados()).has(d) ? 1 : 0) : num(h.log[d]));
const cumpriu = (h, d, anot) => feitoNoDia(h, d, anot) >= h.alvo;
const naSemana = (h, seg, anot) => semanaDe(seg).filter((d) => cumpriu(h, d, anot)).length;
/** Semanas seguidas batendo a meta (a semana de agora só conta se já bateu). */
function semanasSeguidas(h, anot) {
  let s = segundaDe(todayISO()), n = 0;
  if (naSemana(h, s, anot) >= h.vezes) n++;
  for (let i = 0; i < 60; i++) { s = somaDias(s, -7); if (naSemana(h, s, anot) >= h.vezes) n++; else break; }
  return n;
}
function habitoHTML(h, seg, anot) {
  const hoje = todayISO(), dias = semanaDe(seg), atual = seg === segundaDe(hoje), n = naSemana(h, seg, anot), v = feitoNoDia(h, hoje, anot);
  const seq = atual ? semanasSeguidas(h, anot) : 0;
  const lado = n >= h.vezes ? `<span class="lado bateu">${icon('check', 'i-sm')}${seq > 1 ? `${seq} semanas` : 'Feito'}</span>` : `<span class="lado">${n} de ${h.vezes}</span>`;
  const conta = atual && h.alvo > 1 ? `<span class="contador"><button data-act="hab-soma" data-id="${h.id}" data-n="-1" aria-label="Tirar um de ${esc(h.nome)}">${icon('menos', 'i-sm')}</button><b>${v}/${h.alvo}${h.un ? `<small>${esc(h.un)}</small>` : ''}</b><button data-act="hab-soma" data-id="${h.id}" data-n="1" aria-label="Somar um em ${esc(h.nome)}">${icon('plus', 'i-sm')}</button></span>` : '';
  const tij = dias.map((d, i) => {
    const x = feitoNoDia(h, d, anot), f = clamp(x / h.alvo, 0, 1), futuro = d > hoje;
    return `<button class="tijolo ${f >= 1 ? 'cheio' : f > 0 ? 'parcial' : ''} ${d === hoje ? 'hoje' : ''} ${futuro ? 'futuro' : ''}" style="--cheio:${f.toFixed(2)}" data-act="hab-dia" data-id="${h.id}" data-d="${d}" ${futuro || h.auto ? 'disabled' : ''} aria-pressed="${f >= 1}" aria-label="${esc(h.nome)}, ${DIAS_CURTOS[i]} ${fmtDateShort(d)}${h.alvo > 1 ? `: ${x} de ${h.alvo}` : f >= 1 ? ': feito' : ''}"><span>${DIAS_CURTOS[i]}</span></button>`;
  }).join('');
  return `<div class="habito"><div class="habito-topo"><button class="habito-nome" data-act="hab-editar" data-id="${h.id}">${esc(h.nome)}</button>${conta}${lado}</div><div class="tijolos">${tij}</div></div>`;
}
const HAB_GASTOS = { nome: 'Anotar os gastos', vezes: 7, auto: 'gastos' };
const sugestoesHab = () => [HAB_GASTOS].concat(marca().habitos).filter((s) => !data.habitos.some((h) => norm(h.nome) === norm(s.nome) || (s.auto && h.auto === s.auto)));
const metaFalada = (h) => (h.vezes === 7 ? 'todo dia' : `${h.vezes}x por semana`);
const sugestaoHTML = (s) => `<button class="chip" data-act="hab-sugerido" data-nome="${esc(s.nome)}">${icon('plus', 'i-sm')}${esc(s.nome)}, ${metaFalada(s)}</button>`;
function viewHabitos() {
  const hoje = todayISO(), seg = somaDias(segundaDe(hoje), 7 * (ui.semana || 0)), atual = !ui.semana, anot = diasAnotados(), sug = sugestoesHab();
  if (!data.habitos.length) {
    return `<section class="empty"><h3>Escolha um hábito para começar</h3><p>Fez no dia, toque no bloco e ele enche.</p><div class="chips">${sug.map(sugestaoHTML).join('')}<button class="chip" data-act="hab-novo">Outro</button></div></section>`;
  }
  const dias = semanaDe(seg);
  return `<div class="toolbar" style="margin-top:0"><h2 class="section-title">${atual ? 'Esta semana' : `${fmtDateShort(dias[0])} a ${fmtDateShort(dias[6])}`}</h2><span class="grow"></span>
      <button class="icon-btn" data-act="semana" data-n="-1" aria-label="Semana anterior">${icon('chev-l')}</button><button class="icon-btn" data-act="semana" data-n="1" aria-label="Próxima semana" ${atual ? 'disabled style="opacity:.35"' : ''}>${icon('chev-r')}</button></div>
    ${data.habitos.map((h) => habitoHTML(h, seg, anot)).join('')}
    <button class="btn btn-secondary btn-block" style="margin-top:18px" data-act="hab-novo">Novo hábito</button>`;
}
function novoHabito(h) {
  data.habitos.push({ id: newId(), nome: str(h.nome).slice(0, 60), vezes: clamp(h.vezes || 7, 1, 7), alvo: Math.max(h.alvo || 1, 1), un: h.un || '', auto: h.auto || '', log: {} });
}
function abrirHabito(id) {
  const h = data.habitos.find((x) => x.id === id) || { nome: '', vezes: 3, alvo: 1, un: '' }, ed = !!h.id;
  openModal({ id: 'habito', title: ed ? 'Editar hábito' : 'Novo hábito', width: 460,
    body: `${ed ? '' : `<div class="chips" style="margin-bottom:18px">${sugestoesHab().map(sugestaoHTML).join('')}</div>`}<form data-form="habito" id="habForm" data-id="${ed ? h.id : ''}" autocomplete="off"><div class="field"><label for="hbNome">Hábito</label><input class="input" id="hbNome" name="nome" maxlength="60" value="${esc(h.nome)}" placeholder="Ex.: ler, treinar" ${ed ? '' : 'autofocus'}></div>
      <div class="field"><span class="label" id="hbV">Dias por semana</span><div class="seg block" role="group" aria-labelledby="hbV">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button type="button" data-act="hab-vezes" data-v="${n}" aria-pressed="${h.vezes === n}" style="padding:0">${n}</button>`).join('')}</div><input type="hidden" name="vezes" value="${h.vezes}"></div>
      ${h.auto ? '<p class="hint">Este se marca sozinho quando você anota um gasto.</p>' : `<div class="row-2 keep"><div class="field"><label for="hbAlvo">Vezes no dia</label><input class="input" id="hbAlvo" name="alvo" type="number" inputmode="numeric" min="1" max="50" value="${h.alvo}"></div><div class="field"><label for="hbUn">Unidade <span class="opt">(opcional)</span></label><input class="input" id="hbUn" name="un" maxlength="20" value="${esc(h.un)}" placeholder="copos"></div></div>`}</form>`,
    foot: `${ed ? `<button type="button" class="btn btn-danger shrink" data-act="hab-apagar" data-id="${h.id}">Excluir</button>` : '<button type="button" class="btn btn-ghost" data-close>Cancelar</button>'}<button type="submit" form="habForm" class="btn btn-primary">Salvar</button>` });
}
function marcarHabito(id, d, n) {
  const h = data.habitos.find((x) => x.id === id);
  if (!h || h.auto || d > todayISO()) return;
  const antes = naSemana(h, segundaDe(d));
  if (n > 0) h.log[d] = Math.min(n, 99); else delete h.log[d];
  save(); renderAll();
  if (antes < h.vezes && naSemana(h, segundaDe(d)) >= h.vezes) { toast(`Meta da semana batida: ${h.nome}`); confetti(); }
}

/* ─── Ligações com a página ────────────────────────────────────────── */
const focoNova = () => { const f = $('#novaTxt'); if (f) f.focus({ preventScroll: true }); };
/** Redesenha o campo de nova tarefa sem perder o que já foi digitado. */
/* Os botões de dia e área ficam abertos depois do toque: se fechassem, a lista subiria bem na hora do próximo toque. */
document.addEventListener('focusin', (e) => { if (e.target.id === 'novaTxt') e.target.form.classList.add('aberta'); });
const limparNova = () => { $$('#novaTxt, .ag-nova input').forEach((i) => { i.value = ''; }); };
function redesenharNova() { const f = $('#novaTxt'); if (!f) return; const txt = f.value, rep = f.form.rep.value; f.form.outerHTML = novaTarefaHTML(true); const n = $('#novaTxt'); n.value = txt; n.form.rep.value = rep; }
Object.assign(ACTIONS, {
  'tarefa-ok': (el) => concluirTarefa(idOf(el)),
  'tarefa-editar': (el) => editarTarefa(idOf(el)),
  'tarefa-apagar': (el) => { const snap = snapshot(); data.tarefas = data.tarefas.filter((t) => t.id !== idOf(el)); save(); closeModal('tarefa'); renderAll(); undoToast('Tarefa excluída', snap); },
  'nova-dia': (el) => { nova.data = el.dataset.d; redesenharNova(); },
  'tf-modo': (el) => { ui.tfModo = el.dataset.value; LS.set('fin-tarefas', ui.tfModo); renderView(); },
  'tf-feitas': () => { ui.tfFeitas = !ui.tfFeitas; renderView(); },
  'tf-mais': () => { ui.tfMais = (ui.tfMais || 40) + 100; renderView(); },
  'tf-arquivo': () => { ui.tfArquivo = !ui.tfArquivo; renderView(); },
  'tf-longas': () => openModal({ id: 'longas', title: 'Textos compridos', width: 480, body: `<div data-longas>${longasHTML()}</div>` }),
  'longa-arquivar': (el) => {
    const snap = snapshot(), ids = el.dataset.id === 'todas' ? data.tarefas.filter((t) => !t.feita && t.txt.length > TITULO_MAX && !ehHist(t.txt)).map((t) => t.id) : [idOf(el)];
    arquivarTarefas(ids); save(); renderAll(); pintarLongas(); undoToast(ids.length === 1 ? 'Foi para o Arquivo' : `${ids.length} foram para o Arquivo`, snap);
  },
  'tarefa-arquivar': (el) => {
    const snap = snapshot(), f = $('#tarefaForm');
    if (f.dataset.arquivo) { closeModal('tarefa'); return; }      // já está lá
    if (el.dataset.id) arquivarTarefas([idOf(el)]); else data.arquivo.push({ id: novoId('ar'), txt: [f.txt.value, f.nota.value].map((x) => x.trim()).filter(Boolean).join('\n'), em: todayISO() });
    save(); closeModal('tarefa'); renderAll(); pintarLongas(); limparNova(); undoToast('Foi para o Arquivo', snap);
  },
  'arq-ver': (el) => openArquivo(el.dataset.id),
  'arq-apagar': (el) => { const snap = snapshot(); data.arquivo = data.arquivo.filter((a) => a.id !== el.dataset.id); save(); closeModal('arquivo'); renderAll(); undoToast('Excluído do Arquivo', snap); },
  'arq-voltar': (el) => { const a = data.arquivo.find((x) => x.id === el.dataset.id); if (!a) return; closeModal('arquivo'); editarTarefa(null, { ...(a.txt.length > TITULO_MAX || a.txt.includes('\n') ? partirTexto(a.txt.replace(/\n+/, '. ').replace(/\.\. /, '. ')) : { txt: a.txt, nota: '' }), area: '', data: '', rep: '' }); $('#tarefaForm').dataset.arquivo = a.id; },
  areas: () => editarAreas(),
  semana: (el) => { const n = +el.dataset.n; ui.semana = clamp((ui.semana || 0) + n, -60, 0); renderView(); },
  'hab-novo': () => abrirHabito(),
  'hab-editar': (el) => abrirHabito(idOf(el)),
  'hab-dia': (el) => { const h = data.habitos.find((x) => x.id === idOf(el)); if (h) marcarHabito(h.id, el.dataset.d, cumpriu(h, el.dataset.d) ? 0 : h.alvo); },
  'hab-soma': (el) => { const h = data.habitos.find((x) => x.id === idOf(el)); if (h) marcarHabito(h.id, todayISO(), Math.max(num(h.log[todayISO()]) + +el.dataset.n, 0)); },
  'hab-vezes': (el) => { $$('[data-act="hab-vezes"]').forEach((b) => b.setAttribute('aria-pressed', String(b === el))); $('#habForm').vezes.value = el.dataset.v; },
  'hab-sugerido': (el) => { const s = sugestoesHab().find((x) => x.nome === el.dataset.nome); if (s) { novoHabito(s); save(); closeModal('habito'); renderAll(); } },
  'hab-apagar': async (el) => { const h = data.habitos.find((x) => x.id === idOf(el)); if (!h) return; const ok = await confirmDialog({ title: `Excluir ${h.nome}?`, text: 'O histórico desse hábito some junto.', confirm: 'Excluir', danger: true }); if (!ok) return; const snap = snapshot(); data.habitos = data.habitos.filter((x) => x.id !== h.id); save(); closeModal('habito'); renderAll(); undoToast('Hábito excluído', snap); }
});
Object.assign(FORMS, {
  tarefa: (f) => { const txt = str(f.txt.value); if (!txt) { markInvalid(f.txt); return; } const rep = f.rep.value; if (porTarefa(txt, { area: nova.area, data: nova.data || (rep ? todayISO() : ''), rep })) focoNova(); },
  'tarefa-editar': (f) => {
    const novo = !f.dataset.id, t = novo ? null : data.tarefas.find((x) => x.id === +f.dataset.id), txt = str(f.txt.value), nota = str(f.nota.value.replace(/\s+/g, ' ')), dia = isISO(f.data.value) ? f.data.value : '';
    if (!novo && !t) return;
    if (!txt) { markInvalid(f.txt); return; }
    if (nota.length > NOTA_MAX) { markInvalid(f.nota, `Passou ${nota.length - NOTA_MAX} letras de ${NOTA_MAX}. Encurte ou guarde no Arquivo`); return; }
    if (novo) { criarTarefa(txt, { nota, area: f.area.value, data: dia || (f.rep.value ? todayISO() : ''), rep: f.rep.value }); if (f.dataset.arquivo) data.arquivo = data.arquivo.filter((a) => a.id !== f.dataset.arquivo); }
    else {
      const d0 = t.data;
      t.txt = txt; t.data = dia; t.area = f.area.value; t.rep = t.data ? f.rep.value : '';
      if (nota) t.nota = nota; else delete t.nota;
      if (t.rep !== 'mes') delete t.dia; else if (!t.dia || t.data !== d0) t.dia = +t.data.slice(8);
    }
    save(); closeModal('tarefa'); renderAll(); pintarLongas(); if (novo) limparNova();
  },
  areas: (f) => {
    const l = [...new Set(f.txt.value.split('\n').map(str).filter(Boolean))].slice(0, 20);
    data.areas = l.length ? l : null; if (!areas().includes(nova.area)) nova.area = '';
    save(); closeModal('areas'); renderAll();
  },
  habito: (f) => {
    const nome = str(f.nome.value); if (!nome) { markInvalid(f.nome, 'Dê um nome para o hábito'); return; }
    const d = { nome, vezes: +f.vezes.value, alvo: f.alvo ? clamp(Math.round(num(f.alvo.value)) || 1, 1, 50) : 1, un: f.un ? str(f.un.value) : '' };
    const h = data.habitos.find((x) => x.id === +f.dataset.id);
    if (h) Object.assign(h, d); else novoHabito(d);
    save(); closeModal('habito'); renderAll();
  }
});
Object.assign(CHANGES, {
  'nova-data': (el) => { nova.data = isISO(el.value) ? el.value : ''; redesenharNova(); },
  'nova-area': (el) => { nova.area = el.value; }
});
