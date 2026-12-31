'use strict';
/* =====================================================================
   COFRINHOS — cada um é uma conta do tipo "invest": tem nome, movimentos
   e, se a pessoa quiser, uma meta (quanto e até quando).
   O saldo é sempre a soma dos movimentos. O que já havia antes do
   histórico é o primeiro deles, o "Saldo inicial".
   Com "inv", a mesma conta é um investimento (investir.js).
   ===================================================================== */
const guardados = () => data.contas.filter((c) => c.tipo === 'invest');
const cofrinhos = () => guardados().filter((c) => !c.inv);
/** Quanto foi guardado ou investido no mês, menos o que voltou (só o que a pessoa disse que sai da sobra). */
const guardadoNoMes = (k) => { const id = new Set(guardados().map((c) => c.id)); return round2(sum(data.transf.filter((t) => t.cof && (t.date || '').slice(0, 7) === k), (t) => (id.has(t.para) ? t.val : 0) - (id.has(t.de) ? t.val : 0))); };

/* ─── Meta do cofrinho ─────────────────────────────────────────────── */
/** Quanto falta e quanto guardar por mês, contando este. Sem prazo, só quanto falta. */
function metaDoCofre(c, tem = contaSaldo(c).val) {
  if (!c.meta) return null;
  const { val, prazo } = c.meta, falta = Math.max(round2(val - tem), 0), n = prazo ? monthsBetween(currentKey(), prazo) + 1 : 0;
  return { val, prazo, falta, pct: clamp((tem / val) * 100, 0, 100), venceu: !!prazo && n <= 0 && falta > 0, meses: Math.max(n, 0), porMes: falta && n > 0 ? round2(falta / n) : 0 };
}
function metaDoCofreFalada(m) {
  if (!m.falta) return '<b>Você chegou lá</b>';
  if (m.venceu) return `<span class="neg">O prazo passou, faltam <b>${money(m.falta)}</b></span>`;
  return `Faltam <b>${money(m.falta)}</b>${m.porMes ? `, <b>${money(m.porMes)}</b> por mês até ${esc(monthShortLabel(m.prazo).toLowerCase())}` : ''}`;
}
const barraMeta = (m) => `<span class="bar" role="img" aria-label="${fmtPct(m.pct)} da meta"><span class="bar-fill good" style="width:${m.pct.toFixed(1)}%"></span></span>`;

/* ─── Lista ────────────────────────────────────────────────────────── */
function cofrinhosHTML() {
  return cofrinhos().map((c) => {
    const v = contaSaldo(c).val, m = metaDoCofre(c, v);
    return `<div class="cofre"><button class="cofre-nome" data-act="cofre-ver" data-id="${esc(c.id)}"><span>${esc(c.nome)}</span><b>${money(v)}</b>${m ? `${barraMeta(m)}<small>${metaDoCofreFalada(m)}</small>` : ''}</button><button class="btn btn-secondary btn-sm" data-act="cofre-mov" data-id="${esc(c.id)}" aria-label="Guardar em ${esc(c.nome)}">Guardar</button></div>`;
  }).join('');
}

/* ─── Um cofrinho (ou investimento) ────────────────────────────────── */
function cofreCorpoHTML(c) {
  if (c.inv) return investCorpoHTML(c);
  const s = contaSaldo(c), m = metaDoCofre(c, s.val);
  return `<div class="abre"><div class="lbl">Guardado${s.banco ? ', segundo o banco' : ''}</div><div class="num ${s.val < 0 ? 'neg' : ''}">${money(s.val)}</div>
      ${m ? `${barraMeta(m)}<p class="cofre-meta">${metaDoCofreFalada(m)}<br>Meta de ${money(m.val)}</p>` : ''}</div>
    ${graficoHTML(`cofre-${c.id}`, { pts: saldoNoTempo(c), degrau: true })}
    ${historicoHTML(c, linhasMov(c), 'Nenhum movimento ainda. Toque em Guardar para começar.')}
    ${s.banco ? '' : `<button class="link-btn" data-act="acertar-saldo" data-id="${esc(c.id)}">Acertar o saldo</button>`}`;
}
function cofrePeHTML(c) {
  const at = `data-id="${esc(c.id)}"`, b = (t, l, cls) => `<button type="button" class="btn ${cls}" data-act="cofre-mov" ${at} ${t}>${l}</button>`;
  return `<button type="button" class="btn btn-ghost" data-act="cofre-edit" ${at}>Editar</button>${b('data-tirar="1"', c.inv ? 'Resgatar' : 'Tirar', 'btn-secondary')}${b('', c.inv ? 'Aplicar' : 'Guardar', 'btn-primary')}`;
}
function openCofre(id) {
  const c = contaById(id);
  if (!c) return;
  if (ui.movTudo !== id) ui.movTudo = '';
  openModal({ id: 'cofre', title: esc(c.nome), width: 460, body: `<div data-cofre="${esc(id)}">${cofreCorpoHTML(c)}</div>`, foot: cofrePeHTML(c) });
  if (ehTesouro(c)) atualizarTesouro(c);
}

