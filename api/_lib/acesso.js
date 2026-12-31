/*
  Token pessoal da API (Ajustes → Assistente) e a ida ao Firestore em nome da pessoa.

  O token não fica guardado em lugar nenhum: é um pacote cifrado com a chave CASTELAY_CHAVE, que só o servidor tem,
  e dentro dele vai a sessão do Firebase de quem criou. Assim a API age sempre como aquela pessoa e as regras do
  Firestore continuam valendo: um token nunca alcança a conta de outra.
  A lista de tokens (nome, permissão, último uso) fica em users/{uid}/data/acessos. Sem a entrada lá, o token não vale.

  Variável de ambiente (Vercel): CASTELAY_CHAVE — 32 bytes em base64. A chave que vale é ela misturada com o
  PLUGGY_CLIENT_SECRET, se ele existir. Trocar qualquer um dos dois desliga todos os tokens: é só criar de novo.
*/
const crypto = require('crypto');
const { HttpError } = require('./pluggy');
const FIREBASE_API_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyCHGFMDVlowr-ppnsnhVbDBCtsV29V4ry8';
const RAIZ = 'projects/financas-867c5/databases/(default)/documents';
const FS = 'https://firestore.googleapis.com/v1/';

function chave() {
  const k = Buffer.from(process.env.CASTELAY_CHAVE || '', 'base64');
  if (k.length !== 32) throw new HttpError(503, 'A API ainda não foi ligada no servidor.');
  // Misturada com o segredo da Pluggy, quando existe: só com uma das duas ninguém abre um token
  return Buffer.from(crypto.hkdfSync('sha256', k, process.env.PLUGGY_CLIENT_SECRET || '', 'castelay-api-v1', 32));
}
function fecharToken(dados) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', chave(), iv);
  const corpo = Buffer.concat([c.update(JSON.stringify(dados), 'utf8'), c.final()]);
  return `cst_${Buffer.concat([iv, c.getAuthTag(), corpo]).toString('base64url')}`;
}
function abrirToken(token) {
  const k = chave();
  try {
    const b = Buffer.from(token.slice(4), 'base64url'), d = crypto.createDecipheriv('aes-256-gcm', k, b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    const o = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
    if (!o.u || !o.i || !o.r) throw new Error();
    return o;
  } catch (e) { throw new HttpError(401, 'Token inválido.'); }
}

/* Sessões já renovadas nesta instância: a do Firebase vale uma hora. */
const sessoes = new Map();
async function sessaoDe(refresh, id = '') {
  const ja = id && sessoes.get(id);
  if (ja && ja.ate > Date.now()) return ja;
  let r, d;
  try {
    r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`, {
      method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }).toString()
    });
    d = await r.json();
  } catch (e) { throw new HttpError(504, 'O login demorou para responder. Tente de novo.'); }
  if (!r.ok || !d.id_token || !d.user_id) throw new HttpError(r.status >= 500 ? 502 : 401, r.status >= 500 ? 'O login está fora do ar. Tente de novo.' : 'A sessão deste token acabou. Crie outro em Ajustes.');
  const s = { uid: d.user_id, idToken: d.id_token, ate: Date.now() + 50 * 60 * 1000 };
  if (id) { if (sessoes.size > 200) sessoes.clear(); sessoes.set(id, s); }
  return s;
}

const nomeDoc = (uid, doc) => `${RAIZ}/users/${uid}/data/${doc}`;
async function firestore(s, caminho, opts = {}) {
  let r;
  try { r = await fetch(FS + caminho, { ...opts, signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.idToken}` } }); }
  catch (e) { throw new HttpError(504, 'O banco de dados demorou para responder. Tente de novo.'); }
  const d = await r.json().catch(() => null);
  if (r.ok) return d;
  if (r.status === 404 && !opts.method) return null;
  const st = (d && d.error && d.error.status) || '', e = r.status === 403 ? new HttpError(403, 'As regras do Firestore não deixam guardar os tokens (users/{uid}/data/acessos).') : new HttpError(502, 'O banco de dados recusou o pedido.');
  e.conflito = /FAILED_PRECONDITION|ALREADY_EXISTS|ABORTED/.test(st);
  throw e;
}
/** { campos, versao } do documento, no formato do Firestore. null se não existe. */
async function lerDoc(s, doc) {
  const d = await firestore(s, nomeDoc(s.uid, doc));
  return d && d.fields ? { campos: d.fields, versao: d.updateTime } : null;
}
/** Grava um ou mais documentos de uma vez: ou vai tudo, ou nada. mascara = só estes campos. nova = só se ainda não existir. */
const gravarDocs = (s, docs) => firestore(s, `${RAIZ}:commit`, { method: 'POST', body: JSON.stringify({ writes: docs.map(({ doc, campos, versao, mascara, nova }) => ({
  update: { name: nomeDoc(s.uid, doc), fields: campos }, ...(mascara ? { updateMask: { fieldPaths: mascara } } : {}), ...(versao ? { currentDocument: { updateTime: versao } } : nova ? { currentDocument: { exists: false } } : {}) })) }) });

/** Valores simples do documento de acessos. */
const paraFS = (v) => (v === null ? { nullValue: null } : typeof v === 'number' ? { doubleValue: v } : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, paraFS(x)])) } } : { stringValue: String(v) });
const deFS = (v) => ('mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, deFS(x)])) : 'doubleValue' in v ? +v.doubleValue : 'integerValue' in v ? +v.integerValue : 'stringValue' in v ? v.stringValue : null);

module.exports = { fecharToken, abrirToken, sessaoDe, lerDoc, gravarDocs, paraFS, deFS };
