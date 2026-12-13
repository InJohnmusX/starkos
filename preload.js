const { contextBridge, ipcRenderer } = require('electron');
const call = (c, ...a) => ipcRenderer.invoke(c, ...a);

contextBridge.exposeInMainWorld('stark', {
  getConfig: () => call('config:get'),
  setConfig: c => call('config:set', c),
  scan: () => call('scan'),
  version: () => call('version'),
  launch: item => call('launch', item),
  power: what => call('power', what),
  show: () => call('show'),
  gameInfo: () => call('game:info'),
  resumeGame: () => call('game:resume'),
  closeGame: () => call('game:close'),
  getAutostart: () => call('autostart:get'),
  setAutostart: on => call('autostart:set', on),
  pickWallpaper: () => call('wallpaper:pick'),
  clearWallpaper: () => call('wallpaper:clear'),
  checkUpdate: () => call('update:check'),
  downloadUpdate: () => call('update:download'),
  installUpdate: () => call('update:install'),
  onUpdate: fn => ipcRenderer.on('update', (e, d) => fn(d)),
  onOverlay: fn => ipcRenderer.on('overlay', (e, d) => fn(d)),
  onRunning: fn => ipcRenderer.on('running', (e, d) => fn(d)),
  onOverlayInfo: fn => ipcRenderer.on('overlay-info', (e, d) => fn(d)),
  overlayAction: a => call('overlay:action', a),
  uninstall: item => call('uninstall', item),
  uninstallDone: () => call('uninstall:done'),
  onPad: fn => ipcRenderer.on('pad', (e, d) => fn(d)),
  onStatus: fn => ipcRenderer.on('status', (e, d) => fn(d)),
  onNotice: fn => ipcRenderer.on('notice', (e, d) => fn(d)),
  onOpenView: fn => ipcRenderer.on('open-view', (e, d) => fn(d)),
  shots: () => call('shots:list'),
  deleteShot: u => call('shots:delete', u),
  playtime: () => call('playtime'),
  pickPhoto: () => call('profile:pick'),
  closeAll: () => call('closeall'),
  notice: (t, x, i) => call('notice', t, x, i),
  onLibChanged: fn => ipcRenderer.on('lib-changed', () => fn()),
  kbdType: t => call('kbd:type', t),
  kbdKey: k => call('kbd:key', k),
  kbdClose: () => call('kbd:close'),
  kbdSend: t => call('kbd:send', t),
  saveClip: (u, b) => call('shots:save', u, b),
  adminReady: () => call('admin:ready'),
  adminSetup: () => call('admin:setup'),
  adminRemove: () => call('admin:remove'),
  onKbdOpen: fn => ipcRenderer.on('kbd-open', () => fn()),
  onRecStart: fn => ipcRenderer.on('rec-start', (e, o) => fn(o)),
  onRecStop: fn => ipcRenderer.on('rec-stop', () => fn()),
  recChunk: b => ipcRenderer.send('rec:chunk', b),
  recEnd: () => ipcRenderer.send('rec:end'),
  recError: m => ipcRenderer.send('rec:error', m)
});

// Avisa que a tela está respondendo (se travar, a barra do Windows volta sozinha)
setInterval(() => ipcRenderer.send('alive'), 2000);
ipcRenderer.send('alive');

contextBridge.exposeInMainWorld('starkStore', {
  get: (what, arg) => ipcRenderer.invoke('store:get', what, arg),
  icon: url => ipcRenderer.invoke('web:icon', url),
  openWeb: (key, url) => ipcRenderer.invoke('webapp:open', key, url),
  liveSource: () => ipcRenderer.invoke('live:source'),
  dlSteam: g => ipcRenderer.invoke('dl:steam', g),
  dlApp: a => ipcRenderer.invoke('dl:app', a),
  dlPause: id => ipcRenderer.invoke('dl:pause', id),
  dlResume: id => ipcRenderer.invoke('dl:resume', id),
  dlCancel: id => ipcRenderer.invoke('dl:cancel', id),
  dlClear: () => ipcRenderer.invoke('dl:clear'),
  dlList: () => ipcRenderer.invoke('dl:list'),
  onDownloads: fn => ipcRenderer.on('downloads', (e, d) => fn(d)),
  onDlDone: fn => ipcRenderer.on('dl-done', (e, d) => fn(d))
});
