/*
  POST /api/acessos  { nome, escopo: 'leitura' | 'escrita', sessao }  → { token, id }
  Cria um token pessoal da API. Quem chama é o app, com a sessão do Firebase de quem está logado:
  é o Firebase que diz de quem ela é, então ninguém cria token para a conta de outra pessoa.
  Listar e revogar não passam por aqui: o app mexe direto em users/{uid}/data/acessos.
*/
const crypto = require('crypto');
const { HttpError, handler } = require('./_lib/pluggy');
const { fecharToken, sessaoDe, lerDoc, gravarDocs, paraFS, deFS } = require('./_lib/acesso');
const MAX = 10;

module.exports = handler(['POST'], async (req, res) => {
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const nome = String(b.nome || '').trim().slice(0, 40), escopo = b.escopo === 'escrita' ? 'escrita' : 'leitura', sessao = String(b.sessao || '');
  if (!nome) throw new HttpError(400, 'Dê um nome para o acesso.');
  if (!sessao) throw new HttpError(401, 'Faça login para criar um token.');
  const s = await sessaoDe(sessao), id = `t${crypto.randomBytes(9).toString('hex')}`, token = fecharToken({ u: s.uid, i: id, r: sessao });
  const doc = await lerDoc(s, 'acessos'), tem = doc && doc.campos.tokens ? Object.keys(deFS(doc.campos.tokens)).length : 0;
  if (tem >= MAX) throw new HttpError(409, `São no máximo ${MAX} acessos. Revogue um que não usa mais.`);
  await gravarDocs(s, [{ doc: 'acessos', campos: { tokens: paraFS({ [id]: { nome, escopo, criado: Date.now(), uso: null } }) }, mascara: [`tokens.${id}`] }]);
  res.status(201).json({ token, id, nome, escopo });
});
