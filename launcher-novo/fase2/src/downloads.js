'use strict';
/*
 * Fila de downloads — ligada ao motor que já existe no Windows, sem
 * fingir download escondido nesta fase:
 *  - Steam: pede a instalação à própria Steam (steam://install/<id>,
 *    igual ao dl:steam do launcher) e acompanha o progresso REAL pelo
 *    appmanifest (BytesDownloaded/BytesToDownload + StateFlags), igual
 *    ao acompanhamento do launcher. A Steam pode mostrar a janela de
 *    confirmação dela — isso é declarado no aviso, não escondido.
 *  - Pausar/retomar Steam: quem manda é a Steam (steam://open/downloads),
 *    igual ao dl:pause/dl:resume do launcher. Não fingimos pausar.
 *  - Cancelar Steam em andamento: steam://uninstall/<id> (igual ao
 *    dl:cancel); aguardando/confirmação: só sai da fila.
 *  - Outras fontes (epic/msstore/winget/apps): nesta fase a fila registra
 *    e responde honesto que o motor ainda não está ligado, em vez de
 *    enfileirar um download que nunca anda. (Fase 1 = home/sala/loja/
 *    página/selos + leitura da fila; motor winget/msstore é o dl:app do
 *    launcher, entra na integração seguinte.)
 *  - Downloads que a Steam já está fazendo sozinha aparecem na fila
 *    (manifest ativo), igual ao launcher detecta.
 * Persistência na pasta própria (downloads.json). Fonte normalizada
 * sempre (lição "loja desconhecida" da 1.4.6): "Steam (Brasil)" -> steam.
 */
const fs = require('fs');
const path = require('path');
const { normalizarFonte, limparPrefixoAppId } = require('./selos');
const { parseAppManifest } = require('./scan');

const ATIVOS = ['na-fila', 'baixando', 'pausado'];
const FONTES_MOTOR = ['steam']; // motor ligado nesta fase

class FilaDownloads {
  /*
   * opcoes: pastaDados, abrirExterno(url)->Promise (shell.openExternal),
   * libsSteam: () => [pastas steamapps] (do scan), aoMudar(itens)
   */
  constructor(opcoes = {}) {
    this.arq = opcoes.pastaDados ? path.join(opcoes.pastaDados, 'downloads.json') : null;
    this.abrirExterno = opcoes.abrirExterno || (async () => { throw new Error('sem abertura externa'); });
    this.libsSteam = opcoes.libsSteam || (() => []);
    this.aoMudar = opcoes.aoMudar || (() => {});
    this.itens = [];
    if (this.arq) {
      try {
        const lidos = JSON.parse(fs.readFileSync(this.arq, 'utf8'));
        if (Array.isArray(lidos)) this.itens = lidos.filter(i => i && i.id && i.fonte);
      } catch (e) { this.itens = []; }
    }
    this._timer = null;
  }