/* ─── Cadastro ─────────────────────────────────────────────────────── */
function openCofreForm(id) {
  const c = contaById(id), m = c && c.meta;
  openModal({ id: 'cofreform', title: c ? 'Editar cofrinho' : 'Novo cofrinho', width: 420, body: `<form data-form="cofre" id="cofreForm" data-id="${c ? esc(c.id) : ''}" autocomplete="off" novalidate>
      <div class="field"><label for="cfNome">Nome</label><input class="input" id="cfNome" name="nome" maxlength="40" value="${esc(c ? c.nome : '')}" placeholder="Ex.: viagem" autofocus></div>
      ${c ? '' : `<div class="field"><label for="cfTem">Já tem <span class="opt">(opcional)</span></label><div class="input-wrap"><span class="prefix">R$</span><input class="input" id="cfTem" name="tem" inputmode="decimal" placeholder="0,00"></div></div>`}
      <div class="row-2 keep"><div class="field"><label for="cfMeta">Quero juntar <span class="opt">(opcional)</span></label><div class="input-wrap"><span class="prefix">R$</span><input class="input" id="cfMeta" name="meta" inputmode="decimal" placeholder="0,00" value="${m ? moneyInput(m.val) : ''}"></div></div>
        <div class="field"><label for="cfPrazo">Até <span class="opt">(opcional)</span></label><input class="input" id="cfPrazo" name="prazo" type="month" value="${m ? esc(m.prazo) : ''}"></div></div>
      ${c && c.saldoBanco == null ? `<button type="button" class="link-btn" data-act="virar-invest" data-id="${esc(c.id)}">Isto é um investimento</button>` : ''}</form>`,
    foot: `${c ? `<button type="button" class="btn btn-danger shrink" data-act="conta-del" data-id="${esc(c.id)}" aria-label="Excluir cofrinho" title="Excluir cofrinho">${icon('trash', 'i-sm')}</button>` : ''}<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="cofreForm">Salvar</button>` });
}
const nomeGuardadoUsado = (nome, id) => guardados().some((x) => x.id !== id && norm(x.nome) === norm(nome));
function saveCofreForm(f) {
  const nome = str(f.nome.value).slice(0, 40), valor = (i) => (i && i.value.trim() ? parseMoney(i.value) : 0), tem = valor(f.tem), meta = valor(f.meta);
  if (!nome) return markInvalid(f.nome, 'Dê um nome para o cofrinho');
  if (nomeGuardadoUsado(nome, f.dataset.id)) return markInvalid(f.nome, 'Já existe um com esse nome');
  if (isNaN(tem)) return markInvalid(f.tem, 'Valor inválido');
  if (!(meta >= 0)) return markInvalid(f.meta, 'Valor inválido');
  if (isKey(f.prazo.value) && !meta) return markInvalid(f.meta, 'Diga quanto quer juntar');
  let c = contaById(f.dataset.id);
  if (!c) { c = { id: novoId('ct'), nome, tipo: 'invest', ext: [] }; if (tem) { c.saldoIni = tem; c.iniEm = todayISO(); } data.contas.push(c); }
  c.nome = nome;
  if (meta) c.meta = { val: meta, prazo: isKey(f.prazo.value) ? f.prazo.value : '' }; else delete c.meta;
  save(); closeModal('cofreform'); renderAll(); refreshOpenModals(); if (isOpen('settings')) reopenSettings();
  toast(`${nome} salvo`);
}

