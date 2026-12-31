/*
  Preço e taxa dos títulos do Tesouro Direto, dos dados abertos do Tesouro Nacional.
  Dados públicos: não precisa de login e a Vercel guarda a resposta por algumas horas.

    GET /api/tesouro?lista=1
      → { em, titulos: [{ titulo, venc, nome, taxa, pu, venda }] }   o que tinha preço no último dia útil
    GET /api/tesouro?titulo=Tesouro IPCA+&venc=2032-08-15&desde=2026-02-01
      → { titulo, venc, dias: [[dia, preço de compra, preço de venda, taxa de venda]] }   do mais antigo para o mais novo

  O arquivo oficial tem todos os títulos, um por linha, do dia mais novo para o mais antigo:
  lemos só até onde precisa, sem baixar o resto.
*/
const { HttpError, handler } = require('./_lib/pluggy');
const CSV = 'https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv';
const SEGUIDAS = 400;                         // linhas antigas em sequência até ter certeza de que acabou

const iso = (s) => (/^\d{2}\/\d{2}\/\d{4}$/.test(s) ? `${s.slice(6)}-${s.slice(3, 5)}-${s.slice(0, 2)}` : '');
const num = (s) => (s && s.trim() ? +s.replace(/\./g, '').replace(',', '.') : null);

/** Lê o arquivo linha a linha; "ver" recebe { titulo, venc, dia, tc, tv, pc, pv } e devolve false para parar. */
async function lerArquivo(ver) {
  const parar = new AbortController(), relogio = setTimeout(() => parar.abort(), 50000);
  try {
    const r = await fetch(CSV, { signal: parar.signal, headers: { 'User-Agent': 'app' } });
    if (!r.ok || !r.body) throw new HttpError(502, 'O site do Tesouro não respondeu agora.');
    const texto = new TextDecoder('latin1');
    let resto = '', primeira = true;
    const linha = (l) => {
      const c = l.replace(/\r$/, '').split(';');
      if (primeira) { primeira = false; if (!/^\W*Tipo Titulo$/i.test(c[0]) || c.length < 7) throw new HttpError(502, 'O arquivo do Tesouro mudou de formato.'); return true; }
      if (c.length < 7) return true;
      const x = { titulo: c[0].trim(), venc: iso(c[1]), dia: iso(c[2]), tc: num(c[3]), tv: num(c[4]), pc: num(c[5]), pv: num(c[6]) };
      return x.venc && x.dia ? ver(x) !== false : true;
    };
    for await (const pedaco of r.body) {
      const ls = (resto + texto.decode(pedaco, { stream: true })).split('\n');
      resto = ls.pop();
      for (const l of ls) if (!linha(l)) return;
    }
    if (resto) linha(resto);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(504, 'O site do Tesouro demorou para responder.');
  } finally { clearTimeout(relogio); parar.abort(); }
}

/** Como o Tesouro chama o título. Renda+ e Educa+ levam o ano em que começam a pagar, não o do vencimento. */
function nome(titulo, venc) {
  const ano = +venc.slice(0, 4);
  return `${titulo} ${/renda\+/i.test(titulo) ? ano - 19 : /educa\+/i.test(titulo) ? ano - 4 : ano}`;
}
async function lista() {
  let em = '', velhas = 0;
  const por = new Map();
  await lerArquivo((x) => {
    if (x.dia > em) { em = x.dia; velhas = 0; por.clear(); }
    if (x.dia < em) return ++velhas < SEGUIDAS;
    velhas = 0;
    if (x.pv > 0) por.set(`${x.titulo}|${x.venc}`, { titulo: x.titulo, venc: x.venc, nome: nome(x.titulo, x.venc), taxa: x.tv, pu: x.pc > 0 ? x.pc : x.pv, venda: x.pv });
  });
  return { em, titulos: [...por.values()].sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR') || a.venc.localeCompare(b.venc)) };
}
async function serie(titulo, venc, desde) {
  let velhas = 0;
  const dias = new Map();
  await lerArquivo((x) => {
    if (x.dia < desde) return ++velhas < SEGUIDAS;
    velhas = 0;
    if (x.titulo === titulo && x.venc === venc && x.pv > 0) dias.set(x.dia, [x.dia, x.pc > 0 ? x.pc : x.pv, x.pv, x.tv]);
  });
  return { titulo, venc, dias: [...dias.values()].sort((a, b) => a[0].localeCompare(b[0])) };
}

module.exports = handler(['GET'], async (req, res) => {
  const q = req.query || {}, dia = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  let r;
  if (q.lista) r = await lista();
  else {
    const titulo = String(q.titulo || '').trim();
    if (!/^Tesouro [\p{L}+ ]{3,60}$/u.test(titulo) || !dia(q.venc) || !dia(q.desde)) throw new HttpError(400, 'Informe titulo, venc e desde (AAAA-MM-DD).');
    r = await serie(titulo, q.venc, q.desde);
  }
  if (!(r.titulos || r.dias).length) throw new HttpError(404, 'Sem preço para esse título.');
  // O preço muda uma vez por dia útil: 3 horas guardado na Vercel, e a resposta antiga serve enquanto busca a nova
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=10800, stale-while-revalidate=86400');
  return r;
});
module.exports.lista = lista;
