'use strict';
/*
 * StarkOS Launcher Novo — Fase 2, mão do teclado (núcleo puro, sem DOM).
 *
 * Origem do comportamento (nada inventado do zero):
 * - Visual/grade/atalhos: teclado estilo Xbox da shell 1.5.1
 *   (fase1/renderer/index.html, funções tec*): painel flutuante inferior,
 *   grade rígida 10 colunas + coluna de ação, QWERTY com ç, camadas
 *   Letras/Símbolos/Emojis, sugestões, acentos segurando a vogal.
 * - Digitação AO VIVO sobre app/jogo: launcher atual 1.42.7
 *   (src/keyboard.js + showKbd/hideKbd no main.js) — o foco fica no
 *   campo atrás, cada letra entra na hora, texto que já estava no campo
 *   abre selecionado (primeira letra escreve por cima, X apaga tudo,
 *   B fecha sem apagar). É o teclado do navegador/streaming que já
 *   funciona: este núcleo preserva esse contrato via eventos
 *   aoDigitar/aoApagar/aoTeclaEspecial, sem coletar-e-colar.
 * - Coleta (busca da loja, nome, PIN dentro do StarkOS): confirma com
 *   Menu/Enter e entrega a string inteira em aoConfirmar, igual à 1.5.1.
 *
 * Atalhos (selos na tela): A insere · B fecha/cancela (fecha acentos
 * antes) · X apaga (segurar = contínuo, depois palavra) · Y espaço ·
 * LT troca camada · RT Shift (toque = próxima maiúscula, 2 toques ou
 * segurar = fixa) · LB/RB cursor do texto (segurar anda) · Menu
 * confirma/envia · L3 maiúscula · View ditado (honesto: não funciona).
 *
 * Sem delay: apertar age na hora; segurar a cruzinha repete com
 * aceleração (240 ms até a 1ª repetição, depois 90→45 ms — ritmo da
 * 1.5.1 item 20). Timers injetáveis p/ teste determinístico.
 *
 * Modos: texto (sugestões 3–5 + recentes) · email (sem sugestões, base
 * com @ .com _ -, sem emojis) · senha (mascarada, sem sugestões nem
 * histórico, sem emojis) · pin (só números, grade 3×4).
 * Recentes NUNCA gravam senha/email/PIN (regra da 1.5.1).
 */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.StarkTeclado = api;
})(typeof self !== 'undefined' ? self : this, function () {

const ACENTOS = { a: 'áàâãäåæ', e: 'éèêë', i: 'íìîï', o: 'óòôõöø',
  u: 'úùûü', c: 'ç', n: 'ñ', y: 'ýÿ' };
const EMOJIS = [
  ['Rostos', '😀 😁 😂 🤣 😊 😍 😘 😎 🤔 😴 😭 😡 🥳 😇 🤯 🥺 😏 🙄 😬 🤐 🫡 🤠 🥸 😈 👻 💀 🤖 🎃 😺 🙀 😅 😆 😉 😋 😜 🤪 😝 🤑 🤗 🤭 🤫 🤥 😐 😑 😶 😒 🤥'],
  ['Gestos', '👍 👎 👏 🙏 💪 ✌️ 🤞 👌 🤙 👋 🫶 🤝 ✊ 👊 🤛 🤜 🖐️ ✋ 🖖 👈 👉 👆 👇 ☝️ ✍️ 💅 🤳 🦾 🦿 🦵 🦶 👂 👃 🧠 🦷 👀 👁️ 👅 👄 💋'],
  ['Corações', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💕 💖 💗 💓 💞 💟 ✨ ⭐ 🌟 💫 🔥 💯 💢 💥 💦 💨 💣 💬 💭 🗯️ ♠️ ♥️ ♦️ ♣️ 🃏 🎴'],
  ['Animais', '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🐛 🦋 🐌 🐞 🐜 🦟 🦗 🕷️ 🦂 🐢'],
  ['Comida', '🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🥬 🥒 🌽 🥕 🧄 🧅 🥔 🍠 🥐 🍞 🥖 🥨 🧀 🥚 🍳 🥞 🧇 🥓 🍔 🍟 🍕'],
  ['Jogos', '🎮 🕹️ 🏆 🥇 🥈 🥉 ⚽ 🏀 🏈 ⚾ 🎾 🏐 🎱 🏓 🏸 🥅 🏒 🏏 ⛳ 🏹 🎣 🤿 🥊 🥋 🎽 🛹 🛼 🛷 ⛸️ 🥌 🎿 ⛷️ 🏂 🪂 🏋️ 🤼 🤸 ⛹️ 🤺 🤾 🏌️'],
  ['Objetos', '⌚ 📱 💻 ⌨️ 🖥️ 🖨️ 🖱️ 💽 💾 💿 📀 📼 📷 📸 📹 🎥 📽️ 🎞️ 📞 ☎️ 📟 📠 📺 📻 🎙️ 🎚️ 🎛️ 🧭 ⏱️ ⏲️ ⏰ 🕰️ ⌛ ⏳ 📡 🔋 🔌 💡 🔦 🕯️ 🪔'],
  ['Natureza', '☀️ 🌤️ ⛅ 🌥️ ☁️ 🌦️ 🌧️ ⛈️ 🌩️ 🌨️ ❄️ ☃️ ⛄ 🌬️ 💨 🌪️ 🌫️ 🌈 ☂️ ☔ ⚡ 🔥 💧 🌊 🌍 🌎 🌏 🌐 🗺️ 🧭 🏔️ ⛰️ 🌋 🗻 🏕️ 🏖️ 🏜️ 🏝️ 🏞️ 🌅 🌄 🌠']];
const DICIONARIO = ('você obrigado obrigada quero jogar jogo jogos baixar vídeo musica música '
  + 'filme filmes série series episódio temporada assistir ouvir escutar buscar procurar encontrar '
  + 'abrir fechar voltar continuar começar parar pausar salvar carregar conta senha email nome '
  + 'amigo amigos mensagem mensagens comentário comentarios canal inscrever compartilhar curtir '
  + 'gostei legal muito pouco agora depois hoje amanhã ontem sempre nunca também porque quando onde '
  + 'como qual quais quanto quanta tenho temos está estão estou estamos foi foram será seria '
  + 'pode podem posso consegue ajuda ajudando problema erro travando lento rápido internet conexão '
  + 'controle teclado tela imagem som volume brilho bateria carregando atualização atualizar instalar '
  + 'desinstalar biblioteca loja preço gratis gratuito comprar pagar dinheiro trabalho casa rua '
  + 'cidade bairro escola família mãe pai irmão irmã namorada amor coração parabéns feliz aniversário '
  + 'bom dia boa tarde boa noite até logo tchau oi olá sim não talvez claro certeza verdade mentira '
  + 'desculpa perdão por favor com licença espera olha veja escuta fala aí mano cara gente '
  + 'coisa coisas lugar tempo hora horas minuto minutos segundo semana mês ano anos vida mundo '
  + 'brasil português inglês espanhol futebol time gol campeonato jogador partida vitória derrota '
  + 'corrida carro moto bicicleta ônibus avião viagem praia piscina churrasco cerveja café almoço '
  + 'jantar lanche pizza hambúrguer chocolate sorvete festa show banda cantor cantora '
  + 'dançar cantar tocar guitarra violão piano desenho pintura foto fotografia câmera '
  + 'computador celular aplicativo programa sistema janela arquivo pasta documento texto palavra '
  + 'letra número código chave porta quarto sala cozinha banheiro cama mesa cadeira sofá televisão '
  + 'geladeira fogão microondas ventilador chuva sol vento frio calor verão inverno '
  + 'primavera outono manhã madrugada segunda terça quarta quinta sexta sábado domingo '
  + 'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro '
  + 'starkos xbox playstation nintendo steam roblox minecraft fortnite youtube netflix spotify '
  + 'whatsapp instagram tiktok google chrome firefox navegador pesquisa resultado lista menu ajuste ajustes').split(' ');
const FREQUENTES = ['você', 'obrigado', 'quero', 'jogar', 'baixar'];

const norm = s => String(s || '').toLowerCase().normalize('NFD')
  .replace(/[̀-ͯ]/g, '');

function modoInferido(titulo, sub, senha, opts) {
  if (opts && opts.modo) return opts.modo;
  const t = norm((titulo || '') + ' ' + (sub || ''));
  if (senha && /\bpin\b/.test(t)) return 'pin';
  if (senha) return 'senha';
  if (/e-?mail|login|usuario/.test(t)) return 'email';
  return 'texto';
}

const ROTULOS_XBOX = { a: 'A', b: 'B', x: 'X', y: 'Y', lt: 'LT', rt: 'RT',
  lb: 'LB', rb: 'RB', menu: 'Menu', view: 'View', l3: 'L3' };

function criarTeclado(opts = {}) {
  const modo = opts.modo || 'texto';
  const aoVivo = !!opts.aoVivo;               // digita no campo atrás
  const som = opts.som || (() => {});
  const agora = opts.agora || (() => Date.now());
  const setT = opts.setTimeout || setTimeout;
  const clearT = opts.clearTimeout || clearTimeout;
  const setI = opts.setInterval || setInterval;
  const clearI = opts.clearInterval || clearInterval;
  const rotulos = { ...ROTULOS_XBOX, ...(opts.rotulos || {}) };
  let recentes = Array.isArray(opts.recentes) ? [...opts.recentes] : [];

  const est = {
    modo, aoVivo,
    valor: String(opts.valor || ''),
    cursor: Array.from(String(opts.valor || '')).length,
    // texto que já estava no campo abre selecionado (launcher atual):
    // 1ª letra escreve por cima, X apaga tudo, B fecha sem apagar.
    selecionado: !!(opts.selecionado && opts.valor),
    sel: 0, linhaAtual: 0, sugSel: -1, sugestoes: [],
    camada: 0,               // 0 letras · 1 símbolos · 2 emojis
    maiuscula: 0,            // 0 não · 1 próxima · 2 fixa
    popup: null, emojiCat: 0, emojiInicio: 0,
    ditadoMsg: '', fechado: false, ultimoL3: 0, ultimoRT: 0,
  };
  const senha = modo === 'senha' || modo === 'pin';

  // ---------- grade (rígida: linha/coluna/largura/altura declaradas) --
  function tecla(t, linha, col, o = {}) {
    return { t, linha, col, larg: o.larg || 1, alt: o.alt || 1,
      acao: o.acao || null, badge: o.badge || '',
      rotulo: o.rotulo || null, classe: o.classe || '' };
  }
  function grade() {
    const r = rotulos;
    if (modo === 'pin') {
      const g = [];
      ['123', '456', '789'].forEach((linha, li) =>
        [...linha].forEach((t, col) => g.push(tecla(t, li, col))));
      g.push(tecla('⌫', 3, 0, { acao: 'apagar', badge: r.x, rotulo: '⌫' }));
      g.push(tecla('0', 3, 1));
      g.push(tecla('Enter', 3, 2, { acao: 'enter', badge: r.menu, rotulo: '↵' }));
      return g;
    }
    const g = [], simbolos = est.camada === 1, emojis = est.camada === 2;
    if (emojis) {
      const lista = EMOJIS[est.emojiCat][1].split(' ');
      for (let li = 0; li < 4; li++) for (let col = 0; col < 10; col++) {
        const e = lista[(est.emojiInicio + li) * 10 + col];
        if (e) g.push(tecla(e, li, col, { classe: 'emoji' }));
      }
    } else {
      const linhas = simbolos
        ? ['!@#$%^&*()', '-_=+[]{}\\|', ';:\'"<>/?~`', '€£¥¢§°•·×÷']
        : ['1234567890', 'qwertyuiop', 'asdfghjklç', null];
      linhas.forEach((linha, li) => {
        if (linha === null) {           // Shift + zxcvbnm,.
          g.push(tecla('⇧', 3, 0, { acao: 'shift', badge: r.rt,
            rotulo: est.maiuscula === 2 ? '⇪' : '⇧',
            classe: est.maiuscula ? 'maiusc-on' : '' }));
          [...'zxcvbnm,.'].forEach((t, i) => g.push(tecla(t, 3, i + 1)));
          return;
        }
        [...linha].forEach((t, col) => g.push(tecla(t, li, col)));
      });
    }
    // coluna de ação à direita: Apagar altura dupla + Emojis/ABC/&123
    g.push(tecla('Apagar', 0, 10, { alt: 2, acao: 'apagar', badge: r.x,
      rotulo: '⌫ Apagar', classe: 'acao' }));
    g.push(emojis
      ? tecla('ABC', 2, 10, { alt: 2, acao: 'letras', badge: r.lt, rotulo: 'ABC', classe: 'acao' })
      : (modo === 'senha' || modo === 'email')
        ? tecla('&123', 2, 10, { alt: 2, acao: 'camada', badge: r.lt,
            rotulo: simbolos ? 'ABC' : '&123', classe: 'acao' })
        : tecla('Emojis', 2, 10, { alt: 2, acao: 'emojis',
            rotulo: '☺ Emojis', classe: 'acao' }));
    // fileira da base
    if (modo === 'email') {
      g.push(tecla('&123', 4, 0, { larg: 2, acao: 'camada', badge: r.lt,
        rotulo: simbolos ? 'ABC' : '&123', classe: 'acao larga' }));
      g.push(tecla('@', 4, 2));
      g.push(tecla('Espaço', 4, 3, { larg: 3, acao: 'espaco', badge: r.y,
        rotulo: 'Espaço', classe: 'acao larga' }));
      g.push(tecla('.com', 4, 6, { larg: 2, acao: 'texto', rotulo: '.com', classe: 'acao larga' }));
      g.push(tecla('_', 4, 8)); g.push(tecla('-', 4, 9));
      g.push(tecla('Enter', 4, 10, { acao: 'enter', badge: r.menu, rotulo: '↵', classe: 'acao' }));
    } else {
      g.push(tecla('&123', 4, 0, { larg: 2, acao: 'camada', badge: r.lt,
        rotulo: emojis || simbolos ? 'ABC' : '&123', classe: 'acao larga' }));
      g.push(tecla('Espaço', 4, 2, { larg: 5, acao: 'espaco', badge: r.y,
        rotulo: 'Espaço', classe: 'acao larga' }));
      g.push(tecla('◀', 4, 7, { acao: 'cursor-', badge: r.lb, classe: 'acao' }));
      g.push(tecla('▶', 4, 8, { acao: 'cursor+', badge: r.rb, classe: 'acao' }));
      g.push(tecla('Enter', 4, 9, { larg: 2, acao: 'enter', badge: r.menu,
        rotulo: 'Enter', classe: 'acao larga' }));
    }
    return g;
  }
  const linhasTotal = () => (modo === 'pin' ? 4 : 5);
  function barraItens() {
    if (est.camada === 2 && modo !== 'pin') return EMOJIS.map(c => c[0]);
    return est.sugestoes || [];
  }
  function barraVisivel() {
    return modo !== 'pin' && (est.camada === 2
      || (modo === 'texto' && (est.sugestoes || []).length > 0));
  }

  // ---------- sugestões (3–5, só texto; nunca senha/email/PIN) --------
  function palavraAtual() {
    const antes = Array.from(est.valor).slice(0, est.cursor).join('');
    const m = antes.match(/([A-Za-zÀ-ÿ]{1,})$/);
    return m ? { palavra: m[1], inicio: antes.length - m[1].length } : null;
  }
  function calcularSugestoes() {
    if (modo !== 'texto' || est.camada === 2) return [];
    const atual = palavraAtual();
    if (!atual) return (recentes.length ? recentes : FREQUENTES).slice(0, 5);
    const prefixo = norm(atual.palavra), vistos = new Set([prefixo]), saida = [];
    for (const fonte of [recentes, DICIONARIO])
      for (const p of fonte) {
        const n = norm(p);
        if (n.startsWith(prefixo) && !vistos.has(n)) {
          vistos.add(n); saida.push(p);
          if (saida.length >= 5) return saida;
        }
      }
    // completa até 3 com recentes/frequentes (barra nunca fica vazia
    // no modo texto — pedido: sugestões de 3 a 5 palavras)
    for (const p of [...recentes, ...FREQUENTES]) {
      if (saida.length >= 3) break;
      if (!vistos.has(norm(p))) { vistos.add(norm(p)); saida.push(p); }
    }
    return saida;
  }
  function atualizarSugestoes() {
    est.sugestoes = calcularSugestoes();
    if (est.sugSel >= barraItens().length) est.sugSel = -1;
  }
  function gravarRecentes(valor) {      // só texto; nunca senha/email/PIN
    if (modo !== 'texto') return recentes;
    const palavras = String(valor || '').toLowerCase()
      .split(/[^a-zà-ÿ0-9]+/i).filter(p => p.length >= 3);
    for (const p of palavras) recentes = [p, ...recentes.filter(x => x !== p)];
    recentes = recentes.slice(0, 24);
    if (opts.aoGravarRecentes) opts.aoGravarRecentes([...recentes]);
    return recentes;
  }

  // ---------- edição (coleta + eventos ao vivo) ------------------------
  // Ao vivo, a ordem dos eventos reproduz o launcher atual:
  // selecionado -> apagar tudo antes da 1ª letra; cada inserção vai
  // na hora pro campo atrás; apagar manda backspace(s).
  function limparSelecao(apagarNoCampo) {
    if (!est.selecionado) return;
    est.selecionado = false;
    if (apagarNoCampo) {
      est.valor = ''; est.cursor = 0;
      if (aoVivo && opts.aoApagarTudo) opts.aoApagarTudo();
    }
  }
  function inserir(t, semMaiuscula = false) {
    if (modo === 'pin' && !/^[0-9]$/.test(t)) { som('limite'); return; }
    limparSelecao(true);
    const ehLetra = /^[a-zç]$/i.test(t);
    const texto = ehLetra && est.maiuscula && !semMaiuscula
      ? t.toUpperCase() : t;
    const chars = Array.from(est.valor), novos = Array.from(texto);
    chars.splice(est.cursor, 0, ...novos);
    est.valor = chars.join(''); est.cursor += novos.length;
    if (ehLetra && est.maiuscula === 1) est.maiuscula = 0;
    est.ditadoMsg = '';
    som(texto === ' ' ? 'espaco' : 'digitar');
    if (aoVivo && opts.aoDigitar) opts.aoDigitar(texto);
    atualizarSugestoes();
  }
  function apagar(palavra = false) {
    if (est.selecionado) {             // X com seleção apaga TUDO
      limparSelecao(true); som('apagar'); atualizarSugestoes(); return;
    }
    const chars = Array.from(est.valor);
    if (est.cursor <= 0) { som('limite'); return; }
    let n = 1;
    if (palavra) {
      let i = est.cursor;
      while (i > 0 && chars[i - 1] === ' ') i--;
      while (i > 0 && chars[i - 1] !== ' ') i--;
      n = est.cursor - i;
    }
    chars.splice(est.cursor - n, n); est.cursor -= n;
    est.valor = chars.join(''); est.ditadoMsg = '';
    som('apagar');
    if (aoVivo && opts.aoApagar) opts.aoApagar(n);
    atualizarSugestoes();
  }
  function apagarFrente() {
    const chars = Array.from(est.valor);
    if (est.cursor >= chars.length) { som('limite'); return; }
    chars.splice(est.cursor, 1); est.valor = chars.join('');
    som('apagar');
    if (aoVivo && opts.aoTeclaEspecial) opts.aoTeclaEspecial('delete');
    atualizarSugestoes();
  }
  function cursorMover(d) {
    limparSelecao(false);
    const total = Array.from(est.valor).length;
    const novo = Math.max(0, Math.min(total, est.cursor + d));
    if (novo === est.cursor) { som('limite'); return; }
    est.cursor = novo; som('mover');
    if (aoVivo && opts.aoTeclaEspecial)
      opts.aoTeclaEspecial(d < 0 ? 'left' : 'right');
  }
  function confirmar() {
    if (est.fechado) return;
    const v = est.valor;
    gravarRecentes(v); pararSegurar(); est.popup = null; est.fechado = true;
    som('confirmar');
    // ao vivo: Enter cai no campo/chat que já está focado atrás
    if (aoVivo && opts.aoTeclaEspecial) opts.aoTeclaEspecial('enter');
    if (opts.aoConfirmar) opts.aoConfirmar(v);
  }
  function cancelar() {
    if (est.fechado) return;
    pararSegurar(); est.popup = null; est.fechado = true;
    som('voltar');
    if (opts.aoCancelar) opts.aoCancelar();   // B não apaga nada
  }

  // ---------- camadas / maiúscula --------------------------------------
  function irCamada(camada) {
    if (modo === 'pin') return;
    if (camada === 2 && (modo === 'senha' || modo === 'email')) return;
    est.popup = null; est.sugSel = -1; est.camada = camada; est.emojiInicio = 0;
    const g = grade();
    est.sel = Math.min(est.sel, g.length - 1);
    est.linhaAtual = g[est.sel] ? g[est.sel].linha : 0;
    som('aba'); atualizarSugestoes();
  }
  function ciclarCamada() {            // LT
    if (modo === 'pin') return;
    irCamada((modo === 'senha' || modo === 'email')
      ? (est.camada === 0 ? 1 : 0)    // senha/email: sem emojis
      : (est.camada + 1) % 3);
  }
  function maiusculaBotao() {
    est.maiuscula = (est.maiuscula + 1) % 3; som('mover');
  }
  function maiusculaL3() {
    const t = agora();
    if (est.maiuscula === 2) est.maiuscula = 0;
    else if (est.maiuscula === 1 && t - est.ultimoL3 <= 450) est.maiuscula = 2;
    else if (est.maiuscula === 1) est.maiuscula = 0;
    else est.maiuscula = 1;
    est.ultimoL3 = t; som('mover');
  }

  // ---------- sugestão / acentos ---------------------------------------
  function aplicarSugestao() {
    const s = est.sugestoes[est.sugSel]; if (!s) return;
    limparSelecao(true);
    const atual = palavraAtual(), chars = Array.from(est.valor);
    let inserido;
    if (atual) {
      const ini = Array.from(est.valor.slice(0, atual.inicio)).length;
      const apagados = est.cursor - ini;
      chars.splice(ini, apagados, ...Array.from(s + ' '));
      est.cursor = ini + Array.from(s + ' ').length;
      inserido = s + ' ';
      if (aoVivo && opts.aoApagar) opts.aoApagar(apagados);
    } else {
      chars.splice(est.cursor, 0, ...Array.from(s + ' '));
      est.cursor += Array.from(s + ' ').length;
      inserido = s + ' ';
    }
    est.valor = chars.join(''); est.sugSel = -1;
    som('digitar');
    if (aoVivo && opts.aoDigitar) opts.aoDigitar(inserido);
    atualizarSugestoes();
  }
  function abrirPopupAcentos(base, col) {
    const opcoes = [...(ACENTOS[base.toLowerCase()] || '')]
      .map(c => (est.maiuscula ? c.toUpperCase() : c));
    if (!opcoes.length) return;
    est.popup = { base, opcoes, sel: 0, col };
    som('aba');
  }
  function fecharPopup() {
    if (!est.popup) return false;
    est.popup = null; return true;
  }
  function escolherAcento() {
    const o = est.popup && est.popup.opcoes[est.popup.sel];
    if (!o) return;
    est.popup = null;
    // a vogal base já entrou no toque; o acento SUBSTITUI ela
    const chars = Array.from(est.valor);
    if (est.cursor > 0) { chars[est.cursor - 1] = o; est.valor = chars.join(''); }
    else { chars.splice(0, 0, o); est.valor = chars.join(''); est.cursor = 1; }
    if (est.maiuscula === 1) est.maiuscula = 0;
    som('digitar');
    if (aoVivo) {                      // troca a letra no campo atrás
      if (opts.aoApagar) opts.aoApagar(1);
      if (opts.aoDigitar) opts.aoDigitar(o);
    }
    atualizarSugestoes();
  }
  function ditado() {                  // preparado, NÃO finge
    est.ditadoMsg = '🎙 Ditado por voz ainda não funciona nesta versão';
    som('erro');
  }

  // ---------- navegação (cruzinha, wrap em tudo) -----------------------
  function mover(dx, dy) {
    if (est.fechado) return;
    if (est.popup) {
      if (dx) {
        const n = est.popup.opcoes.length;
        est.popup.sel = (est.popup.sel + dx + n) % n; som('mover');
      }
      return;
    }
    const g = grade(), barra = barraItens();
    if (est.sugSel >= 0) {             // foco na barra de sugestões
      if (dx && barra.length) {
        est.sugSel = (est.sugSel + dx + barra.length) % barra.length;
        if (est.camada === 2) {
          est.emojiCat = est.sugSel; est.emojiInicio = 0;
          est.sel = 0; est.linhaAtual = 0;
        }
        som('mover'); return;
      }
      if (dy > 0) {
        const chip = est.sugSel; est.sugSel = -1; est.linhaAtual = 0;
        const alvo = g.filter(k => k.linha === 0);
        est.sel = g.indexOf(alvo[Math.min(alvo.length - 1, chip + 2)]);
        if (est.sel < 0) est.sel = 0;
        som('mover'); return;
      }
      if (dy < 0) {
        est.sugSel = -1; est.linhaAtual = linhasTotal() - 1;
        const alvo = g.filter(k => k.linha <= est.linhaAtual
          && est.linhaAtual < k.linha + k.alt);
        if (alvo.length) est.sel = g.indexOf(alvo[Math.floor(alvo.length / 2)]);
        som('mover'); return;
      }
      return;
    }
    const atual = g[est.sel]; if (!atual) return;
    if (dx) {                          // wrap-around na fileira
      const naLinha = g.map((k, i) => [k, i])
        .filter(([k]) => k.linha <= est.linhaAtual
          && est.linhaAtual < k.linha + k.alt)
        .sort((a, b) => a[0].col - b[0].col);
      const pos = naLinha.findIndex(([, i]) => i === est.sel);
      est.sel = naLinha[(pos + dx + naLinha.length) % naLinha.length][1];
      som('mover'); return;
    }
    if (dy) {
      const total = linhasTotal();
      if (est.camada === 2 && dy > 0 && est.linhaAtual === 3) {
        const linhasEmoji = Math.ceil(EMOJIS[est.emojiCat][1].split(' ').length / 10);
        if (est.emojiInicio + 4 < linhasEmoji) { est.emojiInicio++; som('mover'); return; }
      }
      if (est.camada === 2 && dy < 0 && est.linhaAtual === 0 && est.emojiInicio > 0) {
        est.emojiInicio--; som('mover'); return;
      }
      let alvo = est.linhaAtual + dy;
      if (alvo < 0 || alvo >= total) {
        if (barraVisivel()) {
          est.sugSel = est.camada === 2 ? est.emojiCat : 0;
          som('mover'); return;
        }
        alvo = (alvo + total) % total;   // wrap vertical sem barra
        if (est.camada === 2) est.emojiInicio = dy > 0 ? 0
          : Math.max(0, Math.ceil(EMOJIS[est.emojiCat][1].split(' ').length / 10) - 4);
      }
      const centro = atual.col + atual.larg / 2;
      const candidatas = g.map((k, i) => [k, i])
        .filter(([k]) => k.linha <= alvo && alvo < k.linha + k.alt)
        .sort((a, b) => Math.abs(a[0].col + a[0].larg / 2 - centro)
          - Math.abs(b[0].col + b[0].larg / 2 - centro));
      if (candidatas.length) { est.sel = candidatas[0][1]; est.linhaAtual = alvo; }
      som('mover');
    }
  }

  // repetição da cruzinha: passo imediato, segurar repete acelerando
  let repTimer = null, repDir = null, repConta = 0;
  function repAgendar() {
    const espera = repConta === 0 ? 240 : Math.max(45, 90 - repConta * 10);
    repTimer = setT(() => {
      if (!repDir) return;
      repConta++; mover(repDir[0], repDir[1]); repAgendar();
    }, espera);
  }
  function segurarDirecao(dx, dy) {
    if (repDir && repDir[0] === dx && repDir[1] === dy) return;
    soltarDirecao(); repDir = [dx, dy]; repConta = 0;
    mover(dx, dy); repAgendar();
  }
  function soltarDirecao(dx, dy) {
    if (dx !== undefined && repDir && (repDir[0] !== dx || repDir[1] !== dy)) return;
    repDir = null; repConta = 0; clearT(repTimer);
  }

  // ---------- segurar botões (fontes somam: pad/evdev/mouse/tecla) -----
  const segurando = {};
  function segurarIniciar(nome, fonte, atraso, acao, intervalo) {
    let s = segurando[nome];
    if (!s) {
      s = segurando[nome] = { fontes: new Set(), timer: null, repetidor: null, conta: 0 };
      s.timer = setT(() => {
        acao(s);
        s.repetidor = setI(() => acao(s),
          typeof intervalo === 'function' ? intervalo(s) : intervalo);
      }, atraso);
    }
    if (fonte) s.fontes.add(fonte);
    return s;
  }
  function registrarFonte(nome, fonte) {
    const s = segurando[nome]; if (s && fonte) s.fontes.add(fonte);
    if (nome === 'RT' && fonte) rtFontes.add(fonte);
  }
  function soltarBotao(nome, fonte) {
    if (nome === 'RT') { soltarRT(fonte); return; }
    const s = segurando[nome]; if (!s) return;
    if (fonte) s.fontes.delete(fonte);
    if (!s.fontes.size) {
      clearT(s.timer); clearI(s.repetidor); delete segurando[nome];
    }
  }
  function pararSegurar() {
    for (const nome of Object.keys(segurando)) {
      clearT(segurando[nome].timer); clearI(segurando[nome].repetidor);
      delete segurando[nome];
    }
    rtFontes.clear(); clearT(rtTimer); rtTimer = null; soltarDirecao();
  }
  function segurarA(fonte) {
    if (est.popup || est.sugSel >= 0) return;
    const k = grade()[est.sel]; if (!k) return;
    if (k.acao === 'apagar')
      segurarIniciar('A', fonte, 450, () => apagar(true), 320);
    else if (/^[aeioucn]$/i.test(k.t) && est.camada === 0) {
      const base = k.t, col = k.col, sel = est.sel;
      segurarIniciar('A', fonte, 420, () => {
        if (!est.fechado && est.sel === sel && !est.popup)
          abrirPopupAcentos(base, col);
        soltarBotao('A', null);
        // solta o repetidor: popup abre uma vez só
        const s = segurando.A;
        if (s) { clearT(s.timer); clearI(s.repetidor); delete segurando.A; }
      }, 100000);
    }
  }
  function segurarX(fonte) {           // contínuo; depois apaga palavra
    segurarIniciar('X', fonte, 450, s => { s.conta++; apagar(s.conta > 8); }, 90);
  }
  function segurarCursor(dir, fonte) {
    segurarIniciar(dir < 0 ? 'LB' : 'RB', fonte, 400, () => cursorMover(dir), 90);
  }
  // RT: toque = próxima maiúscula; 2 toques rápidos ou segurar = fixa
  const rtFontes = new Set(); let rtTimer = null, rtAcaoFeita = false;
  function apertarRT(fonte) {
    if (fonte && rtFontes.has(fonte)) return;
    if (fonte) rtFontes.add(fonte);
    if (rtFontes.size > 1) return;
    rtAcaoFeita = false;
    const t = agora();
    if (est.maiuscula === 1 && t - (est.ultimoRT || 0) <= 450) {
      est.maiuscula = 2; rtAcaoFeita = true; som('mover'); return;
    }
    clearT(rtTimer);
    rtTimer = setT(() => { est.maiuscula = 2; rtAcaoFeita = true; som('mover'); }, 450);
  }
  function soltarRT(fonte) {
    if (fonte) rtFontes.delete(fonte);
    if (rtFontes.size) return;
    clearT(rtTimer); rtTimer = null;
    if (est.fechado) return;
    if (!rtAcaoFeita) { est.maiuscula = est.maiuscula === 0 ? 1 : 0; som('mover'); }
    est.ultimoRT = agora();
  }

  // ---------- apertar (dispatch único dos botões) ----------------------
  function teclaApertada() {           // A
    if (est.popup) { escolherAcento(); return; }
    if (est.sugSel >= 0) {
      if (est.camada === 2) { est.sugSel = -1; som('confirmar'); }
      else aplicarSugestao();
      return;
    }
    const k = grade()[est.sel]; if (!k) return;
    if (k.acao === 'enter') confirmar();
    else if (k.acao === 'apagar') apagar();
    else if (k.acao === 'espaco') inserir(' ');
    else if (k.acao === 'shift') maiusculaBotao();
    else if (k.acao === 'camada') ciclarCamada();
    else if (k.acao === 'emojis') irCamada(2);
    else if (k.acao === 'letras') irCamada(0);
    else if (k.acao === 'cursor-') cursorMover(-1);
    else if (k.acao === 'cursor+') cursorMover(1);
    else if (k.acao === 'texto') inserir(k.t, true);
    else inserir(k.t);
  }
  function apertar(botao, fonte = 'pad') {
    if (est.fechado) return;
    switch (botao) {
      case 'cima': return segurarDirecao(0, -1);
      case 'baixo': return segurarDirecao(0, 1);
      case 'esquerda': return segurarDirecao(-1, 0);
      case 'direita': return segurarDirecao(1, 0);
      case 'A': teclaApertada(); return segurarA(fonte);
      case 'B': if (fecharPopup()) { som('voltar'); return; } return cancelar();
      case 'X': fecharPopup(); apagar(); return segurarX(fonte);
      case 'Y': fecharPopup(); return inserir(' ');
      case 'LT': return ciclarCamada();
      case 'RT': return apertarRT(fonte);
      case 'LB': cursorMover(-1); return segurarCursor(-1, fonte);
      case 'RB': cursorMover(1); return segurarCursor(1, fonte);
      case 'MENU': fecharPopup(); return confirmar();
      case 'VIEW': return ditado();
      case 'L3': return maiusculaL3();
      default: return undefined;
    }
  }
  function soltar(botao, fonte = 'pad') {
    switch (botao) {
      case 'cima': return soltarDirecao(0, -1);
      case 'baixo': return soltarDirecao(0, 1);
      case 'esquerda': return soltarDirecao(-1, 0);
      case 'direita': return soltarDirecao(1, 0);
      case 'A': case 'X': case 'LB': case 'RB': case 'RT':
        return soltarBotao(botao, fonte);
      default: return undefined;
    }
  }
  // toque seco (apertar+soltar) — o jeito de testar "só cruzinha/A/B"
  function toque(botao, fonte = 'pad') { apertar(botao, fonte); soltar(botao, fonte); }

  // ---------- apresentação (texto p/ UI) --------------------------------
  function campoTexto() {              // mascarado em senha/PIN
    const chars = Array.from(est.valor);
    return senha ? chars.map(() => '•').join('') : est.valor;
  }
  function estadoTexto() {
    if (est.ditadoMsg) return est.ditadoMsg;
    if (est.popup) return 'Segure a vogal: escolha o acento · B fecha só os acentos';
    if (est.selecionado) return 'Texto selecionado: escrever substitui · X apaga tudo · B fecha sem apagar';
    if (modo === 'pin') return 'PIN: só números · Menu confirma · B cancela';
    if (modo === 'senha') return 'Senha mascarada · sem sugestões nem histórico';
    if (modo === 'email') return 'E-mail/login: sem autocorreção · @ .com _ - na base';
    if (est.maiuscula === 2) return '⇪ MAIÚSCULA FIXA ligada';
    if (est.maiuscula === 1) return '⇧ Próxima letra maiúscula';
    if (est.camada === 1) return 'Símbolos';
    if (est.camada === 2) return 'Emojis: ▲ na primeira fileira troca a categoria';
    return '';
  }
  function dicasTexto() {
    const r = rotulos;
    if (modo === 'pin')
      return `${r.a} digita · ${r.x} apaga · ${r.menu} confirma · ${r.b} cancela`;
    return `${r.lt} camada · ${r.rt}/${r.l3} maiúscula · ${r.y} espaço · `
      + `${r.x} apaga · ${r.lb}/${r.rb} cursor · ${r.menu} Enter · `
      + `${r.view} ditado · ${r.b} volta`;
  }
  function rotuloTecla(k) {
    if (k.rotulo) return k.rotulo;
    if (k.t.length === 1 && est.maiuscula && /[a-zç]/.test(k.t))
      return k.t.toUpperCase();
    return k.t;
  }

  atualizarSugestoes();
  const g0 = grade();
  est.sel = modo === 'pin' ? 0 : Math.max(0, g0.findIndex(k => k.t === 'g'));
  est.linhaAtual = g0[est.sel] ? g0[est.sel].linha : 0;

  return {
    estado: est, rotulos, grade, barraItens, barraVisivel, linhasTotal,
    mover, apertar, soltar, toque, segurarDirecao, soltarDirecao,
    inserir, apagar, apagarFrente, cursorMover, confirmar, cancelar,
    ciclarCamada, irCamada, maiusculaBotao, registrarFonte, pararSegurar,
    campoTexto, estadoTexto, dicasTexto, rotuloTecla,
    recentes: () => [...recentes],
    focada: () => grade()[est.sel] || null,
  };
}

return { criarTeclado, modoInferido, ACENTOS, EMOJIS, DICIONARIO,
  FREQUENTES, ROTULOS_XBOX };
});