  salvar() {
    if (!this.arq) return;
    try {
      fs.mkdirSync(path.dirname(this.arq), { recursive: true });
      const tmp = this.arq + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify(this.itens.slice(-100), null, 1));
      fs.renameSync(tmp, this.arq);
    } catch (e) { /* fila em memória continua valendo */ }
  }

  publico(item) {
    return {
      id: item.id, fonte: item.fonte, fonte_id: item.fonte,
      rotulo_fonte: item.fonte === 'steam' ? 'Steam' : item.fonte,
      posicao_fila: 0, pausando: false, cancelando: false,
      codigo_erro: item.codigo_erro || '',
      app_id: item.app_id,
      nome: item.nome, capa: item.capa || '',
      estado: item.estado, ativo: ATIVOS.includes(item.estado),
      percento: item.percento || 0,
      bytes_baixados: item.bytes_baixados || 0,
      bytes_total: item.bytes_total || 0,
      velocidade_bps: item.velocidade_bps || 0,
      eta_s: item.eta_s ?? null,
      etapa: item.etapa || '', mensagem: item.mensagem || '',
      erro: item.erro || '', gratis: !!item.gratis,
      criado_em: item.criado_em || 0, atualizado_em: item.atualizado_em || 0,
      concluido_em: item.concluido_em || 0,
    };
  }

  estado() {
    this.reconciliar();
    const itens = this.itens.map(i => this.publico(i));
    const baixando = itens.find(i => i.estado === 'baixando');
    return {
      ok: true, itens,
      ativos: itens.filter(i => i.ativo).length,
      baixando: baixando ? baixando.id : null,
    };
  }

  _achar(id, fonte, appId) {
    if (id) {
      const achado = this.itens.find(i => i.id === id);
      if (achado) return achado;
    }
    if (fonte && appId) return this.itens.find(i => i.fonte === fonte && i.app_id === appId) || null;
    return null;
  }

  async acao(dados = {}) {
    const acao = String(dados.acao || '');
    if (acao === 'baixar') return this.baixar(dados);
    if (acao === 'limpar') {
      this.itens = this.itens.filter(i => ATIVOS.includes(i.estado));
      this.salvar(); this.aoMudar(this.estado().itens);
      return { ...this.estado(), aviso: 'Lista limpa.' };
    }
    const fonte = normalizarFonte(dados.fonte_id || dados.fonte || dados.origem);
    const appId = limparPrefixoAppId(dados.app_id || '');
    const item = this._achar(String(dados.id || ''), fonte, appId);
    if (!item) return { ok: false, erro: 'download não encontrado na fila' };
    if (acao === 'remover') {
      if (ATIVOS.includes(item.estado)) {
        return { ok: false, erro: 'cancele o download antes de remover da lista' };
      }
      this.itens = this.itens.filter(i => i !== item);
      this.salvar();
      return { ...this.estado(), aviso: 'Removido da lista.' };
    }
    if (acao === 'pausar' || acao === 'retomar') {
      if (item.fonte === 'steam') {
        // Igual ao launcher: pausar/retomar é na Steam; abrimos a tela
        // de downloads dela em vez de fingir um pause nosso.
        try { await this.abrirExterno('steam://open/downloads'); } catch (e) { /* segue o aviso */ }
        return {
          ...this.estado(),
          aviso: 'Quem pausa e retoma é a Steam — abri a tela de downloads dela.',
        };
      }
      return { ok: false, erro: 'pausar/retomar ainda não está ligado para esta fonte no launcher novo' };
    }
    if (acao === 'cancelar') {
      if (item.fonte === 'steam' && item.estado === 'baixando') {
        try { await this.abrirExterno('steam://uninstall/' + item.app_id); } catch (e) { /* segue */ }
      }
      item.estado = 'cancelado';
      item.etapa = 'cancelado';
      item.atualizado_em = Math.floor(Date.now() / 1000);
      this.salvar(); this.aoMudar(this.estado().itens);
      return { ...this.estado(), aviso: 'Download cancelado.' };
    }
    return { ok: false, erro: 'ação de download desconhecida: ' + (acao || '(vazia)') };
  }

  async baixar(dados = {}) {
    // Aceita fonte_id/fonte/origem em qualquer formato (regressão 1.4.6).
    let fonte = '';
    for (const cand of [dados.fonte_id, dados.fonte, dados.origem]) {
      fonte = normalizarFonte(cand);
      if (fonte) break;
    }
    if (!fonte && dados.steam_id) fonte = 'steam';
    const appId = limparPrefixoAppId(dados.app_id || dados.steam_id || dados.id || '');
    const nome = String(dados.nome || 'Jogo').slice(0, 120);
    if (!fonte) return { ok: false, erro: 'loja desconhecida', codigo: 'DL-INVALIDO' };
    if (fonte === 'steam' && !/^\d{1,10}$/.test(appId)) {
      return { ok: false, erro: 'pedido de download inválido', codigo: 'DL-INVALIDO' };
    }
    if (!FONTES_MOTOR.includes(fonte)) {
      return {
        ok: false, codigo: 'fase1-nao-ligado',
        erro: `baixar pela ${fonte} ainda não está ligado no launcher novo (Fase 1). `
          + 'Use a loja dona por enquanto — nada foi enfileirado.',
      };
    }
    const existente = this._achar('', fonte, appId);
    if (existente && ATIVOS.includes(existente.estado)) {
      return { ...this.estado(), id: existente.id, ja_na_fila: true, item: this.publico(existente) };
    }
    // Já instalado de verdade? O manifest prova; não rebaixa.
    const man = this._manifestSteam(appId);
    if (man && (man.stateFlags & 4) && !(man.stateFlags & 1024)) {
      return { ...this.estado(), ja_instalado: true, aviso: nome + ' já está instalado.' };
    }
    const agora = Math.floor(Date.now() / 1000);
    const item = existente || { id: fonte + ':' + appId, criado_em: agora };
    Object.assign(item, {
      fonte, app_id: appId, nome, capa: String(dados.capa || ''),
      estado: 'na-fila', etapa: 'pedindo à Steam', erro: '', mensagem: '',
      percento: item.percento || 0,
      bytes_baixados: item.bytes_baixados || 0,
      bytes_total: Number(dados.tamanho_total) || item.bytes_total || 0,
      velocidade_bps: 0, eta_s: null, gratis: !!dados.gratis,
      atualizado_em: agora, concluido_em: 0,
    });
    if (!existente) this.itens.push(item);
    this.salvar();
    try {
      await this.abrirExterno('steam://install/' + appId);
    } catch (e) {
      item.estado = 'erro';
      item.erro = 'não consegui pedir a instalação à Steam. A Steam está instalada?';
      item.atualizado_em = Math.floor(Date.now() / 1000);
      this.salvar();
      return { ok: false, erro: item.erro, ...this.estado() };
    }
    this._acompanhar();
    this.aoMudar(this.estado().itens);
    return {
      ...this.estado(), id: item.id, item: this.publico(item),
      aviso: 'Pedi a instalação à Steam. Se ela pedir confirmação, confirme lá; '
        + 'o progresso aparece aqui em Downloads.',
    };
  }

  _manifestSteam(appId) {
    for (const lib of this.libsSteam() || []) {
      try {
        const t = fs.readFileSync(path.join(lib, `appmanifest_${appId}.acf`), 'utf8');
        return { ...parseAppManifest(t), lib };
      } catch (e) { /* tenta a próxima biblioteca */ }
    }
    return null;
  }

  /*
   * Reconcilia a fila com os manifests reais + detecta download que a
   * Steam já está fazendo sozinha. É a leitura honesta da fila: estado
   * vem do disco, não de otimismo.
   */
  reconciliar() {
    let mudou = false;
    const agora = Math.floor(Date.now() / 1000);
    for (const item of this.itens) {
      if (item.fonte !== 'steam' || !ATIVOS.includes(item.estado)) continue;
      const man = this._manifestSteam(item.app_id);
      if (!man) continue; // ainda aguardando confirmação na Steam
      // Manifest sem bytes = posse registrada, não download andando:
      // não vira "Baixando 0%" (selo Adquirido continua valendo).
      if (!(man.bytesToDownload || man.bytesToStage)) continue;
      const total = man.bytesToDownload || man.bytesToStage || item.bytes_total || 0;
      const feito = man.bytesDownloaded || man.bytesStaged || 0;
      if (total) item.bytes_total = total;
      if (feito) item.bytes_baixados = feito;
      const instalado = !!(man.stateFlags & 4);
      const atualizando = !!(man.stateFlags & 1024); // update required
      if (instalado && !atualizando && (!total || feito >= total)) {
        item.estado = 'concluido'; item.percento = 100; item.etapa = 'pronto';
        item.concluido_em = agora; mudou = true;
      } else {
        item.estado = 'baixando';
        item.etapa = instalado ? 'atualizando' : 'baixando';
        item.percento = total ? Math.min(99, Math.floor(100 * feito / total)) : item.percento || 0;
        mudou = true;
      }
      item.atualizado_em = agora;
    }
    // Download ativo na Steam que não passou pela nossa fila entra nela.
    for (const lib of this.libsSteam() || []) {
      let arquivos = [];
      try { arquivos = fs.readdirSync(lib); } catch (e) { continue; }
      for (const f of arquivos) {
        const m = f.match(/^appmanifest_(\d+)\.acf$/i);
        if (!m || m[1] === '228980') continue;
        if (this._achar('', 'steam', m[1])) continue;
        let man;
        try { man = parseAppManifest(fs.readFileSync(path.join(lib, f), 'utf8')); } catch (e) { continue; }
        if (!man.name || /(redistributable|steamworks|steam linux runtime|proton)/i.test(man.name)) continue;
        const total = man.bytesToDownload || man.bytesToStage || 0;
        // Só é download ativo com bytes p/ baixar; manifest sem bytes
        // é adquirido aguardando, não "Baixando 0%".
        const baixando = total > 0
          && (!(man.stateFlags & 4) || !!(man.stateFlags & 1024));
        if (!baixando) continue;
        const feito = man.bytesDownloaded || man.bytesStaged || 0;
        this.itens.push({
          id: 'steam:' + m[1], fonte: 'steam', app_id: m[1], nome: man.name,
          capa: '', estado: 'baixando', etapa: 'baixando', erro: '', mensagem: '',
          percento: total ? Math.min(99, Math.floor(100 * feito / total)) : 0,
          bytes_baixados: feito, bytes_total: total, velocidade_bps: 0,
          eta_s: null, gratis: false, criado_em: agora, atualizado_em: agora,
          concluido_em: 0, detectado: true,
        });
        mudou = true;
      }
    }
    if (mudou) this.salvar();
    return mudou;
  }

  _acompanhar() {
    if (this._timer) return;
    this._timer = setInterval(() => {
      const mudou = this.reconciliar();
      if (mudou) this.aoMudar(this.estado().itens);
      if (!this.itens.some(i => ATIVOS.includes(i.estado))) {
        clearInterval(this._timer);
        this._timer = null;
      }
    }, 2000);
    if (this._timer.unref) this._timer.unref();
  }
}

module.exports = { FilaDownloads, ATIVOS, FONTES_MOTOR };
