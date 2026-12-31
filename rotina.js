'use strict';
/* =====================================================================
   ROTINA — tarefas por área e hábitos com meta da semana.
   Guardado junto com as finanças: data.tarefas, data.areas, data.habitos.
   ===================================================================== */

/* ─── Tarefas ──────────────────────────────────────────────────────── */
const areas = () => data.areas || marca().areas;
const amanha = () => somaDias(todayISO(), 1);
const ordemTarefa = (a, b) => (a.data || '9999').localeCompare(b.data || '9999') || a.id - b.id;
const tarefasDeHoje = () => (temModulo('rotina') ? data.tarefas.filter((t) => !t.feita && t.data && t.data <= todayISO()).sort(ordemTarefa) : []);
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
  const h = todayISO(), bits = [];
  if (t.data && !t.feita) bits.push(t.data < h ? `<span class="atraso">atrasada, era ${esc(diaFalado(t.data))}</span>` : esc(diaFalado(t.data)));
  if (t.feita) bits.push(`feita ${esc(diaFalado(t.feita))}`);
  if (t.area && !opts.semArea) bits.push(esc(t.area));
  if (t.rep) bits.push(t.rep === 'semana' ? 'toda semana' : 'todo mês');
  return `<div class="tarefa ${t.feita ? 'feita' : ''}">
    <button class="quadro" data-act="tarefa-ok" data-id="${t.id}" aria-pressed="${!!t.feita}" aria-label="${t.feita ? 'Reabrir' : 'Concluir'}: ${esc(t.txt)}"><i>${icon('check')}</i></button>
    <button class="txt" data-act="tarefa-editar" data-id="${t.id}">${esc(t.txt)}${bits.length ? `<small>${bits.join(', ')}</small>` : ''}</button>
    ${!t.feita && t.data && t.data < h ? `<button class="btn btn-secondary btn-sm" data-act="tarefa-hoje" data-id="${t.id}">Pra hoje</button>` : ''}
  </div>`;
}
function novaTarefaHTML(curta) {
  const h = todayISO(), sel = nova.data;
  const dia = (v, l) => `<button type="button" class="chip" data-act="nova-dia" data-d="${v}" aria-pressed="${sel === v}">${l}</button>`;
  if (curta) return `<form class="nova-tarefa" data-form="tarefa-hoje" autocomplete="off" style="margin-top:12px"><input class="input" name="txt" maxlength="200" placeholder="Lembrar de…" aria-label="Nova tarefa para hoje"><button class="btn btn-primary" type="submit" aria-label="Adicionar tarefa">${icon('plus')}</button></form>`;
  return `<section class="card card-pad"><form class="nova-tarefa" data-form="tarefa" autocomplete="off">
      <input class="input" name="txt" id="novaTxt" maxlength="200" placeholder="O que você precisa lembrar?" aria-label="Nova tarefa" enterkeyhint="done"><button class="btn btn-primary" type="submit">Adicionar</button>
      <div class="opcoes">${dia(h, 'Hoje')}${dia(amanha(), 'Amanhã')}${dia('', 'Sem data')}<input class="input" type="date" name="data" value="${sel && sel !== h && sel !== amanha() ? sel : ''}" aria-label="Outra data" data-change="nova-data">
        <select class="input" name="area" aria-label="Área" data-change="nova-area"><option value="">Sem área</option>${areas().map((a) => `<option ${a === nova.area ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
        <select class="input" name="rep" aria-label="Repetir"><option value="">Uma vez só</option><option value="semana">Toda semana</option><option value="mes">Todo mês</option></select></div>
    </form></section>`;
}
function viewTarefas() {
  const h = todayISO(), abertas = data.tarefas.filter((t) => !t.feita).sort(ordemTarefa), feitas = data.tarefas.filter((t) => t.feita).sort((a, b) => b.feita.localeCompare(a.feita) || b.id - a.id);
  const modo = ui.tfModo || (ui.tfModo = LS.get('fin-tarefas') || 'dia');
  const seg = (v, l) => `<button type="button" data-act="tf-modo" data-value="${v}" aria-pressed="${modo === v}">${l}</button>`;
  const bloco = (titulo, l, cls = '', extra = '') => `<section class="bloco ${cls}"><h3>${titulo}<span>${l.length || ''}</span></h3>${l.map((t) => tarefaHTML(t, { semArea: modo === 'area' })).join('')}${extra}</section>`;
  let blocos = '';
  if (modo === 'area') {
    const nomes = areas().concat([...new Set(abertas.map((t) => t.area))].filter((a) => a && !areas().includes(a)));
    blocos = nomes.map((a) => { const l = abertas.filter((t) => t.area === a); return bloco(esc(a), l, '', l.length ? '' : '<p class="muted" style="padding:4px 0">Nada pendente</p>'); }).join('');
    const sem = abertas.filter((t) => !t.area); if (sem.length) blocos += bloco('Sem área', sem);
  } else {
    const fim = somaDias(h, 7), g = [['Atrasadas e hoje', abertas.filter((t) => t.data && t.data <= h), 'c2'], ['Próximos 7 dias', abertas.filter((t) => t.data > h && t.data <= fim), ''], ['Mais pra frente', abertas.filter((t) => t.data > fim), ''], ['Sem data', abertas.filter((t) => !t.data), '']];
    blocos = g.filter(([, l]) => l.length).map(([n, l, c]) => bloco(n, l, c)).join('');
  }
  if (!data.tarefas.length) blocos = `<section class="card empty"><h3>Tire da cabeça e ponha aqui</h3><p>Prova da faculdade, boleto, consulta, aquele e-mail. Escreva acima, escolha a área e o dia: o que for de hoje aparece na tela Hoje.</p></section>`;
  else if (!abertas.length) blocos = `<section class="bloco c3 bloco-pad"><div class="card-title">Tudo em dia</div><p style="margin-top:4px">Nenhuma tarefa pendente.</p></section>` + (modo === 'area' ? '' : '');
  return `${novaTarefaHTML()}
    ${data.tarefas.length ? `<div class="toolbar"><div class="seg" role="group" aria-label="Organizar tarefas">${seg('dia', 'Por dia')}${seg('area', 'Por área')}</div><span class="grow"></span><button class="link-btn" data-act="areas">Editar áreas</button></div>` : '<div style="height:var(--gap)"></div>'}
    <div class="quadros">${blocos}</div>
    ${feitas.length ? `<section class="bloco bloco-pad section"><button class="tx-toggle" style="font-size:16px" data-act="tf-feitas" aria-expanded="${!!ui.tfFeitas}">${icon('chev-r', 'i-sm')}Feitas (${feitas.length})</button>${ui.tfFeitas ? feitas.slice(0, 40).map((t) => tarefaHTML(t)).join('') : ''}</section>` : ''}`;
}
function criarTarefa(txt, o = {}) {
  data.tarefas.push({ id: newId(), txt: str(txt).slice(0, 200), area: o.area || '', data: isISO(o.data) ? o.data : '', feita: '', rep: o.data && o.rep ? o.rep : '' });
}
/** Próxima data de uma tarefa que se repete (sempre depois de hoje). */
function proximaData(iso, rep) {
  const h = todayISO(), dia = +iso.slice(8);
  let d = iso;
  for (let i = 0; i < 400 && (d <= h || d === iso); i++) {
    if (rep === 'semana') d = somaDias(d, 7);
    else { const k = shiftKey(d.slice(0, 7), 1); d = `${k}-${pad2(Math.min(dia, daysInKey(k)))}`; }
  }
  return d;
}
function concluirTarefa(id) {
  const t = data.tarefas.find((x) => x.id === id);
  if (!t) return;
  const snap = snapshot();
  if (t.feita) { t.feita = ''; save(); renderAll(); return; }
  t.feita = todayISO();
  let msg = 'Feito!';
  if (t.rep && t.data) { const prox = proximaData(t.data, t.rep); criarTarefa(t.txt, { area: t.area, data: prox, rep: t.rep }); t.rep = ''; msg = `Feito! A próxima ficou para ${fmtDateShort(prox)}.`; }
  save(); renderAll(); undoToast(msg, snap);
}
function editarTarefa(id) {
  const t = data.tarefas.find((x) => x.id === id);
  if (!t) return;
  const lista = areas().concat(t.area && !areas().includes(t.area) ? [t.area] : []);
  openModal({ id: 'tarefa', title: 'Editar tarefa', width: 460,
    body: `<form data-form="tarefa-editar" id="tarefaForm" data-id="${id}" autocomplete="off"><div class="field"><label for="tkTxt">Tarefa</label><input class="input" id="tkTxt" name="txt" maxlength="200" value="${esc(t.txt)}" autofocus></div>
      <div class="row-2 keep"><div class="field"><label for="tkData">Dia</label><input class="input" type="date" id="tkData" name="data" value="${t.data}"></div>
      <div class="field"><label for="tkArea">Área</label><select class="input" id="tkArea" name="area"><option value="">Sem área</option>${lista.map((a) => `<option ${a === t.area ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div></div>
      <div class="field"><label for="tkRep">Repetir</label><select class="input" id="tkRep" name="rep">${[['', 'Uma vez só'], ['semana', 'Toda semana'], ['mes', 'Todo mês']].map(([v, l]) => `<option value="${v}" ${t.rep === v ? 'selected' : ''}>${l}</option>`).join('')}</select><span class="hint">Para repetir, a tarefa precisa ter um dia.</span></div></form>`,
    foot: `<button type="button" class="btn btn-danger shrink" data-act="tarefa-apagar" data-id="${id}">Excluir</button><button type="submit" form="tarefaForm" class="btn btn-primary">Salvar</button>` });
}
function editarAreas() {
  openModal({ id: 'areas', title: 'Suas áreas', sub: 'Separe as tarefas do seu jeito: faculdade, carreira, casa…', width: 440,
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
function controleHTML(h, anot) {
  const d = todayISO(), v = feitoNoDia(h, d, anot);
  if (h.auto) return v ? `<span class="marcar" aria-pressed="true" style="background:var(--l4);color:var(--on-l4)">${icon('check', 'i-sm')}Hoje</span>` : `<button class="marcar" data-act="ir-dia">Anotar</button>`;
  if (h.alvo > 1) return `<span class="contador"><button data-act="hab-soma" data-id="${h.id}" data-n="-1" aria-label="Tirar um de ${esc(h.nome)}">${icon('menos')}</button><b>${v}/${h.alvo}</b><button data-act="hab-soma" data-id="${h.id}" data-n="1" aria-label="Somar um em ${esc(h.nome)}">${icon('plus')}</button></span>`;
  return `<button class="marcar" data-act="hab-dia" data-id="${h.id}" data-d="${d}" aria-pressed="${v > 0}">${v ? icon('check', 'i-sm') : ''}Hoje</button>`;
}
function statusHabito(h, n, seq) {
  const falta = h.vezes - n;
  if (falta <= 0) return `<small class="bateu">Meta da semana batida${seq > 1 ? `, ${seq} semanas seguidas` : ''}</small>`;
  return `<small>${n} de ${h.vezes} ${h.vezes === 1 ? 'dia' : 'dias'} nesta semana${seq > 1 ? `, ${seq} semanas seguidas até aqui` : ''}</small>`;
}
function habitoHTML(h, seg, anot) {
  const hoje = todayISO(), dias = semanaDe(seg), atual = seg === segundaDe(hoje), n = naSemana(h, seg, anot);
  const st = atual ? statusHabito(h, n, semanasSeguidas(h, anot)) : `<small class="${n >= h.vezes ? 'bateu' : ''}">${n} de ${h.vezes} na semana${n >= h.vezes ? ', meta batida' : ''}</small>`;
  const tij = dias.map((d, i) => {
    const v = feitoNoDia(h, d, anot), f = clamp(v / h.alvo, 0, 1), futuro = d > hoje;
    return `<button class="tijolo ${f >= 1 ? 'cheio' : f > 0 ? 'parcial' : ''} ${d === hoje ? 'hoje' : ''} ${futuro ? 'futuro' : ''}" style="--cheio:${f.toFixed(2)}" data-act="hab-dia" data-id="${h.id}" data-d="${d}" ${futuro || h.auto ? 'disabled' : ''} aria-pressed="${f >= 1}" aria-label="${esc(h.nome)}, ${DIAS_CURTOS[i]} ${fmtDateShort(d)}${h.alvo > 1 ? `: ${v} de ${h.alvo}` : f >= 1 ? ': feito' : ''}"><span>${DIAS_CURTOS[i]}</span>${h.alvo > 1 && v ? `<span>${v}</span>` : ''}</button>`;
  }).join('');
  return `<div class="habito"><button class="habito-nome" data-act="hab-editar" data-id="${h.id}">${esc(h.nome)}${st}</button>${atual ? controleHTML(h, anot) : '<span></span>'}<div class="tijolos">${tij}</div></div>`;
}
const HAB_GASTOS = { nome: 'Anotar os gastos', vezes: 7, auto: 'gastos' };
const sugestoesHab = () => [HAB_GASTOS].concat(marca().habitos).filter((s) => !data.habitos.some((h) => norm(h.nome) === norm(s.nome) || (s.auto && h.auto === s.auto)));
const metaFalada = (h) => `${h.alvo > 1 ? `${h.alvo} ${h.un || 'vezes'} ` : ''}${h.vezes === 7 ? (h.alvo > 1 ? 'por dia' : 'todo dia') : `${h.vezes}x por semana`}`;
function viewHabitos() {
  const hoje = todayISO(), seg = somaDias(segundaDe(hoje), 7 * (ui.semana || 0)), atual = !ui.semana, anot = diasAnotados();
  const sug = sugestoesHab();
  const sugHTML = sug.length ? `<div class="sugestoes">${sug.map((s) => `<button class="chip" data-act="hab-sugerido" data-nome="${esc(s.nome)}">${icon('plus', 'i-sm')}${esc(s.nome)}, ${esc(metaFalada({ alvo: 1, ...s }))}</button>`).join('')}</div>` : '';
  if (!data.habitos.length) {
    return `<section class="card empty"><h3>Escolha poucos e comece hoje</h3><p>Cada hábito tem uma meta por semana. Marcou o dia, o tijolo enche. Não precisa ser todo dia: exercício uma vez por semana também conta.</p>${sugHTML}<div class="actions" style="margin-top:18px"><button class="btn btn-primary" data-act="hab-todos">Começar com estes</button><button class="btn btn-secondary" data-act="hab-novo">Criar o meu</button></div></section>`;
  }
  const bateu = data.habitos.filter((h) => naSemana(h, seg, anot) >= h.vezes).length, tot = data.habitos.length;
  const manchete = atual
    ? (bateu === tot ? `Todas as metas da semana batidas` : bateu ? `${bateu} de ${tot} metas da semana batidas` : `A semana está aberta: ${plural(tot, 'meta', 'metas')} para bater`)
    : `${bateu} de ${tot} metas batidas`;
  const dias = semanaDe(seg);
  return `<h2 class="manchete">${manchete}<small>Semana de ${fmtDateShort(dias[0])} a ${fmtDateShort(dias[6])}</small></h2>
    <div class="toolbar" style="margin-top:0"><button class="btn btn-secondary btn-sm" data-act="semana" data-n="-1">${icon('chev-l', 'i-sm')}Semana anterior</button>${atual ? '' : `<button class="btn btn-secondary btn-sm" data-act="semana" data-n="0">Voltar para hoje</button>`}<span class="grow"></span><button class="btn btn-primary btn-sm" data-act="hab-novo">${icon('plus', 'i-sm')}Novo hábito</button></div>
    <div class="quadros">${data.habitos.map((h) => `<section class="bloco" style="padding-block:4px">${habitoHTML(h, seg, anot)}</section>`).join('')}</div>
    ${atual && sug.length ? `<div class="section-head"><div class="section-title">Ideias para somar</div></div><section class="bloco bloco-pad">${sugHTML}</section>` : ''}`;
}
function novoHabito(h) {
  data.habitos.push({ id: newId(), nome: str(h.nome).slice(0, 60), vezes: clamp(h.vezes || 7, 1, 7), alvo: Math.max(h.alvo || 1, 1), un: h.un || '', auto: h.auto || '', log: {} });
}
function abrirHabito(id) {
  const h = data.habitos.find((x) => x.id === id) || { nome: '', vezes: 3, alvo: 1, un: '' }, ed = !!h.id;
  openModal({ id: 'habito', title: ed ? 'Editar hábito' : 'Novo hábito', width: 460,
    body: `<form data-form="habito" id="habForm" data-id="${ed ? h.id : ''}" autocomplete="off"><div class="field"><label for="hbNome">O que você quer fazer</label><input class="input" id="hbNome" name="nome" maxlength="60" value="${esc(h.nome)}" placeholder="Ex.: ler um livro, treinar, meditar" ${ed ? '' : 'autofocus'}></div>
      <div class="field"><span class="label" id="hbV">Quantos dias por semana</span><div class="seg block" role="group" aria-labelledby="hbV">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button type="button" data-act="hab-vezes" data-v="${n}" aria-pressed="${h.vezes === n}" style="padding:0">${n}</button>`).join('')}</div><input type="hidden" name="vezes" value="${h.vezes}"></div>
      ${h.auto ? '<p class="hint">Este se marca sozinho nos dias em que você anota um gasto ou diz que não gastou.</p>' : `<div class="row-2 keep"><div class="field"><label for="hbAlvo">Quantas vezes no dia</label><input class="input" id="hbAlvo" name="alvo" type="number" inputmode="numeric" min="1" max="50" value="${h.alvo}"></div><div class="field"><label for="hbUn">Contando o quê <span class="opt">(opcional)</span></label><input class="input" id="hbUn" name="un" maxlength="20" value="${esc(h.un)}" placeholder="copos, páginas"></div></div>`}</form>`,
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

/* ─── Na tela Hoje ─────────────────────────────────────────────────── */
function rotinaHojeHTML() {
  const hoje = tarefasDeHoje(), anot = diasAnotados(), feitasHoje = data.tarefas.filter((t) => t.feita === todayISO()).length;
  const prox = data.tarefas.filter((t) => !t.feita && t.data > todayISO()).sort(ordemTarefa)[0];
  const tarefas = `<section class="card card-pad"><div class="card-head"><div><div class="card-title">Para hoje</div><div class="card-sub">${hoje.length ? plural(hoje.length, 'tarefa', 'tarefas') + (feitasHoje ? `, ${plural(feitasHoje, 'já feita', 'já feitas')}` : '') : feitasHoje ? 'Tudo feito por hoje' : 'Nada marcado para hoje'}${!hoje.length && prox ? `. Próxima: ${esc(prox.txt)}, ${esc(diaFalado(prox.data))}` : ''}</div></div><a class="link-btn" href="#tarefas" data-view="tarefas">Ver tarefas</a></div>
    ${hoje.slice(0, 5).map((t) => tarefaHTML(t)).join('')}${hoje.length > 5 ? `<p class="muted" style="padding:8px 0">e mais ${hoje.length - 5}</p>` : ''}${novaTarefaHTML(true)}</section>`;
  const seg = segundaDe(todayISO()), habs = data.habitos.filter((h) => !h.auto);
  const habitos = habs.length ? `<section class="card card-pad"><div class="card-head"><div><div class="card-title">Hábitos</div><div class="card-sub">${habs.filter((h) => cumpriu(h, todayISO(), anot)).length} de ${habs.length} feitos hoje</div></div><a class="link-btn" href="#habitos" data-view="habitos">Ver a semana</a></div>
      ${habs.slice(0, 6).map((h) => `<div class="habito" style="padding:10px 0"><span class="habito-nome" style="font-size:17px">${esc(h.nome)}${statusHabito(h, naSemana(h, seg, anot), 0)}</span>${controleHTML(h, anot)}</div>`).join('')}</section>`
    : `<section class="card card-pad"><div class="card-title">Hábitos</div><p class="card-sub" style="margin-bottom:16px">Água, exercício, leitura, estudo: cada um com uma meta por semana.</p><a class="btn btn-soft" href="#habitos" data-view="habitos" style="text-decoration:none">Escolher os meus</a></section>`;
  return `<div class="grid-2 section">${tarefas}${habitos}</div>`;
}

/* ─── Ligações com a página ────────────────────────────────────────── */
const focoNova = () => { const f = $('#novaTxt'); if (f) f.focus({ preventScroll: true }); };
/** Redesenha o campo de nova tarefa sem perder o que já foi digitado. */
function redesenharNova() { const f = $('#novaTxt'); if (!f) return; const txt = f.value, rep = f.form.rep.value; f.closest('section').outerHTML = novaTarefaHTML(); const n = $('#novaTxt'); n.value = txt; n.form.rep.value = rep; }
Object.assign(ACTIONS, {
  'tarefa-ok': (el) => concluirTarefa(idOf(el)),
  'tarefa-editar': (el) => editarTarefa(idOf(el)),
  'tarefa-hoje': (el) => { const t = data.tarefas.find((x) => x.id === idOf(el)); if (t) { t.data = todayISO(); save(); renderAll(); } },
  'tarefa-apagar': (el) => { const snap = snapshot(); data.tarefas = data.tarefas.filter((t) => t.id !== idOf(el)); save(); closeModal('tarefa'); renderAll(); undoToast('Tarefa excluída', snap); },
  'nova-dia': (el) => { nova.data = el.dataset.d; redesenharNova(); },
  'tf-modo': (el) => { ui.tfModo = el.dataset.value; LS.set('fin-tarefas', ui.tfModo); renderView(); },
  'tf-feitas': () => { ui.tfFeitas = !ui.tfFeitas; renderView(); },
  areas: () => editarAreas(),
  semana: (el) => { const n = +el.dataset.n; ui.semana = n ? Math.max((ui.semana || 0) + n, -60) : 0; renderView(); },
  'hab-novo': () => abrirHabito(),
  'hab-editar': (el) => abrirHabito(idOf(el)),
  'hab-dia': (el) => { const h = data.habitos.find((x) => x.id === idOf(el)); if (h) marcarHabito(h.id, el.dataset.d, cumpriu(h, el.dataset.d) ? 0 : h.alvo); },
  'hab-soma': (el) => { const h = data.habitos.find((x) => x.id === idOf(el)); if (h) marcarHabito(h.id, todayISO(), Math.max(num(h.log[todayISO()]) + +el.dataset.n, 0)); },
  'hab-vezes': (el) => { $$('[data-act="hab-vezes"]').forEach((b) => b.setAttribute('aria-pressed', String(b === el))); $('#habForm').vezes.value = el.dataset.v; },
  'hab-sugerido': (el) => { const s = sugestoesHab().find((x) => x.nome === el.dataset.nome); if (s) { novoHabito(s); save(); renderAll(); } },
  'hab-todos': () => { sugestoesHab().forEach(novoHabito); save(); renderAll(); },
  'hab-apagar': async (el) => { const h = data.habitos.find((x) => x.id === idOf(el)); if (!h) return; const ok = await confirmDialog({ title: `Excluir ${h.nome}?`, text: 'O histórico desse hábito some junto.', confirm: 'Excluir', danger: true }); if (!ok) return; const snap = snapshot(); data.habitos = data.habitos.filter((x) => x.id !== h.id); save(); closeModal('habito'); renderAll(); undoToast('Hábito excluído', snap); },
  'ir-dia': () => { ui.month = currentKey(); go('home'); const f = $('.dia-val input'); if (f) f.focus(); }
});
Object.assign(FORMS, {
  tarefa: (f) => { const txt = str(f.txt.value); if (!txt) { markInvalid(f.txt); return; } const rep = f.rep.value; criarTarefa(txt, { area: nova.area, data: nova.data || (rep ? todayISO() : ''), rep }); save(); renderAll(); focoNova(); },
  'tarefa-hoje': (f) => { const txt = str(f.txt.value); if (!txt) { markInvalid(f.txt); return; } criarTarefa(txt, { data: todayISO() }); save(); renderAll(); const n = $('[data-form="tarefa-hoje"] input'); if (n) n.focus({ preventScroll: true }); },
  'tarefa-editar': (f) => { const t = data.tarefas.find((x) => x.id === +f.dataset.id), txt = str(f.txt.value); if (!t) return; if (!txt) { markInvalid(f.txt); return; } t.txt = txt; t.data = isISO(f.data.value) ? f.data.value : ''; t.area = f.area.value; t.rep = t.data ? f.rep.value : ''; save(); closeModal('tarefa'); renderAll(); },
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
