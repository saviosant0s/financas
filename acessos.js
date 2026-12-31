'use strict';
/* =====================================================================
   ACESSOS — tokens para um assistente ou outro programa usar a conta
   pela API (API.md). O token aparece uma vez só, quando é criado.
   A lista fica em users/{uid}/data/acessos: tirou daqui, parou de valer.
   ===================================================================== */
let acessos = { uid: '', lista: null, erro: '' };
async function lerAcessos() {
  const uid = fbUser && fbUser.uid;
  if (!uid || DEMO) return;
  acessos = { uid, lista: null, erro: '' };
  let novo;
  try {
    const r = await fsFetch(`${fsBase()}/data/acessos?mask.fieldPaths=tokens`), d = r.ok ? await r.json() : null;
    if (!r.ok && r.status !== 404) throw new Error(r.status === 403 ? 'regras' : 'rede');
    const t = (d && d.fields && fromFS(d.fields).tokens) || {};
    novo = { uid, lista: Object.entries(t).filter(([, x]) => x && x.nome).map(([id, x]) => ({ id, ...x })).sort((a, b) => a.criado - b.criado), erro: '' };
  } catch (e) { novo = { uid, lista: null, erro: e.message === 'regras' ? 'As regras do banco de dados ainda não deixam guardar acessos.' : 'Não consegui ler os acessos agora.' }; }
  if (!fbUser || fbUser.uid !== uid) return;                 // saiu da conta enquanto lia
  acessos = novo;
  pintarAcessos();
}
function quandoUsou(ms) {
  if (!ms) return 'nunca usado';
  const d = new Date(ms), iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  return `usado ${iso === todayISO() ? 'hoje' : fmtDiaAno(iso)} às ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function acessosCorpoHTML() {
  if (DEMO) return '<p class="hint">Entre na sua conta para ligar um assistente.</p>';
  const lista = acessos.erro ? `<p class="hint">${esc(acessos.erro)} <button type="button" class="link-btn" style="min-height:0;padding:0" data-act="acesso-ler">Tentar de novo</button></p>`
    : !acessos.lista ? '<p class="hint">Buscando…</p>'
      : acessos.lista.map((a) => `<div class="linha"><span class="nome">${esc(a.nome)}<small>${a.escopo === 'escrita' ? 'lê e anota' : 'só lê'}, ${quandoUsou(a.uso)}</small></span><button type="button" class="btn btn-secondary btn-sm" data-act="acesso-revogar" data-id="${esc(a.id)}" aria-label="Revogar ${esc(a.nome)}">Revogar</button></div>`).join('');
  return `${lista}<p class="hint" style="margin:10px 0">Para um assistente ver ou anotar na sua conta. Nenhum acesso apaga nada.</p><button type="button" class="btn btn-secondary btn-block" data-act="acesso-novo" ${acessos.lista ? '' : 'disabled'}>Criar acesso</button>`;
}
/** Seção de Ajustes. */
function acessosHTML() {
  if (fbUser && !DEMO && acessos.uid !== fbUser.uid) lerAcessos();
  return secHTML('acessos', 'Assistente (API)', `<div data-acessos>${acessosCorpoHTML()}</div>`);
}
function pintarAcessos() { const el = $('[data-acessos]'); if (el) el.innerHTML = acessosCorpoHTML(); }
function openAcessoForm() {
  const seg = (v, l) => `<button type="button" data-act="acesso-escopo" data-value="${v}" aria-pressed="${v === 'leitura'}">${l}</button>`;
  openModal({ id: 'acesso', title: 'Criar acesso', width: 420, body: `<form data-form="acesso" id="acessoForm" autocomplete="off" novalidate><input type="hidden" name="escopo" value="leitura">
      <div class="field"><label for="axNome">Para quem é</label><input class="input" id="axNome" name="nome" maxlength="40" placeholder="Ex.: meu assistente" autofocus></div>
      <div class="field"><span class="label">O que pode fazer</span><div class="seg block" role="group" aria-label="O que pode fazer">${seg('leitura', 'Só ler')}${seg('escrita', 'Ler e anotar')}</div></div></form>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Cancelar</button><button type="submit" class="btn btn-primary" form="acessoForm">Criar</button>' });
}
async function criarAcesso(f) {
  const nome = str(f.nome.value), botao = $('[form="acessoForm"]'), escopo = f.escopo.value;
  if (!nome) return markInvalid(f.nome, 'Dê um nome para este acesso');
  if (botao.disabled) return;
  botao.disabled = true;
  try {
    const s = JSON.parse(LS.get('fbSession') || 'null');
    if (!s || !s.rt) throw new Error('Entre de novo na sua conta para criar um acesso.');
    const r = await fetch('/api/acessos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome, escopo, sessao: s.rt }) }), d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Não consegui criar agora. Tente de novo.');
    closeModal('acesso');
    mostrarToken(d.token, nome);
    lerAcessos();
  } catch (e) {
    botao.disabled = false;
    toast(e instanceof TypeError ? 'Sem conexão. Tente de novo.' : e.message, 'error');
  }
}
function mostrarToken(token, nome) {
  openModal({ id: 'token', title: 'Copie agora', sub: esc(nome), width: 460, body: `<p style="margin-bottom:12px">Este código aparece só desta vez. Quem tiver ele entra na sua conta com a permissão que você escolheu.</p>
      <textarea class="input token" id="tokenTxt" readonly rows="5" aria-label="Código de acesso">${esc(token)}</textarea>
      <p class="hint" style="margin-top:10px">Endereço: ${esc(location.origin)}/api/v1</p>`,
    foot: '<button type="button" class="btn btn-ghost" data-close>Pronto</button><button type="button" class="btn btn-primary" data-act="token-copiar">Copiar</button>' });
}
async function revogarAcesso(id) {
  const a = (acessos.lista || []).find((x) => x.id === id);
  if (!a || !await confirmDialog({ title: `Revogar ${a.nome}?`, text: 'O código deixa de funcionar na hora.', confirm: 'Revogar', danger: true })) return;
  const [raiz, resto] = fsBase().split('/documents/'), name = `${raiz.slice(raiz.indexOf('projects/'))}/documents/${resto}/data/acessos`;
  try {
    // Campo na máscara e fora do corpo: o Firestore tira só ele
    const r = await fsFetch(`${raiz}/documents:commit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [{ update: { name, fields: {} }, updateMask: { fieldPaths: [`tokens.${id}`] } }] }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    acessos.lista = acessos.lista.filter((x) => x !== a);
    pintarAcessos();
    toast(`${a.nome} não entra mais`);
  } catch (e) { toast('Não consegui revogar agora. O acesso continua valendo, tente de novo.', 'error'); }
}

/* ─── Ligações com a página ────────────────────────────────────────── */
Object.assign(ACTIONS, {
  'acesso-novo': () => openAcessoForm(),
  'acesso-ler': () => { lerAcessos(); pintarAcessos(); },
  'acesso-revogar': (el) => revogarAcesso(el.dataset.id),
  'acesso-escopo': (el) => { const f = $('#acessoForm'); f.escopo.value = el.dataset.value; $$('[data-act="acesso-escopo"]', f).forEach((b) => b.setAttribute('aria-pressed', String(b === el))); },
  'token-copiar': async () => { const t = $('#tokenTxt'); try { await navigator.clipboard.writeText(t.value); } catch (e) { t.select(); document.execCommand('copy'); } toast('Copiado'); }
});
FORMS.acesso = (f) => criarAcesso(f);
