'use strict';
/* ════════════════════════════════════════════════════════════════════
   Bancos e lojas que têm cartão: logo, nome e cor.
   Os logos ficam em bancos/ e vieram do pacote react-bancos (licença MIT).
   As marcas são dos donos delas e aparecem só para a pessoa reconhecer o cartão.
     cor: a do cartão · ap: outros jeitos de escrever o nome
     tinta: cor do texto, quando não é branco nem preto · claro: o logo tem fundo branco · borda: o desenho encosta na borda
     vago: o nome é palavra comum ("cartão azul"), então só vale se a pessoa escolher ou pelo ap
   ════════════════════════════════════════════════════════════════════ */
const BANCOS = {
  'nubank': { nome: 'Nubank', cor: '#820ad1', ap: 'nu|roxinho' },
  'bancodobrasil': { nome: 'Banco do Brasil', cor: '#fee60e', ap: 'bb|ourocard', tinta: '#1f2166' },
  'itau': { nome: 'Itaú', cor: '#fe6100' },
  'caixa': { nome: 'Caixa', cor: '#005ca9', ap: 'caixa economica.*', claro: true },
  'santander': { nome: 'Santander', cor: '#ec0000' },
  'bradesco': { nome: 'Bradesco', cor: '#cf2032' },
  'inter': { nome: 'Inter', cor: '#ff7a00' },
  '99pay': { nome: '99Pay', cor: '#fedf00' },
  'agibank': { nome: 'Agibank', cor: '#266bff', ap: 'agi' },
  'ailos': { nome: 'Ailos', cor: '#0b5c7a', claro: true },
  'amazon': { nome: 'Amazon', cor: '#232f3e', claro: true },
  'americanas': { nome: 'Americanas', cor: '#e6002e' },
  'atacadao': { nome: 'Atacadão', cor: '#c2410c', claro: true },
  'azul': { nome: 'Azul', cor: '#0b3a82', ap: 'tudoazul', claro: true, vago: true },
  'banese': { nome: 'Banese', cor: '#00622a', borda: true },
  'banestes': { nome: 'Banestes', cor: '#004b8d' },
  'banpara': { nome: 'Banpará', cor: '#dd141c' },
  'banrisul': { nome: 'Banrisul', cor: '#010050' },
  'bmg': { nome: 'BMG', cor: '#f26321' },
  'bancodaamazonia': { nome: 'Banco da Amazônia', cor: '#003c2d', ap: 'basa' },
  'bancodonordeste': { nome: 'Banco do Nordeste', cor: '#a6193c', ap: 'bnb' },
  'brb': { nome: 'BRB', cor: '#173e7d' },
  'btgpactual': { nome: 'BTG Pactual', cor: '#001e61', ap: 'btg' },
  'bv': { nome: 'BV', cor: '#4a69c6' },
  'c6bank': { nome: 'C6 Bank', cor: '#000000', ap: 'c6' },
  'c6carbon': { nome: 'C6 Carbon', cor: '#1c1c1c', ap: 'carbon' },
  'cea': { nome: 'C&A', cor: '#000000', ap: 'c&a|cea' },
  'carrefour': { nome: 'Carrefour', cor: '#1a56b0', claro: true },
  'casasbahia': { nome: 'Casas Bahia', cor: '#0a3a99', claro: true },
  'cora': { nome: 'Cora', cor: '#fe3e6d' },
  'cresol': { nome: 'Cresol', cor: '#ef8124' },
  'daycoval': { nome: 'Daycoval', cor: '#001c55' },
  'digio': { nome: 'Digio', cor: '#23292e' },
  'havan': { nome: 'Havan', cor: '#00275e' },
  'hipercard': { nome: 'Hipercard', cor: '#a9141c', ap: 'hiper', claro: true },
  'ifoodpago': { nome: 'iFood Pago', cor: '#dd1424', ap: 'ifood' },
  'infinitepay': { nome: 'InfinitePay', cor: '#171527' },
  'itaupersonnalite': { nome: 'Itaú Personnalité', cor: '#0c2b52', ap: 'person+alite' },
  'itauuniclass': { nome: 'Itaú Uniclass', cor: '#1c4f82', ap: 'uniclass' },
  'latampass': { nome: 'LATAM Pass', cor: '#1b0088', ap: 'latam', claro: true },
  'magalupay': { nome: 'Magalu', cor: '#0070dd', ap: 'magalupay|magazine luiza', claro: true },
  'marisa': { nome: 'Marisa', cor: '#e00085' },
  'meliuz': { nome: 'Méliuz', cor: '#fd9cbf' },
  'mercadopago': { nome: 'Mercado Pago', cor: '#00bcff', ap: 'mercado livre|mercadopago', tinta: '#0a0a52' },
  'mercantil': { nome: 'Mercantil', cor: '#1526ff' },
  'n26': { nome: 'N26', cor: '#1f6f60', claro: true },
  'neon': { nome: 'Neon', cor: '#00a8ef' },
  'next': { nome: 'Next', cor: '#1e3c3c' },
  'ngcash': { nome: 'NG.CASH', cor: '#000000', ap: 'ng cash|ng.?cash' },
  'nomad': { nome: 'Nomad', cor: '#ffce04' },
  'nubankultravioleta': { nome: 'Nubank Ultravioleta', cor: '#2b0a4d', ap: 'ultravioleta' },
  'original': { nome: 'Original', cor: '#18ad47', ap: 'banco original', vago: true },
  'pagbank': { nome: 'PagBank', cor: '#1bb99a', ap: 'pagseguro' },
  'pan': { nome: 'Pan', cor: '#363636', ap: 'banco pan', vago: true },
  'pernambucanas': { nome: 'Pernambucanas', cor: '#0b4a94', claro: true },
  'picpay': { nome: 'PicPay', cor: '#11c76f' },
  'ponto': { nome: 'Ponto', cor: '#1a1a1a', ap: 'ponto frio', claro: true, vago: true },
  'porto': { nome: 'Porto', cor: '#00a1fc', ap: 'porto (seguro|bank)', vago: true },
  'queroquero': { nome: 'Quero-Quero', cor: '#006b36', ap: 'quero.quero', claro: true },
  'rappicard': { nome: 'RappiCard', cor: '#c93417', ap: 'rappi', claro: true },
  'recargapay': { nome: 'RecargaPay', cor: '#053e6e' },
  'renner': { nome: 'Renner', cor: '#d72027' },
  'revolut': { nome: 'Revolut', cor: '#000000' },
  'riachuelo': { nome: 'Riachuelo', cor: '#0c2e2d' },
  'rico': { nome: 'Rico', cor: '#010042', vago: true },
  'safra': { nome: 'Safra', cor: '#00003c' },
  'samsung': { nome: 'Samsung', cor: '#000000' },
  'sicoob': { nome: 'Sicoob', cor: '#003641' },
  'sicredi': { nome: 'Sicredi', cor: '#3fa110' },
  'sofisa': { nome: 'Sofisa', cor: '#17b497' },
  'ton': { nome: 'Ton', cor: '#0dea4a' },
  'tribanco': { nome: 'Tribanco', cor: '#00336d' },
  'unicred': { nome: 'Unicred', cor: '#004a35' },
  'willbank': { nome: 'Will Bank', cor: '#ffd900', ap: 'will' },
  'wise': { nome: 'Wise', cor: '#9fe870' },
  'xp': { nome: 'XP', cor: '#000000', borda: true }
};
const BANCOS_COMUNS = ['nubank', 'bancodobrasil', 'itau', 'caixa', 'santander', 'bradesco', 'inter'];
const CORES_CARTAO = [['#17171b', 'Preto'], ['#5a606b', 'Grafite'], ['#c9ccd3', 'Prata'], ['#d9b45b', 'Dourado'], ['#1f4fd8', 'Azul'], ['#0f7a45', 'Verde'], ['#c81e2b', 'Vermelho'], ['#d63384', 'Rosa'], ['#6d28d9', 'Roxo']];

