/*
  API do Castelay Financeiro, com token pessoal. Os endereços estão no API.md.
  /api/v1/cofrinhos/abc/movimentos chega aqui como ?rota=cofrinhos/abc/movimentos (vercel.json).
*/
const crypto = require('crypto');
const { HttpError, handler } = require('../_lib/pluggy');
const { abrirToken, sessaoDe, lerDoc, gravarDocs, paraFS, deFS } = require('../_lib/acesso');
const { atender } = require('../_lib/app');
const tesouro = require('../tesouro');
const COPIA_OFICIAL = 'financas_antes_da_oficial';             // as mesmas que o app faz (COPIAS, no index.html)
const COPIA_CATEGORIAS = 'financas_antes_das_categorias';
const LEMBRA = 7 * 864e5, MAX_FEITOS = 150;                    // por quanto tempo um Idempotency-Key vale

let precos = null;                                             // { em, titulos, ate }
async function precosDeHoje() {
  if (precos && precos.ate > Date.now()) return precos.lista;
  try { const l = await Promise.race([tesouro.lista(), new Promise((_, nao) => setTimeout(() => nao(new Error()), 8000).unref())]); precos = { lista: l.titulos.map((t) => ({ titulo: t.titulo, venc: t.venc, taxa: t.taxa, venda: t.venda, em: l.em })), ate: Date.now() + 3 * 36e5 }; }
  catch (e) { precos = { lista: [], ate: Date.now() + 6e5 }; }  // sem o Tesouro agora: vale o último preço que o app viu
  return precos.lista;
}
/** Entrada deste token na conta da pessoa. Revogou, sumiu daqui, parou de valer. */
async function acessoDe(s, id) {
  const doc = await lerDoc(s, 'acessos'), tokens = doc && doc.campos.tokens ? deFS(doc.campos.tokens) : {};
  if (!tokens[id]) throw new HttpError(401, 'Este token foi revogado.');
  return { doc, a: tokens[id] };
}

module.exports = handler(['GET', 'POST'], async (req, res) => {
  const m = /^Bearer\s+(cst_[\w-]+)$/.exec(String(req.headers.authorization || '').trim());
  if (!m) throw new HttpError(401, 'Mande o token no cabeçalho: Authorization: Bearer cst_…');
  const { u, i: id, r } = abrirToken(m[1]), s = await sessaoDe(r, id);
  if (s.uid !== u) throw new HttpError(401, 'Token inválido.');
  const { rota: caminho = '', ...q } = req.query || {}, metodo = req.method, rota = [].concat(caminho).join('/').split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  let corpo = {};
  if (metodo === 'POST') {
    try { corpo = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch (e) { throw new HttpError(400, 'O corpo do pedido não é um JSON válido.'); }
    if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo) || Buffer.isBuffer(corpo)) throw new HttpError(400, 'Mande o pedido em JSON, com Content-Type: application/json.');
  }
  const mandou = metodo === 'POST' ? String(req.headers['idempotency-key'] || '').slice(0, 200) : '';
  const sha = (x) => crypto.createHash('sha256').update(x).digest('hex'), marca = mandou && `k${sha(`${id}|${mandou}`).slice(0, 24)}`, resumo = mandou && sha(JSON.stringify([rota, corpo])).slice(0, 24);

  for (let vez = 0; ; vez++) {
    const [{ doc: acessos, a }, conta] = await Promise.all([acessoDe(s, id), lerDoc(s, 'financas')]);
    if (metodo === 'POST' && a.escopo !== 'escrita') throw new HttpError(403, 'Este token só pode ler.');
    if (!conta) throw new HttpError(409, 'Abra o app uma vez antes de usar a API.');
    const feitos = acessos.campos.feitos ? deFS(acessos.campos.feitos) : {}, ja = marca && feitos[marca];
    if (ja) {
      if (ja.p !== resumo) throw new HttpError(409, 'Este Idempotency-Key já foi usado em outro pedido.');
      res.setHeader('Idempotency-Replayed', 'true');
      return void res.status(201).json(JSON.parse(ja.r));
    }
    // Gravada por uma versão que somava a recorrência na fatura: a cópia de antes diz quais acertos já passaram para o jeito novo
    const meta = ((conta.campos.meta || {}).mapValue || {}).fields || {}, velha = !meta.oficial, esq = meta.esq ? Number(deFS(meta.esq)) || 0 : 0;
    // Sem o registro das categorias: guarda uma cópia antes, ou, se já havia uma, quem gravou foi um aparelho com a versão anterior
    const semCats = esq < 5.5, [copia, copiaCats] = await Promise.all([velha ? lerDoc(s, COPIA_OFICIAL) : null, semCats ? lerDoc(s, COPIA_CATEGORIAS) : null]);
    const temTitulo = JSON.stringify(conta.campos.meta || '').includes('{"stringValue":"tesouro"}');
    const out = atender({ metodo, rota, q, corpo, campos: conta.campos, copia: copia ? copia.campos : null, copiaCats: !!copiaCats, precos: temTitulo ? await precosDeHoje() : [] });
    const agora = Date.now(), uso = { tokens: paraFS({ [id]: { uso: agora } }) };
    if (!out.campos) {
      if (agora - (a.uso || 0) > 6e4) await gravarDocs(s, [{ doc: 'acessos', campos: uso, mascara: [`tokens.${id}.uso`], versao: acessos.versao }]).catch(() => {});
      return void res.status(out.status).json(out.corpo);
    }
    const campos = { ...uso }, mascara = [`tokens.${id}.uso`];
    if (marca) {
      const novos = Object.entries({ ...feitos, [marca]: { em: agora, p: resumo, r: JSON.stringify(out.corpo) } }).filter(([, x]) => agora - x.em < LEMBRA).sort((x, y) => y[1].em - x[1].em).slice(0, MAX_FEITOS);
      campos.feitos = paraFS(Object.fromEntries(novos)); mascara.push('feitos');
    }
    try {
      // Os dois documentos vão juntos e só se ninguém mexeu neles desde a leitura
      const guardar = [velha && !copia && COPIA_OFICIAL, semCats && !copiaCats && COPIA_CATEGORIAS].filter(Boolean).map((doc) => ({ doc, campos: { ...conta.campos, backupAt: { doubleValue: agora } }, nova: true }));
      await gravarDocs(s, [...guardar, { doc: 'financas', campos: out.campos, versao: conta.versao }, { doc: 'acessos', campos, mascara, versao: acessos.versao }]);
      return void res.status(out.status).json(out.corpo);
    } catch (e) {
      if (!e.conflito) throw e;
      if (vez >= 4) throw new HttpError(409, 'A conta está sendo alterada em outro lugar. Tente de novo.');
      await new Promise((ok) => setTimeout(ok, 80 * (vez + 1) + Math.random() * 120));
    }
  }
});
