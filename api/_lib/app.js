/*
  Roda o código do próprio app no servidor, sem navegador, para a API fazer a mesma conta das telas.
  Cada pedido ganha um ambiente novo: os dados de uma pessoa nunca ficam na memória para a próxima.
*/
const fs = require('fs'), path = require('path'), vm = require('vm');
const RAIZ = path.join(__dirname, '..', '..');
process.env.TZ = 'America/Sao_Paulo';                       // "hoje" é o dia no Brasil, não o do servidor

/** Um objeto que aceita qualquer coisa: faz as vezes da página, que aqui não existe. */
const nada = () => new Proxy(function () {}, { get: (_, p) => (p === Symbol.toPrimitive ? () => '' : p === Symbol.iterator ? function* () {} : p === 'length' ? 0 : p === 'then' ? undefined : nada()), apply: () => nada(), construct: () => nada(), set: () => true });
function ambiente() {
  const mem = new Map(), guarda = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); }, key: () => null, length: 0 };
  const nulo = function () {}, zero = () => 0;
  const g = {
    console: { log: nulo, warn: nulo, error: nulo, info: nulo }, setTimeout: zero, clearTimeout: nulo, setInterval: zero, clearInterval: nulo, requestAnimationFrame: zero, cancelAnimationFrame: nulo,
    fetch: () => Promise.reject(new Error('sem rede')), document: nada(), history: nada(), location: { search: '', hash: '', href: '', pathname: '/', origin: '' }, navigator: { userAgent: '', onLine: true },
    localStorage: guarda, sessionStorage: guarda, matchMedia: () => ({ matches: false, addEventListener: nulo }), addEventListener: nulo, removeEventListener: nulo, getComputedStyle: () => nada(), scrollTo: nulo,
    innerWidth: 400, innerHeight: 800, scrollY: 0, devicePixelRatio: 1, performance: { now: () => Date.now() }, CSS: { escape: (x) => x },
    URL, URLSearchParams, TextEncoder, TextDecoder, MutationObserver: nada(), IntersectionObserver: nada(), ResizeObserver: nada(), Blob: nada(), File: nulo, FileReader: nulo, Event: nulo, CustomEvent: nulo, HTMLElement: nulo, Element: nulo, Node: nulo
  };
  g.window = g.self = g;
  return vm.createContext(g);
}

let scripts = null;
/** Os arquivos do app na ordem em que a página carrega, menos o exemplo e a partida, e por último o livro da API. */
function carregar() {
  if (scripts) return scripts;
  const ler = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8'), pagina = ler('index.html'), l = [];
  const re = /<script(?:\s+src="([\w-]+\.js)")?\s*>([\s\S]*?)<\/script>/g;
  for (let m, grande = false; (m = re.exec(pagina));) {
    if (m[1]) { if (m[1] !== 'demo.js') l.push(new vm.Script(ler(m[1]), { filename: m[1] })); }
    else if (!grande && m[2].length > 50000) { grande = true; l.push(new vm.Script(m[2], { filename: 'index.html' })); }
  }
  l.push(new vm.Script(ler('api/_lib/livro.js'), { filename: 'livro.js' }));
  return (scripts = l);
}
/** Atende um pedido. entrada e saída são texto JSON. */
function atender(entrada) {
  const c = ambiente();
  carregar().forEach((s) => s.runInContext(c, { timeout: 5000 }));
  c.__entrada = JSON.stringify(entrada);
  return JSON.parse(vm.runInContext('atender(__entrada)', c, { timeout: 10000 }));
}
carregar();                                                 // já na partida: se faltar um arquivo do app, aparece logo, e o primeiro pedido não espera
module.exports = { atender };