/* ─── Guardar e tirar ──────────────────────────────────────────────── */
/** Guardar, tirar, aplicar, resgatar ou mudar um acerto. t = movimento que já existe. */
function openCofreMov(id, tirar, t) {
  const c = contaById(id), outra = t ? (tirar ? t.para : t.de) : '';
  if (!c) return;
  const aj = t && t.aj, tit = aj ? 'Ajuste' : c.inv ? (tirar ? 'Resgatar' : 'Aplicar') : tirar ? 'Tirar' : 'Guardar', opcoes = lugaresOptions(outra, { none: 'Não informar', fora: c.id, cartao: false });
  openModal({ id: 'cofremov', title: tit, sub: esc(c.nome), width: 420, body: `<form data-form="cofre-mov" id="cofreMovForm" data-id="${esc(c.id)}" data-tirar="${tirar ? '1' : ''}" data-tf="${t ? t.id : ''}" autocomplete="off" novalidate>
      <div class="field"><label for="cmVal">Quanto</label><input class="input input-money" id="cmVal" name="val" inputmode="decimal" placeholder="R$ 0,00" value="${t ? moneyInput(t.val) : ''}" autofocus></div>
      <div class="row-2 keep"><div class="field"><label for="cmDate">Dia</label><input class="input" type="date" id="cmDate" name="date" value="${t ? esc(t.date) : todayISO()}"></div>
        <div class="field"><label for="cmDesc">Motivo <span class="opt">(opcional)</span></label><input class="input" id="cmDesc" name="desc" maxlength="80" value="${esc(t ? t.desc : '')}"></div></div>
      ${aj ? '' : `<div class="field"><label for="cmConta">${tirar ? 'Vai para' : 'Sai de'} <span class="opt">(opcional)</span></label><select class="input" id="cmConta" name="conta">${opcoes}</select></div>
      ${campoTitulos(c, t && (t.qe || t.qs), t && t.qa)}${chaveHTML(tirar ? 'Volta para a sobra do mês' : 'Tirar da sobra do mês', '', `name="cof" ${!t || t.cof ? 'checked' : ''}`)}`}</form>`,
    foot: `${t ? `<button type="button" class="btn btn-danger shrink" data-act="tf-del" data-id="${t.id}" aria-label="Excluir" title="Excluir">${icon('trash', 'i-sm')}</button>` : ''}<button type="submit" class="btn btn-primary" form="cofreMovForm">${t ? 'Salvar' : c.inv ? (tirar ? 'Resgatei' : 'Apliquei') : tirar ? 'Tirei' : 'Guardei'}</button>` });
}
function saveCofreMov(f) {
  const c = contaById(f.dataset.id), val = parseMoney(f.val.value), tirar = !!f.dataset.tirar, t = data.transf.find((x) => x.id === +f.dataset.tf), q = lerTitulos(f);
  if (!c) return;
  if (!(val > 0)) return markInvalid(f.val, 'Informe um valor maior que zero');
  if (q === null) return markInvalid(f.q, 'Quantidade inválida');
  const outra = f.conta && contaById(f.conta.value) ? f.conta.value : '', de = tirar ? c.id : outra, para = tirar ? outra : c.id, nao = t && t.aj ? '' : faltaDinheiro(de, val, t);
  if (nao) return markInvalid(f.val, nao);
  const snap = snapshot(), antes = metaDoCofre(c);
  gravarTransf(t, { date: isISO(f.date.value) ? f.date.value : todayISO(), de, para, val, desc: str(f.desc.value), cof: !!(f.cof && f.cof.checked), q });
  save(); closeModal('cofremov'); renderAll(); refreshOpenModals(); atualizarTesouro();
  const agora = metaDoCofre(c);
  if (!t && antes && antes.falta && agora && !agora.falta) { confetti(); undoToast(`Você juntou ${fmt(agora.val)} em ${c.nome}`, snap); return; }
  undoToast(t ? 'Movimento atualizado' : `${fmt(val)} ${tirar ? (c.inv ? 'resgatados de' : 'saíram de') : c.inv ? 'aplicados em' : 'guardados em'} ${c.nome}`, snap);
}

/* ─── Meta vira cofrinho ───────────────────────────────────────────── */
/** O que foi guardado em cada mês vira movimento; o que não tem mês entra antes, como saldo inicial. */
async function metaViraCofre(id) {
  const o = data.objetivos.find((g) => g.id === id);
  if (!o) return;
  const ok = await confirmDialog({ title: `${o.nome} vira cofrinho?`, text: `Continua com ${fmt(goalSaved(o))} guardados e a meta de ${fmt(o.total)}. Sai da lista de metas.`, confirm: 'Virar cofrinho' });
  if (!ok) return;
  const snap = snapshot(), h = todayISO(), cur = currentKey();
  let nome = o.nome.slice(0, 40); for (let i = 2; nomeGuardadoUsado(nome, ''); i++) nome = `${o.nome.slice(0, 36)} ${i}`;
  const c = { id: novoId('ct'), nome, tipo: 'invest', ext: [], ...(o.total > 0 ? { meta: { val: o.total, prazo: o.prazo || '' } } : {}) };
  let meses = Object.entries(o.aportes || {}).filter(([k, v]) => v > 0 && k <= cur).sort(([a], [b]) => a.localeCompare(b));
  const tem = goalSaved(o);
  if (sum(meses, ([, v]) => v) > tem + 0.004) meses = [];                  // a pessoa mudou o total à mão: os meses já não explicam o que tem
  const resto = round2(tem - sum(meses, ([, v]) => v));
  if (resto) { c.saldoIni = resto; c.iniEm = meses.length ? `${meses[0][0]}-01` : h; }
  data.contas.push(c);
  meses.forEach(([k, v]) => data.transf.push({ id: newId(), date: k === cur ? h : fimDoMes(k), de: '', para: c.id, val: v, desc: '' }));
  data.objetivos = data.objetivos.filter((g) => g !== o);
  save(); closeModal('goal'); renderAll(); openCofre(c.id);
  undoToast(`${c.nome} agora é um cofrinho`, snap);
}

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  'cofre-novo': () => { closePopover(); openCofreForm(); },
  'cofre-ver': (el) => openCofre(el.dataset.id),
  'cofre-edit': (el) => { const c = contaById(el.dataset.id); closeModal('cofre'); if (c) (c.inv ? openInvForm : openCofreForm)(c.id); },
  'cofre-mov': (el) => openCofreMov(el.dataset.id, !!el.dataset.tirar),
  'meta-cofre': (el) => metaViraCofre(+el.dataset.id)
});
Object.assign(FORMS, { cofre: (f) => saveCofreForm(f), 'cofre-mov': (f) => saveCofreMov(f) });