/** Reconhece o banco pelo nome que a pessoa deu ao cartão. Vence o nome mais comprido: "Itaú Uniclass" antes de "Itaú". */
const bancoPeloNome = (() => {
  const regra = Object.entries(BANCOS).filter(([, b]) => !b.vago || b.ap).map(([id, b]) => [id, new RegExp(`(^|[^a-z0-9])(${[b.vago ? '' : norm(b.nome).replace(/[.]/g, '\\.'), b.ap].filter(Boolean).join('|')})(?![a-z0-9])`)]).sort((a, b) => BANCOS[b[0]].nome.length - BANCOS[a[0]].nome.length);
  const visto = new Map();
  return (nome) => { const n = norm(nome); if (!visto.has(n)) visto.set(n, (regra.find(([, r]) => r.test(n)) || [''])[0]); return visto.get(n); };
})();
/** O banco do cartão: o que a pessoa escolheu ou, se ela não disse, o que dá para ver pelo nome. "-" é "nenhum desses". */
const bancoDe = (c) => (c.banco === '-' ? '' : BANCOS[c.banco] ? c.banco : bancoPeloNome(c.nome));
const luz = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
/** Texto branco quando dá para ler bem em cima da cor; senão, escuro. */
const tintaDe = (hex) => (1.05 / (luz(hex) + 0.05) >= 4.5 ? '#ffffff' : '#17130f');
const corDoCartao = (c) => { const b = BANCOS[bancoDe(c)]; return c.cor || (b ? b.cor : ''); };
/** Atributos da placa do cartão com a cor do banco. Sem banco nem cor, fica a cor do app. */
function placaDoCartao(c, classe = '') {
  const b = BANCOS[bancoDe(c)], cor = corDoCartao(c);
  if (!cor) return `class="cartao ${classe}"`;
  return `class="cartao cor ${classe}" style="--h:${cor};--on-h:${b && cor === b.cor && b.tinta ? b.tinta : tintaDe(cor)}"`;
}
const logoImg = (id, classe = '') => (BANCOS[id] ? `<img class="banco ${classe}" src="bancos/${id}.svg" alt="" width="44" height="44" decoding="async">` : '');
const logoDe = (c, classe) => logoImg(bancoDe(c), classe);
/** Na placa o logo fica solto, sem moldura, quando o fundo dele é da mesma cor. */
const logoDaPlaca = (c) => { const id = bancoDe(c), b = BANCOS[id]; return b ? logoImg(id, !b.claro && !b.borda && corDoCartao(c) === b.cor ? 'solto' : '') : ''; };
