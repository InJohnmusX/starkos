// Tela de atualização estilo console: o fluxo inteiro acontece aqui dentro,
// sem cair na área de trabalho do Windows. Quem cobre a troca de processo é
// a tela de cobertura separada (atualizando.ps1, ver main.js).
(function () {
  const $ = id => document.getElementById(id);
  const root = $('updScreen');
  if (!root || !window.stark) return;
  const S = window.stark;
  let open = false, busy = false, version = '', phase = '';
  const STAGES = [['verificando', 'Verificando'], ['baixando', 'Baixando'], ['preparando', 'Preparando'], ['instalando', 'Instalando'], ['reiniciando', 'Reiniciando'], ['concluido', 'Concluído']];
  const fmtMB = n => !n ? '' : (n / 1048576).toFixed(n >= 104857600 ? 0 : 1).replace('.', ',') + ' MB';
  function stages(cur) {
    const idx = STAGES.findIndex(s => s[0] === cur);
    $('updStages').innerHTML = STAGES.map((s, i) =>
      '<span class="updstage' + (i < idx || cur === 'concluido' ? ' done' : i === idx ? ' on' : '') + '">' + s[1] + '</span>').join('');
  }
  function buttons(list) {
    const box = $('updBtns'); box.innerHTML = '';
    (list || []).forEach(b => {
      const el = document.createElement('button');
      el.className = 'nav' + (b.primary ? ' primary' : '');
      el.textContent = b.label;
      el.onclick = () => b.fn && b.fn();
      box.appendChild(el);
    });
    const first = box.querySelector('button');
    if (first && window.__starkSetFocus) window.__starkSetFocus(first, true);
    else if (first) first.focus();
  }
  function show(o) {
    open = true; phase = o.phase || phase;
    root.hidden = false;
    if (o.version) version = o.version;
    $('updTitle').textContent = o.title;
    $('updVer').textContent = o.ver || (version ? 'Versão ' + version : '');
    stages(o.stage || phase);
    const bar = $('updBar');
    bar.classList.toggle('indet', o.percent == null);
    bar.querySelector('i').style.width = o.percent == null ? '' : Math.max(0, Math.min(100, o.percent)) + '%';
    $('updInfo').textContent = o.info || '';
    const notes = $('updNotes');
    notes.hidden = !o.notes; notes.textContent = o.notes || '';
    $('updWarn').textContent = o.warn || '';
    buttons(o.buttons);
  }
  function close() { open = false; busy = false; root.hidden = true; if (window.__starkRestoreFocus) window.__starkRestoreFocus(); }
  function later() { close(); }
  async function notes(v) {
    try { return window.__starkUpdateNotes ? await window.__starkUpdateNotes(v) : ''; } catch (e) { return ''; }
  }
  const api = {
    isOpen: () => open,
    closeIfIdle: () => { if (open && !busy) { close(); return true; } return false; },
    check() {
      busy = true;
      show({ phase: 'verificando', stage: 'verificando', title: 'Verificando atualizações', ver: 'Procurando uma versão nova do StarkOS…', percent: null, info: 'Isso leva só alguns segundos.' });
      S.checkUpdate();
    },
    async handle(d) {
      if (!d) return false;
      if (d.state === 'verificando') { busy = true; show({ phase: 'verificando', stage: 'verificando', title: 'Verificando atualizações', percent: null, info: 'Procurando uma versão nova do StarkOS…' }); return true; }
      if (d.state === 'disponivel') {
        busy = false; version = d.version || version;
        const n = await notes(version);
        show({ phase: 'disponivel', stage: 'baixando', title: 'Atualização disponível', version,
          ver: 'StarkOS ' + version + (d.size ? ' · ' + fmtMB(d.size) : ''), percent: 0,
          info: 'Baixe agora e o StarkOS cuida do resto, sem sair desta tela.', notes: n || d.notes || '',
          buttons: [
            { label: 'Atualizar agora', primary: true, fn: () => { busy = true; show({ phase: 'baixando', stage: 'baixando', title: 'Baixando a atualização', version, percent: 0, info: 'Preparando o download…' }); S.downloadUpdate(); } },
            { label: 'Depois', fn: later }
          ] });
        return true;
      }
      if (d.state === 'baixando') {
        if (!open && !busy) return false; // download em segundo plano: aba Downloads acompanha
        busy = true;
        const pct = Math.round(d.percent || 0);
        const size = d.total ? fmtMB(d.done) + ' de ' + fmtMB(d.total) : '';
        const speed = d.speed ? ' · ' + fmtMB(d.speed) + '/s' : '';
        show({ phase: 'baixando', stage: 'baixando', title: 'Baixando a atualização', version: d.version || version,
          percent: pct, info: pct + '%' + (size ? ' · ' + size : '') + speed,
          warn: 'Pode continuar usando o StarkOS; eu aviso quando terminar.',
          buttons: [{ label: 'Continuar em segundo plano', fn: () => { busy = false; close(); } }] });
        return true;
      }
      if (d.state === 'pronta') {
        busy = false; version = d.version || version;
        const n = await notes(version);
        show({ phase: 'preparando', stage: 'preparando', title: 'Pronto para instalar', version,
          ver: 'StarkOS ' + version, percent: 100,
          info: 'O StarkOS vai reiniciar e terminar a instalação nesta mesma tela.',
          notes: n || d.notes || '', warn: 'Não desligue o PC durante a instalação.',
          buttons: [
            { label: 'Instalar e reiniciar', primary: true, fn: () => api.installing() },
            { label: 'Depois', fn: later }
          ] });
        return true;
      }
      if (d.state === 'instalando' || d.state === 'reiniciando') { api.installing(d.state); return true; }
      if (d.state === 'concluido') {
        busy = false;
        show({ phase: 'concluido', stage: 'concluido', title: 'StarkOS atualizado!', version: d.version || version,
          ver: d.version ? 'Agora na versão ' + d.version : '', percent: 100, info: 'Tudo pronto. Bom jogo!',
          buttons: [{ label: 'Continuar', primary: true, fn: close }] });
        return true;
      }
      if (d.state === 'nada') {
        if (!open) return false;
        busy = false;
        show({ phase: 'nada', stage: 'concluido', title: 'StarkOS atualizado', percent: 100,
          info: 'Você já está na versão mais nova.', buttons: [{ label: 'OK', primary: true, fn: close }] });
        return true;
      }
      if (d.state === 'erro') {
        if (!open && !busy) return false;
        busy = false;
        show({ phase: 'erro', stage: d.phase === 'baixando' ? 'baixando' : 'verificando',
          title: 'Não deu para atualizar agora', percent: null,
          info: d.msg || 'Confira a internet e tente de novo. Nada foi alterado no seu StarkOS.',
          buttons: [
            { label: 'Tentar de novo', primary: true, fn: () => api.check() },
            { label: 'Fechar', fn: close }
          ] });
        return true;
      }
      return false;
    },
    installing(stage) {
      busy = true;
      show({ phase: stage || 'instalando', stage: stage || 'instalando',
        title: stage === 'reiniciando' ? 'Reiniciando o StarkOS' : 'Atualizando o StarkOS',
        version, percent: null,
        info: 'Instalando a versão nova e voltando para a tela inicial.',
        warn: 'Não desligue o PC. A área de trabalho do Windows não aparece: esta tela cobre tudo até o StarkOS novo abrir.' });
      if (!stage) S.installUpdate();
    },
    restarting() {
      busy = true;
      show({ phase: 'reiniciando', stage: 'reiniciando', title: 'Reiniciando o StarkOS', percent: null,
        info: 'Um instante: já volta para a tela inicial.', warn: 'Não desligue o PC.' });
    }
  };
  window.StarkUpdate = api;
})();
