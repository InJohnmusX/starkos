'use strict';
/*
 * Estado local do StarkOS Novo (pasta própria, ao lado do 1.42.7 — nada
 * aqui lê nem escreve nos arquivos do launcher atual):
 *  - config.json: cor, gamerpic, pins (Fixados), recentes, home-config
 *    (clima, papel de parede, snap...), desejos da loja, descanso.
 *  - conta.json: conta/perfil StarkOS local (gamertag, nome, foto,
 *    compras provadas por manifest). Credencial NUNCA em texto puro:
 *    guarda só hash scrypt com sal; a shell manda a credencial e aqui
 *    confere. Sem nuvem nesta fase — declarado, não fingido.
 * Escrita atômica (tmp + rename) p/ não corromper se fechar no meio.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function lerJson(arquivo, padrao) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch (e) { return padrao; }
}
function gravarJson(arquivo, dados) {
  try {
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    const tmp = arquivo + '.tmp-' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(dados, null, 1));
    fs.renameSync(tmp, arquivo);
    return true;
  } catch (e) { return false; }
}

const CONFIG_PADRAO = () => ({
  cor: 'rosa', gamerpic: 'J', pins: [], recentes: [],
  home_config: {
    clima: { ativo: true, cidade: 'São Paulo', latitude: -23.5505, longitude: -46.6333 },
  },
  desejos: [], descanso: { auto_min: 0, tela_config: '' },
});

class Estado {
  constructor(pastaDados) {
    this.pasta = pastaDados;
    this.arqConfig = path.join(pastaDados, 'config.json');
    this.arqConta = path.join(pastaDados, 'conta.json');
    this.config = { ...CONFIG_PADRAO(), ...(lerJson(this.arqConfig, {}) || {}) };
    if (!Array.isArray(this.config.pins)) this.config.pins = [];
    if (!Array.isArray(this.config.recentes)) this.config.recentes = [];
    if (!Array.isArray(this.config.desejos)) this.config.desejos = [];
    this.conta = lerJson(this.arqConta, null) || { atual: null, convidado: false, contas: {} };
    if (!this.conta.contas || typeof this.conta.contas !== 'object') this.conta.contas = {};
  }

  salvarConfig() { return gravarJson(this.arqConfig, this.config); }
  salvarConta() { return gravarJson(this.arqConta, this.conta); }

  /* ----- pins / recentes (contrato da shell 1.5.1) ----- */
  pin(dados = {}) {
    const id = String(dados.id || '');
    if (!id) return { ok: false, erro: 'pin inválido' };
    const pins = this.config.pins;
    const pos = pins.indexOf(id);
    const acao = dados.acao || (pos >= 0 ? 'desfixar' : 'fixar');
    if (acao === 'mover') {
      if (pos < 0) return { ok: false, erro: 'não está fixado' };
      const destino = pos + (Number(dados.direcao) < 0 ? -1 : 1);
      if (destino < 0 || destino >= pins.length) {
        return { ok: true, fixado: true, moveu: false, pins: [...pins] };
      }
      [pins[pos], pins[destino]] = [pins[destino], pins[pos]];
      this.salvarConfig();
      return { ok: true, fixado: true, moveu: true, posicao: destino, pins: [...pins] };
    }
    if (acao === 'fixar') {
      if (pos >= 0) return { ok: true, fixado: true, posicao: pos, pins: [...pins] };
      const onde = Number.isInteger(dados.posicao)
        ? Math.max(0, Math.min(pins.length, dados.posicao)) : pins.length;
      pins.splice(onde, 0, id);
      this.salvarConfig();
      return { ok: true, fixado: true, posicao: onde, pins: [...pins] };
    }
    // desfixar (toggle sem acao também cai aqui quando já estava fixado)
    if (pos >= 0) pins.splice(pos, 1);
    this.salvarConfig();
    return { ok: true, fixado: false, pins: [...pins] };
  }

  recente(dados = {}) {
    const nome = String(dados.nome || '').trim();
    if (!nome) return { ok: false, erro: 'sem nome' };
    this.config.recentes = [nome, ...this.config.recentes.filter(n => n !== nome)].slice(0, 24);
    this.salvarConfig();
    // Recente COM capa: o perfil lista jogados com a foto do jogo.
    this.registrarJogado(dados);
    return { ok: true, recentes: [...this.config.recentes] };
  }

  /* Jogado na conta atual (perfil): nome + capa/foto + chave p/
   * reabrir. Sem conta aberta, não registra em ninguém. Tempo só
   * soma quando alguém medir de verdade (segundos), nunca inventado. */
  registrarJogado(dados = {}) {
    const atual = this.conta.contas[this.conta.atual || ''];
    const nome = String(dados.nome || '').trim();
    if (!atual || !nome) return false;
    if (!Array.isArray(atual.jogados)) atual.jogados = [];
    const chave = String(dados.chave || dados.caminho || '');
    const steamId = String(dados.steam_id || dados.appid || '');
    const existente = atual.jogados.find(j => j.nome === nome
      || (chave && j.chave === chave)
      || (steamId && String(j.steam_id || '') === steamId));
    const agora = Math.floor(Date.now() / 1000);
    if (existente) {
      existente.vezes = (existente.vezes || 1) + 1;
      existente.ultimo = agora;
      for (const campo of ['capa', 'capa_vertical', 'hero', 'plataforma', 'app']) {
        if (dados[campo]) existente[campo] = String(dados[campo]);
      }
      if (chave) existente.chave = chave;
      if (steamId) existente.steam_id = steamId;
      if (dados.icone != null) existente.icone = !!dados.icone;
      atual.jogados = [existente,
        ...atual.jogados.filter(j => j !== existente)];
    } else {
      atual.jogados.unshift({
        nome, capa: String(dados.capa || ''),
        capa_vertical: String(dados.capa_vertical || dados.capa || ''),
        hero: String(dados.hero || ''), steam_id: steamId, chave,
        plataforma: String(dados.plataforma || ''),
        app: String(dados.app || ''), icone: !!dados.icone,
        tipo: dados.tipo === 'app' ? 'app' : 'jogo',
        vezes: 1, segundos: 0, ultimo: agora,
      });
    }
    atual.jogados = atual.jogados.slice(0, 60);
    this.salvarConta();
    return true;
  }

  /* ----- desejos da loja (não é prova de posse) ----- */
  desejo(dados = {}) {
    const id = String(dados.id || (dados.steam_id ? 'steam:' + dados.steam_id : ''));
    if (!id) return { ok: false, erro: 'pedido inválido' };
    const era = this.config.desejos.some(d => d.id === id);
    const quer = dados.acao ? dados.acao === 'adicionar' : dados.desejado !== false;
    if (quer && !era) {
      this.config.desejos.push({
        id, steam_id: String(dados.steam_id || ''), nome: String(dados.nome || ''),
        preco_quando_marcou: dados.preco_quando_marcou ?? null,
        quando: Math.floor(Date.now() / 1000),
      });
    } else if (!quer && era) {
      this.config.desejos = this.config.desejos.filter(d => d.id !== id);
    }
    this.salvarConfig();
    return { ok: true, desejado: quer, desejos: this.listaDesejos() };
  }
  listaDesejos() { return this.config.desejos.map(d => ({ ...d })); }

  /* ----- conta local ----- */
  _hashCredencial(cred, sal) {
    return crypto.scryptSync(String(cred), sal, 32).toString('hex');
  }
  _confereCredencial(conta, cred) {
    if (!conta.cred_hash) return true; // conta sem credencial definida
    if (!cred) return false;
    const esperado = Buffer.from(conta.cred_hash, 'hex');
    const recebido = Buffer.from(this._hashCredencial(cred, conta.cred_sal), 'hex');
    return esperado.length === recebido.length && crypto.timingSafeEqual(esperado, recebido);
  }
  _contaPublica(c, completa = false) {
    if (!c) return null;
    // Contrato da shell: compras = objetos {item_id, estado, nome, loja,
    // quando}. Internamente guardamos só a chave provada ("steam:123");
    // aqui traduzimos sem inventar nome/preço que não temos.
    const compras = (Array.isArray(c.compras) ? c.compras : []).map(x => {
      if (x && typeof x === 'object') return { ...x };
      const chave = String(x || '');
      const fonte = chave.split(':')[0];
      return {
        item_id: chave, estado: 'provada-manifest',
        nome: chave, loja: fonte === 'steam' ? 'Steam'
          : fonte === 'epic' ? 'Epic Games' : fonte || 'Stark Store',
        quando: 0,
      };
    });
    const mensagens = Array.isArray(c.mensagens) ? c.mensagens : [];
    const pub = {
      id: c.id, gamertag: c.gamertag,
      nome_exibicao: c.nome_exibicao || c.gamertag,
      nome_pessoal: c.nome_pessoal || '',
      foto: c.foto || '', tem_credencial: !!c.cred_hash,
      compras, mensagens,
      mensagens_nao_lidas: mensagens.filter(m => m && !m.lida).length,
      total_compras: compras.length,
      // Jogados reais da conta (com capa); tempo só o medido (0 se
      // ninguém mediu ainda — honesto, nunca inventado).
      total_jogos: (c.jogados || []).filter(j => j.tipo !== 'app').length,
      total_apps: (c.jogados || []).filter(j => j.tipo === 'app').length,
      segundos_jogados: (c.jogados || [])
        .reduce((soma, j) => soma + (j.segundos || 0), 0),
      biblioteca: [],
      jogados: (c.jogados || []).map(j => ({ ...j })),
      resumo_semana: this._resumoSemana(c),
    };
    if (completa) pub.criada_em = c.criada_em || 0;
    return pub;
  }
  _resumoSemana(c) {
    const jogados = Array.isArray(c.jogados) ? c.jogados : [];
    const agora = new Date();
    const inicio = new Date(agora); inicio.setDate(inicio.getDate() - 6);
    const diaIso = d => d.toISOString().slice(0, 10);
    const limite = Math.floor(inicio.setHours(0, 0, 0, 0) / 1000);
    const daSemana = jogados.filter(j => (j.ultimo || 0) >= limite);
    if (!daSemana.length) {
      return { tem_uso: false, inicio_dia: diaIso(inicio),
        fim_dia: diaIso(agora), segundos: 0, capturas_novas: 0, dias: [] };
    }
    const dias = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(agora); d.setDate(d.getDate() - i);
      const iso = diaIso(d);
      dias.push({ dia: iso, segundos: jogados
        .filter(j => j.ultimo
          && diaIso(new Date(j.ultimo * 1000)) === iso)
        .reduce((soma, j) => soma + (j.segundos || 0), 0) });
    }
    const maisUsado = [...daSemana]
      .sort((a, b) => (b.segundos || 0) - (a.segundos || 0)
        || (b.vezes || 0) - (a.vezes || 0))[0];
    return { tem_uso: true, inicio_dia: diaIso(inicio),
      fim_dia: diaIso(agora),
      segundos: daSemana.reduce((s, j) => s + (j.segundos || 0), 0),
      segundos_jogos: daSemana.filter(j => j.tipo !== 'app')
        .reduce((s, j) => s + (j.segundos || 0), 0),
      segundos_apps: daSemana.filter(j => j.tipo === 'app')
        .reduce((s, j) => s + (j.segundos || 0), 0),
      mais_usado: maisUsado ? { nome: maisUsado.nome,
        segundos: maisUsado.segundos || 0, vezes: maisUsado.vezes || 1,
        tipo: maisUsado.tipo || 'jogo' } : null,
      capturas_novas: 0, dias };
  }
  contaEstado() {
    const atual = this.conta.contas[this.conta.atual || ''] || null;
    return {
      ok: true, rapido: false, schema: 1,
      tem_conta: Object.keys(this.conta.contas).length > 0,
      convidado: !!this.conta.convidado && !atual,
      atual: this._contaPublica(atual, true),
      compras_pendentes: [],
      contas: Object.values(this.conta.contas)
        .sort((a, b) => a.gamertag.toLowerCase().localeCompare(b.gamertag.toLowerCase()))
        .map(c => this._contaPublica(c)),
      // Steam conectada de verdade exige detectar login no PC; nesta fase
      // não afirmamos nada sem prova (ver RELATORIO.md).
      steam_conectada: {
        estado: 'nao-verificado', instalada: false, detectada: false,
        logada: false, nome: '', conta: '', conta_vinculada: '',
        vinculada_registrada: false, vinculada_a_conta: false,
      },
    };
  }
  contaAcao(dados = {}) {
    const acao = String(dados.acao || '');
    const atual = this.conta.contas[this.conta.atual || ''] || null;
    switch (acao) {
      case 'criar': {
        const gt = String(dados.gamertag || '').trim().slice(0, 24);
        if (!gt) return { ok: false, erro: 'escolha um nome de jogador' };
        if (Object.values(this.conta.contas).some(c => c.gamertag.toLowerCase() === gt.toLowerCase())) {
          return { ok: false, erro: 'já existe uma conta com esse nome neste PC' };
        }
        const id = 'conta-' + crypto.randomBytes(6).toString('hex');
        const conta = {
          id, gamertag: gt,
          nome_exibicao: String(dados.nome_exibicao || gt).trim().slice(0, 40) || gt,
          nome_pessoal: String(dados.nome_pessoal || '').trim().slice(0, 60),
          foto: String(dados.foto || ''), compras: [], mensagens: [],
          criada_em: Math.floor(Date.now() / 1000),
        };
        if (dados.credencial) {
          conta.cred_sal = crypto.randomBytes(16).toString('hex');
          conta.cred_hash = this._hashCredencial(dados.credencial, conta.cred_sal);
        }
        this.conta.contas[id] = conta;
        this.conta.atual = id;
        this.conta.convidado = false;
        this.salvarConta();
        return this.contaEstado();
      }
      case 'entrar': {
        const conta = this.conta.contas[String(dados.id || '')];
        if (!conta) return { ok: false, erro: 'conta não encontrada' };
        if (!this._confereCredencial(conta, dados.credencial)) {
          return { ok: false, erro: 'credencial errada' };
        }
        this.conta.atual = conta.id;
        this.conta.convidado = false;
        this.salvarConta();
        return this.contaEstado();
      }
      case 'sair':
        this.conta.atual = null;
        this.salvarConta();
        return this.contaEstado();
      case 'convidado':
        this.conta.atual = null;
        this.conta.convidado = true;
        this.salvarConta();
        return this.contaEstado();
      case 'atualizar': {
        if (!atual) return { ok: false, erro: 'nenhuma conta aberta' };
        if (dados.nome_exibicao != null) atual.nome_exibicao = String(dados.nome_exibicao).trim().slice(0, 40) || atual.gamertag;
        if (dados.nome_pessoal != null) atual.nome_pessoal = String(dados.nome_pessoal).trim().slice(0, 60);
        if (dados.foto != null) atual.foto = String(dados.foto);
        this.salvarConta();
        return this.contaEstado();
      }
      case 'trocar-credencial': {
        if (!atual) return { ok: false, erro: 'nenhuma conta aberta' };
        if (!this._confereCredencial(atual, dados.credencial_atual)) {
          return { ok: false, erro: 'credencial atual errada' };
        }
        if (dados.nova_credencial) {
          atual.cred_sal = crypto.randomBytes(16).toString('hex');
          atual.cred_hash = this._hashCredencial(dados.nova_credencial, atual.cred_sal);
        } else { delete atual.cred_hash; delete atual.cred_sal; }
        this.salvarConta();
        return this.contaEstado();
      }
      case 'remover': {
        if (!atual) return { ok: false, erro: 'nenhuma conta aberta' };
        if (!this._confereCredencial(atual, dados.credencial)) {
          return { ok: false, erro: 'credencial errada' };
        }
        delete this.conta.contas[atual.id];
        this.conta.atual = null;
        this.salvarConta();
        return this.contaEstado();
      }
      case 'mensagens-lidas': {
        if (atual && Array.isArray(atual.mensagens)) {
          for (const m of atual.mensagens) m.lida = true;
          this.salvarConta();
        }
        return this.contaEstado();
      }
      case 'vincular-steam':
        // Sem prova de login Steam nesta fase: não finge vínculo.
        return { ok: false, erro: 'vincular a Steam ainda não está ligado no launcher novo (Fase 1)', codigo: 'fase1-nao-ligado' };
      default:
        return { ok: false, erro: 'ação de conta desconhecida: ' + (acao || '(vazia)') };
    }
  }

  /* Registra compra SOMENTE a partir de prova real (manifest da loja).
   * Chamado pelo adaptador após o scan; nunca a partir de clique em
   * "baixar"/"comprar" nem da lista de desejos. */
  registrarComprasProvadas(chaves) {
    const atual = this.conta.contas[this.conta.atual || ''];
    if (!atual) return false;
    if (!Array.isArray(atual.compras)) atual.compras = [];
    let mudou = false;
    for (const chave of chaves || []) {
      if (chave && !atual.compras.includes(chave)) { atual.compras.push(chave); mudou = true; }
    }
    if (mudou) this.salvarConta();
    return mudou;
  }
}

module.exports = { Estado, lerJson, gravarJson, CONFIG_PADRAO };
