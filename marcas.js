/* =====================================================================
   MARCAS — tudo que muda de um cliente para outro fica aqui.

   Para criar a versão de outra pessoa:
     1. copie um bloco de MARCAS e dê uma chave nova;
     2. mude nome, textos, visual e o que vem ligado;
     3. abra o app com  ?marca=chave  (ou ligue um domínio em DOMINIOS).

   Quem manda, nesta ordem: ?marca= no endereço → a marca salva na conta
   (conta nova guarda a do link por onde entrou) → o domínio → 'castelay'.
   Antes do login vale a última usada neste aparelho.
   ===================================================================== */
(function () {
  'use strict';

  /* ─── Visuais: cores chapadas, sempre um par (claro/escuro) ─────────
     fundo/sobre: a cor da tela e o texto em cima dela.
     c1, c2, c3:  blocos coloridos (e o texto de cada um).
     l1..l4:      as camadas do mês (fixas, dia a dia, guardado, sobra).
     n, d, p:     necessidade, desejo e poupança (testadas para daltonismo). */
  var VISUAIS = {
    castelo: {
      nome: 'Castelo',
      amostra: ['#2743E8', '#FFCF3F', '#FF6B3D', '#0C1238'],
      claro: {
        fundo: '#2743E8', sobre: '#FFFFFF', 'sobre-2': '#D5DCFF', 'fundo-2': '#1F38CB',
        surface: '#FFFFFF', 'surface-2': '#EEF1FF', 'surface-3': '#DCE2FF', border: '#E0E5FB', 'border-2': '#BCC6F2',
        text: '#0C1238', 'text-2': '#454C75', 'text-3': '#5A618A',
        accent: '#2743E8', 'accent-2': '#1B32BC', 'accent-soft': '#E0E6FF', 'on-accent': '#FFFFFF',
        c1: '#0C1238', on1: '#E3E8FF', c2: '#FFCF3F', on2: '#2E2200', c3: '#BFE3FF', on3: '#06243D',
        l1: '#0C1238', 'on-l1': '#E3E8FF', l2: '#FF6B3D', 'on-l2': '#2A0A00', l3: '#BFE3FF', 'on-l3': '#06243D', l4: '#FFCF3F', 'on-l4': '#2E2200',
        n: '#2743E8', 'n-soft': '#E0E6FF', 'n-ink': '#1B32BC', d: '#E8622C', 'd-soft': '#FFE4D8', 'd-ink': '#93350E', p: '#0E8F7E', 'p-soft': '#D5F1EC', 'p-ink': '#075E52',
        o: '#8A90B5', 'o-soft': '#EAECF7', 'o-ink': '#4C5380',
        pos: '#14693F', 'pos-soft': '#D9F0E3', neg: '#B3260B', 'neg-soft': '#FFE1D9', warn: '#7A4B00', 'warn-soft': '#FFF0BF', 'warn-mark': '#E0A100',
        grid: '#E0E5FB', axis: '#BCC6F2'
      },
      escuro: {
        fundo: '#080B22', sobre: '#E3E8FF', 'sobre-2': '#B4BBE0', 'fundo-2': '#11163A',
        surface: '#141A42', 'surface-2': '#1D2454', 'surface-3': '#283069', border: '#252D60', 'border-2': '#3F4A89',
        text: '#EDF0FF', 'text-2': '#B4BBE0', 'text-3': '#9AA2CC',
        accent: '#93A6FF', 'accent-2': '#AEBCFF', 'accent-soft': '#232C6B', 'on-accent': '#0A0F33',
        c1: '#2A3796', on1: '#E9EDFF', c2: '#F5C633', on2: '#2B2000', 'c2-noite': '#252D66', 'on2-noite': '#FFDF85', c3: '#103A59', on3: '#BFE3FF',
        l1: '#2A3796', 'on-l1': '#E9EDFF', l2: '#E0693A', 'on-l2': '#1F0800', l3: '#8CC4EA', 'on-l3': '#06243D', l4: '#F2C230', 'on-l4': '#2E2200',
        n: '#5C7CFA', 'n-soft': '#222C6E', 'n-ink': '#B3C1FF', d: '#E0693A', 'd-soft': '#4A2415', 'd-ink': '#FFB999', p: '#1FA08F', 'p-soft': '#0F3F3E', 'p-ink': '#8FE3D6',
        o: '#7C84B0', 'o-soft': '#262D5C', 'o-ink': '#BFC5E6',
        pos: '#6FD694', 'pos-soft': '#123D2E', neg: '#FF9A80', 'neg-soft': '#4A1F1A', warn: '#FFD36B', 'warn-soft': '#40330D', 'warn-mark': '#E0A100',
        grid: '#252D60', axis: '#3F4A89'
      }
    },
    goiaba: {
      nome: 'Goiaba',
      amostra: ['#FFC2CF', '#CF1546', '#FFD84D', '#43091F'],
      claro: {
        fundo: '#FFC2CF', sobre: '#43091F', 'sobre-2': '#7A2F48', 'fundo-2': '#FFAFC0',
        surface: '#FFFFFF', 'surface-2': '#FFF0F3', 'surface-3': '#FFDFE6', border: '#F9DCE3', 'border-2': '#EBB6C4',
        text: '#2E0616', 'text-2': '#6B3B4C', 'text-3': '#865467',
        accent: '#CA1243', 'accent-2': '#A80F37', 'accent-soft': '#FFE1E8', 'on-accent': '#FFFFFF',
        c1: '#43091F', on1: '#FFE3EA', c2: '#FFD84D', on2: '#3B2A00', c3: '#CFE3A1', on3: '#22330A',
        l1: '#43091F', 'on-l1': '#FFE3EA', l2: '#CF1546', 'on-l2': '#FFFFFF', l3: '#CFE3A1', 'on-l3': '#22330A', l4: '#FFD84D', 'on-l4': '#3B2A00',
        n: '#6B3FA0', 'n-soft': '#EEE4FA', 'n-ink': '#532B85', d: '#E8315F', 'd-soft': '#FFE1E8', 'd-ink': '#A80F37', p: '#0B8FA8', 'p-soft': '#D7F0F5', 'p-ink': '#075E70',
        o: '#A98695', 'o-soft': '#F6E9EE', 'o-ink': '#6B3B4C',
        pos: '#1B6B3A', 'pos-soft': '#DDF0DC', neg: '#B3260B', 'neg-soft': '#FFE0D6', warn: '#7A4B00', 'warn-soft': '#FFEFB8', 'warn-mark': '#E0A100',
        grid: '#F9DCE3', axis: '#EBB6C4'
      },
      escuro: {
        fundo: '#1B0810', sobre: '#FFE3EA', 'sobre-2': '#D9AEBC', 'fundo-2': '#2A0F1A',
        surface: '#2D111D', 'surface-2': '#3A1826', 'surface-3': '#4A2131', border: '#43202E', 'border-2': '#6B3B4C',
        text: '#FFEAF0', 'text-2': '#D9AEBC', 'text-3': '#C096A5',
        accent: '#FF7A99', 'accent-2': '#FF97AF', 'accent-soft': '#4A1A2B', 'on-accent': '#2E0616',
        c1: '#6E1636', on1: '#FFE3EA', c2: '#FFD84D', on2: '#33250A', 'c2-noite': '#4B1D33', 'on2-noite': '#FFE08A', c3: '#2C3D12', on3: '#D5EBA6',
        l1: '#6E1636', 'on-l1': '#FFE3EA', l2: '#D42F5A', 'on-l2': '#FFFFFF', l3: '#A9C46C', 'on-l3': '#1B2A05', l4: '#F5C93A', 'on-l4': '#3B2A00',
        n: '#9B72D6', 'n-soft': '#3B2452', 'n-ink': '#D3B8F5', d: '#EC4C76', 'd-soft': '#521A2C', 'd-ink': '#FFAFC0', p: '#1E9DB5', 'p-soft': '#143F49', 'p-ink': '#9BE0EE',
        o: '#A98695', 'o-soft': '#452733', 'o-ink': '#DDBFCA',
        pos: '#6FD694', 'pos-soft': '#1E3D28', neg: '#FF9A80', 'neg-soft': '#55211A', warn: '#FFD36B', 'warn-soft': '#4A390C', 'warn-mark': '#E0A100',
        grid: '#43202E', axis: '#6B3B4C'
      }
    }
  };

  /* ─── Marcas ──────────────────────────────────────────────────────── */
  var MARCAS = {
    castelay: {
      nome: 'Castelay', sub: 'Financeiro',
      slogan: 'Pegando a visão nas camadas do seu dinheiro',
      chamada: 'Seu dinheiro, camada por camada.',
      visual: 'castelo',
      liberado: false,              // false = gráficos anuais, exportação e metas ilimitadas são Premium
      premium: true,                // mostra a oferta do Premium
      apoio: true,                  // mostra o Pix de apoio
      modulos: { rotina: true, regra: true }
    },
    goiaba: {
      nome: 'Castelay', sub: 'Financeiro e rotina',
      slogan: 'Seu dinheiro e sua rotina num lugar só',
      chamada: 'Saiba todo dia quanto saiu e quanto ainda sobra.',
      visual: 'goiaba',
      liberado: true,
      premium: false,
      apoio: false,
      modulos: { rotina: true, regra: true }
    }
  };
  /* O que toda marca tem, a não ser que o bloco dela diga outra coisa */
  var PADRAO = {
    autor: '@savio.rocha_', autorUrl: 'https://www.instagram.com/savio.rocha_',
    contato: 'Sávio', whatsapp: '5575988926392', pix: '75988926392',
    fonte: { nome: 'Gabarito', url: 'https://fonts.googleapis.com/css2?family=Gabarito:wght@400..900&display=swap' },
    areas: ['Faculdade', 'Carreira', 'Casa', 'Pessoal'],
    habitos: [
      { nome: 'Beber água', vezes: 7, alvo: 8, un: 'copos' },
      { nome: 'Comer bem', vezes: 5 },
      { nome: 'Fazer exercício', vezes: 1 },
      { nome: 'Estudar', vezes: 4 },
      { nome: 'Ler um pouco', vezes: 5 }
    ]
  };
  /* Domínio próprio de um cliente: 'app.cliente.com.br': 'chave' */
  var DOMINIOS = {};

  /* ─── Escolha e aplicação ─────────────────────────────────────────── */
  // PARAMETROS: usado por cópias publicadas onde o endereço não aceita "?" (ex.: 'demo&marca=goiaba')
  var qs = new URLSearchParams(location.search || window.PARAMETROS || '');
  var demo = qs.has('demo');        // no exemplo nada fica guardado no aparelho
  var ls = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { if (demo) return; try { localStorage.setItem(k, v); } catch (e) { /* sem armazenamento */ } }
  };
  var html = document.documentElement;
  var daUrl = qs.get('marca');
  if (daUrl && MARCAS[daUrl]) ls.set('fin-marca', daUrl); else daUrl = null;

  function montar(id) {
    var m = {}, k;
    for (k in PADRAO) m[k] = PADRAO[k];
    for (k in MARCAS[id]) m[k] = MARCAS[id][k];
    m.id = id;
    m.completo = m.nome + (m.sub ? ' ' + m.sub : '');
    return m;
  }
  function validar(id) { return id && MARCAS[id] ? id : null; }

  /** A marca da tela: castelinho de três camadas com ameias. */
  function logo(p) {
    return '<path d="M8 23V9h9v6h5V9h8v6h5V9h9v14z" fill="' + p.l4 + '"/><path d="M8 25h36v8H8z" fill="' + p.l2 + '"/><path d="M8 35h36v9H8z" fill="' + p.l1 + '"/>';
  }
  function css(tokens) {
    return Object.keys(tokens).map(function (k) {
      var v = '--' + k + ':' + tokens[k] + ';';
      // --tx* guardam a cor original: --text muda conforme a superfície (ver estilo.css)
      if (/^text/.test(k)) v += '--tx' + k.slice(4) + ':' + tokens[k] + ';';
      return v;
    }).join('');
  }

  var App = {
    atual: null, visual: null,
    lista: function () { return Object.keys(MARCAS); },
    visuais: function () { return Object.keys(VISUAIS).map(function (k) { return { id: k, nome: VISUAIS[k].nome, amostra: VISUAIS[k].amostra }; }); },
    existe: function (id) { return !!validar(id); },
    params: qs,
    daUrl: daUrl,
    /** Marca de quem não escolheu nenhuma: a do domínio ou a original. */
    padrao: validar(DOMINIOS[location.hostname]) || 'castelay',

    /** Troca marca e/ou visual e repinta o que já está na tela. */
    usar: function (id, visual) {
      this.atual = montar(validar(id) || 'castelay');
      this.visual = VISUAIS[visual] ? visual : this.atual.visual;
      var v = VISUAIS[this.visual];
      var st = document.getElementById('marca-css');
      if (!st) { st = document.createElement('style'); st.id = 'marca-css'; document.head.appendChild(st); }
      st.textContent = ':root{color-scheme:light;--font:"' + this.atual.fonte.nome + '",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;' + css(v.claro) + '}'
        + '[data-theme="dark"]{color-scheme:dark;' + css(v.escuro) + '}';
      if (this.atual.fonte.url && !document.getElementById('marca-fonte')) {
        var l = document.createElement('link');
        l.id = 'marca-fonte'; l.rel = 'stylesheet'; l.href = this.atual.fonte.url;
        document.head.appendChild(l);
      }
      html.setAttribute('data-marca', id);
      ls.set('fin-marca', this.atual.id);
      if (visual && VISUAIS[visual]) ls.set('fin-visual', visual); else if (visual === null && !demo) { try { localStorage.removeItem('fin-visual'); } catch (e) { /* noop */ } }
      this.pintar();
    },
    /** Preenche nome, textos, logo, ícone da aba e cor da barra do celular. */
    pintar: function () {
      var m = this.atual, escuro = html.getAttribute('data-theme') === 'dark';
      var p = VISUAIS[this.visual][escuro ? 'escuro' : 'claro'], claro = VISUAIS[this.visual].claro;
      var meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
      meta.content = p.fundo;
      var ico = document.querySelector('link[rel="icon"]');
      if (!ico) { ico = document.createElement('link'); ico.rel = 'icon'; document.head.appendChild(ico); }
      ico.href = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 52"><rect width="52" height="52" rx="10" fill="' + claro.fundo + '"/>' + logo(claro) + '</svg>');
      document.querySelectorAll('[data-logo]').forEach(function (el) { el.innerHTML = '<svg viewBox="4 5 44 43" aria-hidden="true">' + logo(p) + '</svg>'; });
      document.querySelectorAll('[data-marca-txt]').forEach(function (el) { el.textContent = m[el.dataset.marcaTxt] || ''; });
      document.querySelectorAll('[data-autor]').forEach(function (el) { el.textContent = m.autor; el.href = m.autorUrl; });
      document.querySelectorAll('[data-se]').forEach(function (el) { el.hidden = !m[el.dataset.se]; });
    },
    tema: function (escuro) { html.setAttribute('data-theme', escuro ? 'dark' : 'light'); this.pintar(); }
  };
  window.Marca = App;

  // Antes da primeira pintura: tema, privacidade e marca (evita "flash" de cor errada)
  var pref = ls.get('theme') || 'system';
  var escuro = pref === 'dark' || (pref === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  html.setAttribute('data-theme', escuro ? 'dark' : 'light');
  if (ls.get('fin-privacy') === '1') html.classList.add('privacy');
  App.usar(daUrl || validar(ls.get('fin-marca')) || App.padrao, daUrl ? null : ls.get('fin-visual'));
})();
