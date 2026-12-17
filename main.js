const { app, BrowserWindow, ipcMain, shell, globalShortcut, Tray, Menu, nativeImage, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { exec, execFile, spawn } = require('child_process');
const { pathToFileURL } = require('url');
const estrelas = require('./estrelas');

// ---------- Registro de erros ----------
function log(msg) {
  try { fs.appendFileSync(path.join(app.getPath('userData'), 'registro.txt'), new Date().toISOString() + '  ' + msg + '\n'); } catch (e) {}
}
process.on('uncaughtException', err => {
  log('ERRO: ' + (err && err.stack || err));
  try { problem('Erro interno do StarkOS', err && err.stack || err); } catch (e) {}
});
process.on('unhandledRejection', err => { log('ERRO (promessa): ' + (err && err.stack || err)); try { problem('Erro interno do StarkOS', err && err.stack || err); } catch (e) {} });

let autoUpdater = null;
let consoleApi = null; // integração console 1.40.1 (vigia/saúde), ligado no fim do arquivo
let hidApi = null; // isolamento do controle (HidHide), ligado no fim do arquivo
let helperKind = null; // 'exe' = ajudante no executável próprio; 'ps' = reserva via powershell.exe
// Ajudante como executável próprio (compilado na publicação de tools/compilar-ajudante.js):
// é ele quem lê o controle, então é o caminho dele que o isolamento libera —
// nunca o powershell.exe genérico (qualquer script enxergaria o controle).
const helperExePath = () => app.isPackaged ? path.join(process.resourcesPath, 'StarkOSAjudante.exe') : path.join(__dirname, 'build-helper', 'StarkOSAjudante.exe');
const helperExeExiste = () => { try { return fs.existsSync(helperExePath()); } catch (e) { return false; } };
try { autoUpdater = require('electron-updater').autoUpdater; } catch (e) {}

let win, tray;
let windowsMode = false;   // true = usuário escolheu "Ir para o Windows"
const ud = () => app.getPath('userData');
// ---------- vários perfis: cada um tem a sua tela inicial, estrelas, tempo de jogo e conta da Steam ----------
const profFile = () => path.join(ud(), 'perfis.json');
let profs = null;
function loadProfs() { profs = readJson(profFile(), null) || { active: 'principal', list: [{ id: 'principal', name: 'João', color: '#3d6bff' }] }; return profs; }
function pdir() { if (!profs) loadProfs(); if (profs.active === 'principal') return ud(); const d = path.join(ud(), 'perfis', profs.active); fs.mkdirSync(d, { recursive: true }); return d; }
const partition = () => 'persist:starkweb' + (profs && profs.active !== 'principal' ? '-' + profs.active : '');
const cfgFile = () => path.join(pdir(), 'config.json');
const iconFile = () => path.join(ud(), 'atalhos.json');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const writeJson = (f, o) => { try { fs.writeFileSync(f, JSON.stringify(o)); } catch (e) {} };

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', () => goStark());

// ===================== Ajudante do Windows (processo separado) =====================
// Esconde/mostra a barra, percebe quando o jogo fecha, lê o controle de Xbox no meio do jogo.
// Se o StarkOS fechar ou travar, ele devolve a barra do Windows sozinho.
const HELPER_PS = `
param([int]$starkPid, [long]$hwnd, [string]$dir, [string]$outF, [string]$token)
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.IO; using System.Text; using System.Threading; using System.Diagnostics; using System.Collections.Generic; using System.Runtime.InteropServices; using Microsoft.Win32; using Microsoft.Win32.SafeHandles;
public static class StarkHelper {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern short VkKeyScan(char ch);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint f);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(PT p);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint type);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int InternalGetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int dx, int dy, int data, UIntPtr e);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h, int i, int v);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONINFO mi);
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] struct MONINFO { public int size; public RECT mon, work; public uint flags; }
  [StructLayout(LayoutKind.Sequential)] struct XPad { public ushort buttons; public byte lt, rt; public short lx, ly, rx, ry; }
  [StructLayout(LayoutKind.Sequential)] struct XState { public uint packet; public XPad pad; }
  [DllImport("xinput1_4.dll", EntryPoint="#100")] static extern uint XInputGetStateEx(uint i, out XState s);
  [DllImport("xinput1_4.dll")] static extern uint XInputGetState(uint i, out XState s);
  // ---- controle de PlayStation (lido direto do aparelho) ----
  [DllImport("hid.dll")] static extern void HidD_GetHidGuid(out Guid g);
  [DllImport("setupapi.dll", CharSet=CharSet.Unicode)] static extern IntPtr SetupDiGetClassDevs(ref Guid g, IntPtr e, IntPtr h, uint f);
  [DllImport("setupapi.dll")] static extern bool SetupDiEnumDeviceInterfaces(IntPtr s, IntPtr d, ref Guid g, uint i, ref DID did);
  [DllImport("setupapi.dll", CharSet=CharSet.Unicode)] static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr s, ref DID did, IntPtr det, uint size, out uint req, IntPtr info);
  [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr s);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern SafeFileHandle CreateFile(string p, uint a, uint s, IntPtr sa, uint d, uint f, IntPtr t);
  [StructLayout(LayoutKind.Sequential)] struct DID { public int size; public Guid g; public int flags; public IntPtr res; }
  // setinha do mouse, área da tela, janelas, bateria, volume
  [DllImport("user32.dll")] static extern IntPtr CreateCursor(IntPtr h, int x, int y, int w, int hh, byte[] andM, byte[] xorM);
  [DllImport("user32.dll")] static extern IntPtr LoadCursor(IntPtr h, int id);
  [DllImport("user32.dll")] static extern IntPtr CopyIcon(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetSystemCursor(IntPtr c, uint id);
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint a, uint b, IntPtr c, uint d);
  [DllImport("user32.dll", EntryPoint="SystemParametersInfo")] static extern bool SPIRect(uint a, uint b, ref RECT c, uint d);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out PT p);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr after, string cls, string title);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("xinput1_4.dll")] static extern uint XInputGetBatteryInformation(uint i, byte t, out XBat b);
  [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct LII { public uint size; public uint time; }
  [StructLayout(LayoutKind.Sequential)] struct XBat { public byte type, level; }
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMEnum {}
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMEnum { int N1(); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDev dev); }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDev { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IVol {
    int A1(); int A2(); int A3(); int A4();
    [PreserveSig] int SetMasterVolumeLevelScalar(float v, ref Guid g); int A5();
    [PreserveSig] int GetMasterVolumeLevelScalar(out float v); int A6(); int A7(); int A8(); int A9();
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
  static IVol Vol() {
    try {
      var en = (IMMEnum)(new MMEnum()); IMMDev dev; if (en.GetDefaultAudioEndpoint(0, 1, out dev) != 0) return null;
      Guid iid = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A"); object o; dev.Activate(ref iid, 23, IntPtr.Zero, out o); return (IVol)o;
    } catch { return null; }
  }
  static void VolStatus() { var v = Vol(); if (v == null) return; float l; bool m; v.GetMasterVolumeLevelScalar(out l); v.GetMute(out m); Out("VOL|" + ((int)Math.Round(l * 100)) + "|" + (m ? 1 : 0)); }
  static int[] CURS = { 32512, 32513, 32514, 32515, 32516, 32640, 32641, 32642, 32643, 32644, 32645, 32646, 32648, 32649, 32650, 32651 };
  static bool cursorHidden = false, cursorForced = false; static IntPtr blankCur = IntPtr.Zero; static long lastCursorForce = 0;
  static void HideCursor() {
    if (cursorHidden) return; cursorHidden = true; cursorForced = false;
    if (blankCur == IntPtr.Zero) { byte[] a = new byte[128], x = new byte[128]; for (int i = 0; i < 128; i++) a[i] = 0xFF; blankCur = CreateCursor(IntPtr.Zero, 0, 0, 32, 32, a, x); }
    foreach (var id in CURS) SetSystemCursor(CopyIcon(blankCur), (uint)id);
  }
  // Sem mouse de verdade o Windows esconde a setinha e não adianta só recarregar o esquema:
  // é preciso instalar as setinhas padrão do sistema e dar um empurrãozinho pra ela existir de verdade.
  // Não dá pra confiar no GetSystemMetrics(19) (SM_MOUSEPRESENT): receptor sem fio e driver HID
  // continuam "presentes" mesmo com o mouse desligado/desconectado, e a setinha não aparecia.
  // Por isso força sempre que a setinha foi escondida por nós, já foi forçada ou não tem mouse.
  // (a setinha que o jogador vê mesmo é a própria do StarkOS; esta aqui é o reforço do Windows)
  static void ShowCursor() {
    bool semMouse = GetSystemMetrics(19) == 0;
    if (!cursorHidden && !cursorForced && !semMouse) return; // mouse presente e nada escondido: esquema do jogador já vale
    long nowC = DateTime.UtcNow.Ticks;
    if (!cursorHidden && cursorForced && nowC - lastCursorForce < 20000000) return; // já forçou agora há pouco: não fica tremendo a setinha
    cursorHidden = false; cursorForced = true; lastCursorForce = nowC;
    SystemParametersInfo(0x57, 0, IntPtr.Zero, 0);
    foreach (var id in CURS) { IntPtr c = LoadCursor(IntPtr.Zero, id); if (c != IntPtr.Zero) SetSystemCursor(CopyIcon(c), (uint)id); }
    mouse_event(0x0001, 1, 0, 0, UIntPtr.Zero); mouse_event(0x0001, -1, 0, 0, UIntPtr.Zero); // empurrãozinho: acorda a setinha sem sair do lugar
  }
  static bool haveWork = false; static RECT oldWork;
  static void FullWorkArea(bool full) {
    try {
      if (full) {
        if (!haveWork) { SPIRect(0x30, 0, ref oldWork, 0); haveWork = true; }
        RECT r = new RECT(); r.l = 0; r.t = 0; r.r = GetSystemMetrics(0); r.b = GetSystemMetrics(1);
        SPIRect(0x2F, 0, ref r, 2);
      } else if (haveWork) { SPIRect(0x2F, 0, ref oldWork, 2); }
    } catch {}
  }
  static int CloseAll(uint keepPid) {
    int n = 0;
    EnumWindows((h, l) => {
      try {
        if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
        uint p; GetWindowThreadProcessId(h, out p); if (p == keepPid) return true;
        string c = Cls(h), t = Title(h), pn = PName(p);
        if (t.Length == 0 || c == "Progman" || c == "WorkerW" || c.StartsWith("Shell_") || c == "Windows.UI.Core.CoreWindow" || c == "TopLevelWindowForOverflowXamlIsland") return true;
        if (pn == "explorer" && c != "CabinetWClass") return true;
        if (pn == "powershell" || pn == "starkosajudante" || pn == "textinputhost" || pn == "searchui" || pn == "searchapp" || pn == "startmenuexperiencehost") return true;
        PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero); n++;
      } catch {}
      return true;
    }, IntPtr.Zero);
    return n;
  }
  // segunda passada do "fechar tudo": o que ignorou o pedido de fechar (ou foi pra perto do relógio) é fechado à força
  static int ForceLeft(uint keepPid) {
    var kill = new HashSet<uint>();
    EnumWindows((h, l) => {
      try {
        if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
        uint p; GetWindowThreadProcessId(h, out p); if (p == keepPid || p == (uint)Process.GetCurrentProcess().Id) return true;
        string c = Cls(h), t = Title(h), pn = PName(p).ToLower();
        if (t.Length == 0 || c == "Progman" || c == "WorkerW" || c.StartsWith("Shell_") || c == "Windows.UI.Core.CoreWindow" || c == "TopLevelWindowForOverflowXamlIsland") return true;
        if (pn == "explorer" || pn == "starkos" || pn == "powershell" || pn == "starkosajudante" || pn == "textinputhost" || pn == "searchui" || pn == "searchapp" || pn == "startmenuexperiencehost" || pn == "shellexperiencehost" || pn == "lockapp" || pn == "dwm" || pn == "csrss" || pn == "winlogon" || pn == "consent") return true;
        if (keepSteam && pn.StartsWith("steam")) return true;
        kill.Add(p);
      } catch {}
      return true;
    }, IntPtr.Zero);
    foreach (var p in kill) { try { var pr = Process.GetProcessById((int)p); pr.Kill(); } catch {} }
    return kill.Count;
  }
  // Console e programas da AMD NUNCA viram "jogo": a janela azul do
  // PowerShell da tarefa de administrador era adotada e maximizada, e o
  // overlay da AMD idem. ConsoleWindowClass pega qualquer console.
  static readonly string[] NEVER_GAME = { "powershell", "pwsh", "cmd", "conhost", "starkosajudante", "amdow", "amdrssrcext", "amdrssserv", "amdrsserv", "radeonsoftware", "cncmd", "atieclxx" };
  static bool NeverGame(uint pid, string cls) {
    if (cls == "ConsoleWindowClass") return true;
    string pn = PName(pid);
    foreach (var x in NEVER_GAME) if (pn == x) return true;
    return false;
  }
  // avisos de programas (AMD, NVIDIA, Discord...) que aparecem por cima do StarkOS: escondidos e mostrados como aviso do StarkOS
  static HashSet<long> popSeen = new HashSet<long>(); // só pro aviso/log sair 1x por janela; esconder, esconde toda vez que voltar
  static readonly string[] POPUP_PROCS = { "radeonsoftware", "amdow", "amdrsserv", "amdrssserv", "amdrssrcext", "cncmd", "atieclxx", "amdsoftwareinstaller", "nvidia share", "nvsphelper64", "nvcontainer", "nvidia overlay", "discord", "onedrive", "widgets", "lghub", "icue", "razer synapse 3", "armourycrate", "afterburner", "rtss" };
  // overlay da AMD pode vir grande (tela quase toda) e sem "sempre na frente":
  // pra esses, sem exigir topmost nem teto de largura. Os outros conhecidos
  // (Discord etc.) mantêm os gates, senão a janela principal deles sumia.
  static readonly string[] POPUP_AMD = { "radeonsoftware", "amdow", "amdrsserv", "amdrssserv", "amdrssrcext", "cncmd", "atieclxx" };
  static void CatchPopups(uint keepPid) {
    EnumWindows((h, l) => {
      try {
        if (!IsWindowVisible(h)) return true;
        uint p; GetWindowThreadProcessId(h, out p); if (p == keepPid) return true;
        string pn = PName(p).ToLower();
        bool known = false; foreach (var x in POPUP_PROCS) if (pn == x) { known = true; break; }
        bool amd = false; foreach (var x in POPUP_AMD) if (pn == x) { amd = true; break; }
        RECT r; GetWindowRect(h, out r); int w = r.r - r.l, hh = r.b - r.t;
        if (w < 60 || hh < 30) return true; // janelinha ajudante invisível na prática: não mexe
        if (!amd) {
          int ex = GetWindowLong(h, -20); if ((ex & 0x8) == 0) return true; // só janelas "sempre na frente"
          if (w > GetSystemMetrics(0) * 6 / 10) return true; // aviso pequeno, não tela cheia
        }
        // fora da lista: qualquer janelinha "sempre na frente" por cima do StarkOS também sai, menos as do Windows e as que pedem resposta
        if (!known) {
          if (pn == "" || pn == "starkos" || pn == "explorer" || pn == "shellexperiencehost" || pn == "startmenuexperiencehost" || pn == "searchapp" || pn == "searchui" || pn == "textinputhost" || pn == "lockapp" || pn == "consent" || pn == "osk" || pn == "dwm" || pn == "csrss" || pn == "powershell" || pn == "pwsh" || pn == "cmd" || pn == "conhost" || pn == "starkosajudante" || pn.StartsWith("steam") || pn == "msedge") return true;
          string c0 = Cls(h); if (c0 == "#32770" || c0 == "ConsoleWindowClass") return true; // caixa de pergunta (OK / Sim / Não) / console
          if (FindWindowEx(h, IntPtr.Zero, "Button", null) != IntPtr.Zero) return true;
        }
        ShowWindowAsync(h, 0); // voltou a aparecer? esconde de novo (popSeen não é permanente)
        long key = h.ToInt64();
        if (!popSeen.Contains(key)) {
          if (popSeen.Count > 500) popSeen.Clear();
          popSeen.Add(key);
          string t = Title(h); Out("POPUP|" + pn + "|" + t.Replace("|", "-") + "|" + Cls(h) + "|" + w + "x" + hh + "|" + (known ? "1" : "0"));
        }
      } catch {}
      return true;
    }, IntPtr.Zero);
  }
  static volatile int psBat = -1;
  [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
  [StructLayout(LayoutKind.Sequential)] class MEMSTAT { public uint len = 64; public uint load; public ulong total, avail, tp, ap, tv, av, ex; }
  [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx([In, Out] MEMSTAT m);
  static void Perf() {
    ThreadPool.QueueUserWorkItem(_ => {
      try {
        long i1, k1, u1, i2, k2, u2; GetSystemTimes(out i1, out k1, out u1);
        var gpus = new List<PerformanceCounter>();
        try {
          var cat = new PerformanceCounterCategory("GPU Engine");
          foreach (var n in cat.GetInstanceNames()) if (n.Contains("engtype_3D")) { var c = new PerformanceCounter("GPU Engine", "Utilization Percentage", n); c.NextValue(); gpus.Add(c); }
        } catch {}
        Thread.Sleep(800);
        GetSystemTimes(out i2, out k2, out u2);
        long tot = (k2 - k1) + (u2 - u1), idle = i2 - i1;
        int cpu = tot > 0 ? (int)Math.Round(100.0 * (tot - idle) / tot) : 0;
        var m = new MEMSTAT(); GlobalMemoryStatusEx(m);
        double g = 0; foreach (var c in gpus) { try { g += c.NextValue(); } catch {} c.Dispose(); }
        Out("PERF|" + cpu + "|" + m.load + "|" + (gpus.Count > 0 ? ((int)Math.Min(100, Math.Round(g))).ToString() : "-") + "|" + Math.Round(m.total / 1073741824.0));
      } catch {}
    });
  }
  [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISessMgr2 { int N1(); int N2(); [PreserveSig] int GetSessionEnumerator(out ISessEnum e); }
  [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISessEnum { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, out ISessCtl2 s); }
  [Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISessCtl2 { int C1(); int C2(); int C3(); int C4(); int C5(); int C6(); int C7(); int C8(); int C9(); int C10(); int C11(); [PreserveSig] int GetProcessId(out uint pid); }
  [Guid("87CE5498-68D6-44E5-9215-6F7D4B9B8E8D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface ISimpleVol { int S1(); int S2(); [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
  static HashSet<uint> mutedPids = new HashSet<uint>();
  static bool IsMusicApp(string n) {
    foreach (var m in new[] { "spotify", "deezer", "tidal", "amazon music", "amazonmusic", "applemusic", "itunes", "musicbee", "aimp", "foobar2000", "winamp", "vlc", "youtube music", "soundcloud", "groove", "music.ui" }) if (n.Contains(m)) return true;
    return false;
  }
  // navegador/streaming/musica NUNCA sao silenciados como "jogo em segundo plano":
  // YouTube, Twitch e cia continuam tocando na tela inicial. Na duvida, nao silencia.
  static bool IsStreamingApp(string n) {
    if (IsMusicApp(n)) return true;
    foreach (var m in new[] { "msedge", "chrome", "firefox", "brave", "opera", "vivaldi", "arc", "discord", "telegram", "whatsapp", "netflix", "prime video", "disney", "hbo", "max", "globoplay", "crunchyroll", "plex", "kodi", "stremio", "mpc-hc", "potplayer", "zoom", "teams", "obs", "tiktok", "streamlabs", "xsplit" }) if (n == m || n.Contains(m)) return true;
    return false;
  }
  // Silencia SO o jogo conhecido (pid que o StarkOS acompanha) e lembra quem foi
  // silenciado: ao voltar pra ele, restaura o mudo/volume de antes (o volume em
  // si nao muda). Quem ja estava mudo por conta propria continua mudo.
  // MuteGame(0,false) restaura todos (seguranca: fechar tudo / desligar a opcao).
  static void MuteGame(uint gamePid, bool mute) {
    try {
      var en = (IMMEnum)(new MMEnum()); IMMDev dev; if (en.GetDefaultAudioEndpoint(0, 1, out dev) != 0) return;
      Guid iid = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"); object o; dev.Activate(ref iid, 23, IntPtr.Zero, out o);
      var mgr = (ISessMgr2)o; ISessEnum se; mgr.GetSessionEnumerator(out se); int n; se.GetCount(out n);
      string gname = gamePid != 0 ? PName(gamePid) : "";
      if (mute && (gamePid == 0 || gname == "" || IsStreamingApp(gname))) return;
      for (int i = 0; i < n; i++) {
        ISessCtl2 c; se.GetSession(i, out c); uint p; c.GetProcessId(out p);
        var v = (ISimpleVol)c; Guid g0 = Guid.Empty;
        if (mute) {
          if (p == 0 || (p != gamePid && PName(p) != gname)) continue;
          bool m; v.GetMute(out m); if (m) continue;
          v.SetMute(true, ref g0); mutedPids.Add(p);
        } else if (gamePid == 0 ? mutedPids.Contains(p) : (p == gamePid || (gname != "" && PName(p) == gname)) && mutedPids.Contains(p)) {
          v.SetMute(false, ref g0); mutedPids.Remove(p);
        }
      }
      if (!mute && gamePid == 0) mutedPids.Clear();
    } catch {}
  }
  // app de trabalho/stream (TikTok LIVE Studio, OBS, Streamlabs...): e APP, nunca jogo.
  // Tratar como jogo minimizava a janela pro menu aparecer e o menu nao assumia a frente:
  // o controle ficava navegando num menu invisivel e o Cursor congelava (TikTok, 2026-12-16).
  static bool IsWorkApp(uint pid) {
    string n = PName(pid);
    foreach (var m in new[] { "tiktok", "obs64", "obs32", "streamlabs", "xsplit", "vmix", "wirecast", "prism", "twitch studio", "restream", "meld studio", "elevation_service" }) if (n.Contains(m)) return true;
    try { string pth = ExePath(pid).ToLower().Replace((char)92, '/'); return pth.Contains("/tiktok live studio/") || pth.Contains("/obs-studio/") || pth.Contains("/streamlabs") || pth.Contains("/xsplit"); } catch { return false; }
  }
  static Dictionary<uint, bool> gameCache = new Dictionary<uint, bool>();
  // caminho do programa do jeito mais leve do Windows (o mesmo do Gerenciador de Tarefas): não "abre" o jogo por dentro
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int f, StringBuilder s, ref int n);
  static string ExePath(uint pid) {
    IntPtr h = OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return "";
    try { var sb = new StringBuilder(1024); int n = 1024; return QueryFullProcessImageName(h, 0, sb, ref n) ? sb.ToString() : ""; } finally { CloseHandle(h); }
  }
  static Dictionary<uint, bool> acCache = new Dictionary<uint, bool>();
  static bool IsAC(uint pid) { bool v; if (pid == 0) return false; if (acCache.TryGetValue(pid, out v)) return v; v = HasAntiCheat(pid); acCache[pid] = v; return v; }
  static bool IsGameProc(uint pid, string cls) {
    if (NeverGame(pid, cls)) return false;
    if (IsWorkApp(pid)) { gameCache[pid] = false; return false; }
    bool g;
    if (gameCache.TryGetValue(pid, out g)) return g;
    g = cls == "UnityWndClass" || cls == "UnrealWindow" || cls == "WINDOWSCLIENT" || cls == "GLFW30" || cls == "LWJGL" || cls.StartsWith("Valve001") || cls == "SDL_app" && !PName(pid).StartsWith("steam");
    if (!g) {
      try {
        string p = ExePath(pid).ToLower().Replace((char)92, '/');
        g = p.Contains("/steamapps/common/") || p.Contains("/epic games/") && !p.Contains("launcher") || p.Contains("/riot games/") || p.Contains("/xboxgames/") || p.Contains("/roblox/versions/") && p.Contains("robloxplayer") || p.Contains("/games/") || p.Contains("/ea games/") || p.Contains("/ubisoft game launcher/games/");
      } catch {}
    }
    gameCache[pid] = g; return g;
  }
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] i, int size);
  [StructLayout(LayoutKind.Sequential)] struct KI { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public KI ki; public long pad; }
  // escreve como um teclado de verdade (teclas físicas), assim funciona também nos chats dos jogos
  static void SendScan(ushort sc, bool up, bool ext) {
    INPUT d = new INPUT(); d.type = 1; d.ki.scan = sc; d.ki.flags = 0x0008u | (up ? 0x0002u : 0u) | (ext ? 0x0001u : 0u);
    SendInput(1, new[] { d }, Marshal.SizeOf(typeof(INPUT)));
  }
  static void TypeChar(char ch) {
    short r = VkKeyScan(ch);
    if (r == -1 || ch == (char)10 || ch == (char)13) {
      INPUT d = new INPUT(); d.type = 1; d.ki.scan = ch; d.ki.flags = 0x0004;
      INPUT u = new INPUT(); u.type = 1; u.ki.scan = ch; u.ki.flags = 0x0004 | 0x0002;
      SendInput(2, new[] { d, u }, Marshal.SizeOf(typeof(INPUT))); return;
    }
    uint vk = (uint)(r & 0xFF); int mods = (r >> 8) & 0xFF;
    ushort sc = (ushort)MapVirtualKey(vk, 0);
    if (sc == 0) { INPUT d = new INPUT(); d.type = 1; d.ki.scan = ch; d.ki.flags = 0x0004; INPUT u = d; u.ki.flags = 0x0004 | 0x0002; SendInput(2, new[] { d, u }, Marshal.SizeOf(typeof(INPUT))); return; }
    if ((mods & 2) != 0) SendScan(0x1D, false, false);
    if ((mods & 4) != 0) SendScan(0x38, false, false);
    if ((mods & 1) != 0) SendScan(0x2A, false, false);
    SendScan(sc, false, false); Thread.Sleep(8); SendScan(sc, true, false);
    if ((mods & 1) != 0) SendScan(0x2A, true, false);
    if ((mods & 4) != 0) SendScan(0x38, true, false);
    if ((mods & 2) != 0) SendScan(0x1D, true, false);
    Thread.Sleep(8);
  }
  static void TypeText(string t) { foreach (char ch in t) TypeChar(ch); }
  static void WaitType() { while (DateTime.UtcNow.Ticks < System.Threading.Interlocked.Read(ref typeWaitUntil)) Thread.Sleep(40); } // segura a letra até o chat estar pronto
  // fecha também os programas que ficam escondidos perto do relógio
  static string[] BG = { "steam", "steamwebhelper", "discord", "spotify", "epicgameslauncher", "eadesktop", "battle.net", "riotclientservices", "ubisoftconnect", "upc", "galaxyclient", "msedge", "chrome", "firefox", "opera", "brave", "telegram", "whatsapp", "zoom", "obs64", "teams", "ms-teams", "parsecd", "anydesk", "minecraftlauncher", "xboxpcapp", "xboxpcappft", "gamingservicesui", "robloxplayerbeta", "hoyoplay", "riotclientux", "eaclient", "origin", "skype", "slack" };
  static volatile bool keepSteam = false; // a Steam está baixando um jogo: não pode ser fechada
  static void KillBackground() {
    foreach (var n in BG) { if (keepSteam && n.StartsWith("steam")) continue; foreach (var p in Process.GetProcessesByName(n)) { try { p.Kill(); } catch {} } }
  }

  // estado do controle de PS no formato do Xbox
  static volatile int psButtons = 0, psLX = 0, psLY = 0, psRX = 0, psRY = 0; static long psTime = 0;
  static HashSet<string> openPads = new HashSet<string>();

  // com permissão de administrador o ajudante escreve num arquivo (o StarkOS lê de lá)
  public static string outFile = null, token = null; static long beat = 0;
  static void Out(string s) { try { lock (typeof(StarkHelper)) { if (!string.IsNullOrEmpty(outFile)) { for (int i = 0; i < 5; i++) { try { File.AppendAllText(outFile, s + (char)10); break; } catch { Thread.Sleep(5); } } } else { Console.Out.WriteLine(s); Console.Out.Flush(); } } } catch {} }
  static string Cls(IntPtr h) { var b = new StringBuilder(256); GetClassName(h, b, 256); return b.ToString(); }
  // lê o nome sem perguntar pra janela (uma janela travada não trava o StarkOS junto)
  static string Title(IntPtr h) { var b = new StringBuilder(512); InternalGetWindowText(h, b, 512); return b.ToString().Replace("|", "-"); }
  static bool taskbarShown = true, first = true;
  static void Taskbar(bool show) {
    IntPtr t0 = FindWindow("Shell_TrayWnd", null);
    if (!first && show == taskbarShown && (t0 == IntPtr.Zero || IsWindowVisible(t0) == show)) return;
    first = false; taskbarShown = show;
    foreach (var c in new[] { "Shell_TrayWnd", "Shell_SecondaryTrayWnd" }) { IntPtr t = FindWindow(c, null); if (t != IntPtr.Zero) ShowWindowAsync(t, show ? 5 : 0); }
    FullWorkArea(!show);
    if (show) ShowCursor();
  }
  // nada aqui espera uma janela travada responder (senão o StarkOS travava junto)
  static void Front(IntPtr h) {
    if (frozenPid != 0) { uint wp0; GetWindowThreadProcessId(GetForegroundWindow(), out wp0); if (wp0 == frozenPid) return; } // nunca troca o foco de um jogo pausado (o Windows ficaria esperando)
    if (h == IntPtr.Zero || IsHungAppWindow(h)) return;
    IntPtr fg = GetForegroundWindow(); uint fpid; uint ft = fg == IntPtr.Zero ? 0 : GetWindowThreadProcessId(fg, out fpid), me = GetCurrentThreadId();
    bool att = ft != 0 && ft != me && !IsHungAppWindow(fg) && AttachThreadInput(me, ft, true);
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    if (IsIconic(h)) ShowWindowAsync(h, 9);
    ShowWindowAsync(h, 5);
    SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040 | 0x4000);
    SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040 | 0x4000);
    SetForegroundWindow(h);
    if (att) AttachThreadInput(me, ft, false);
  }
  // janela grande da Steam (não é jogo nem Big Picture)
  static bool SteamBig(IntPtr w) {
    if (w == IntPtr.Zero || !IsWindowVisible(w)) return false;
    uint p; GetWindowThreadProcessId(w, out p);
    if (!PName(p).StartsWith("steam") || Title(w).Contains("Big Picture")) return false;
    RECT r; GetWindowRect(w, out r);
    return (r.r - r.l) > GetSystemMetrics(0) / 2 && (r.b - r.t) > GetSystemMetrics(1) / 2;
  }
  static HashSet<IntPtr> fullAsked = new HashSet<IntPtr>();
  static void MakeFull(IntPtr h, bool game) {
    { uint np; GetWindowThreadProcessId(h, out np); if (NeverGame(np, Cls(h))) return; } // console/AMD nunca maximiza como jogo
    if (IsHungAppWindow(h)) return; // janela travada: não mexe (senão o StarkOS esperaria junto)
    const int CAP = 0x00C00000, FRAME = 0x00040000, MAXB = 0x10000, MINB = 0x20000, SYS = 0x80000;
    { uint mp; GetWindowThreadProcessId(h, out mp);
      if (IsAC(mp)) { // jogo com anti-cheat: não mexe no estilo da janela; usa a tela cheia do próprio jogo
        if ((GetWindowLong(h, -16) & CAP) == CAP && !fullAsked.Contains(h)) {
          fullAsked.Add(h);
          if (PName(mp).Contains("roblox")) { Thread.Sleep(300); if (GetForegroundWindow() == h) { SendScan(0x57, false, false); Thread.Sleep(20); SendScan(0x57, true, false); } } // F11 = tela cheia do Roblox
          else ShowWindowAsync(h, 3);
        }
        return;
      } }
    int st = GetWindowLong(h, -16);
    if ((st & CAP) != CAP) return;
    RECT r; GetWindowRect(h, out r);
    if (r.r - r.l < 400 || r.b - r.t < 300) return;
    if (game) {
      MONINFO mi = new MONINFO(); mi.size = Marshal.SizeOf(typeof(MONINFO));
      GetMonitorInfo(MonitorFromWindow(h, 2), ref mi);
      SetWindowLong(h, -16, st & ~(CAP | FRAME | MAXB | MINB | SYS));
      SetWindowPos(h, IntPtr.Zero, mi.mon.l, mi.mon.t, mi.mon.r - mi.mon.l, mi.mon.b - mi.mon.t, 0x0020 | 0x0040 | 0x0004 | 0x4000);
    } else ShowWindowAsync(h, 3);
  }
  static void KillTree(uint pid) {
    try { var p = new ProcessStartInfo("taskkill", "/PID " + pid + " /T /F"); p.CreateNoWindow = true; p.UseShellExecute = false; Process.Start(p); } catch {}
  }
  static bool Alive(uint pid) { try { return !Process.GetProcessById((int)pid).HasExited; } catch { return false; } }
  static string PName(uint pid) { try { return Process.GetProcessById((int)pid).ProcessName.ToLower(); } catch { return ""; } }
  static uint fp0() { uint p; IntPtr f = GetForegroundWindow(); if (f == IntPtr.Zero) return 0; GetWindowThreadProcessId(f, out p); return p; }
  // processo elevado (admin): clique injetado de processo comum nao chega nele (UIPI)
  [DllImport("advapi32.dll")] static extern bool OpenProcessToken(IntPtr h, uint access, out IntPtr token);
  [DllImport("advapi32.dll")] static extern bool GetTokenInformation(IntPtr token, int cls, ref int info, int len, out int ret);
  static bool IsElevated(uint pid) {
    IntPtr h = OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return false;
    IntPtr tok = IntPtr.Zero;
    try { if (!OpenProcessToken(h, 0x0008, out tok)) return false; int elev = 0, ret; return GetTokenInformation(tok, 20, ref elev, 4, out ret) && elev != 0; }
    catch { return false; } finally { if (tok != IntPtr.Zero) CloseHandle(tok); CloseHandle(h); }
  }
  // imagem do jogo pro fundo da tela inicial, tirada direto da janela do jogo (funciona mesmo com o StarkOS na frente)
  static volatile bool snapOn = false; static IntPtr snapWin = IntPtr.Zero; static string snapDir = "";
  static void SnapLoop() {
    System.Drawing.Imaging.ImageCodecInfo jpg = null;
    foreach (var ci in System.Drawing.Imaging.ImageCodecInfo.GetImageEncoders()) if (ci.MimeType == "image/jpeg") jpg = ci;
    var ep = new System.Drawing.Imaging.EncoderParameters(1); ep.Param[0] = new System.Drawing.Imaging.EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 72L);
    int n = 0;
    while (true) {
      try {
        IntPtr w = snapWin;
        uint swp = 0; if (w != IntPtr.Zero) GetWindowThreadProcessId(w, out swp);
        if (snapOn && w != IntPtr.Zero && IsWindow(w) && !IsIconic(w) && !IsHungAppWindow(w) && !IsAC(swp)) { // jogo com anti-cheat: sem fotos da janela
          // tamanho real da janela em pixels (com zoom do Windows na TV o tamanho "normal" vem menor e a foto saía cortada)
          RECT r; if (DwmGetWindowAttribute(w, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0) GetWindowRect(w, out r);
          int W = r.r - r.l, H = r.b - r.t;
          if (W > 100 && H > 100) {
            using (var bmp = new System.Drawing.Bitmap(W, H)) {
              using (var g = System.Drawing.Graphics.FromImage(bmp)) { IntPtr dc = g.GetHdc(); PrintWindow(w, dc, 2); g.ReleaseHdc(dc); }
              int tw = Math.Min(1280, W), th = H * tw / W; // tamanho bom pro fundo, sem pesar no jogo
              using (var sm = new System.Drawing.Bitmap(tw, th)) {
                using (var g2 = System.Drawing.Graphics.FromImage(sm)) { g2.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.Bilinear; g2.DrawImage(bmp, 0, 0, tw, th); }
                string f = Path.Combine(snapDir, "aovivo-" + (n % 3) + ".jpg");
                sm.Save(f, jpg, ep); Out("SNAP|" + f); n++;
              }
            }
          }
          Thread.Sleep(snapFast ? 90 : 140);
        } else Thread.Sleep(250);
      } catch { Thread.Sleep(500); }
    }
  }
  static bool perfOn = false, snapFast = false;
  // pausa o jogo enquanto o menu do meio está aberto (alguns jogos, como o Minecraft, leem o controle mesmo sem estar na frente)
  [DllImport("ntdll.dll")] static extern int NtSuspendProcess(IntPtr h);
  [DllImport("ntdll.dll")] static extern int NtResumeProcess(IntPtr h);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  static long typeWaitUntil = 0; // digitação ao vivo espera o chat do jogo abrir/focar (senão a letra mexe no personagem); long não pode ser volatile no C#, então usa Interlocked
  static volatile uint frozenPid = 0; static long frozenAt = 0; static volatile bool powerOff = false;
  static long guideSince = 0; static bool emergDone = false; static string starkExe = null;
  static uint freezeWant = 0; static long freezeSince = 0; static IntPtr kbdPrev = IntPtr.Zero; static bool acWarned = false; static IntPtr ovHwnd = IntPtr.Zero; static DateTime homeWantUntil = DateTime.MinValue, lastFrontTry = DateTime.MinValue; static int frontTries = 0;
  static double restX = 0, restY = 0; static int lastLx = 0, lastLy = 0; static long stillSince = 0;
  static bool HasAntiCheat(uint pid) {
    try {
      string exe = ExePath(pid); if (exe == "") return false; string dir = Path.GetDirectoryName(exe), up = Path.GetDirectoryName(dir) ?? dir;
      string n = Path.GetFileNameWithoutExtension(exe).ToLower();
      // o launcher (tela com o botão "Lançar") não tem anti-cheat: o Cursor funciona nele
      if (n.Contains("launcher") || n.Contains("bootstrap") || n.Contains("updater") || n.Contains("setup")) return false;
      if (n.Contains("roblox") || n.Contains("valorant") || n.Contains("fortnite") || n.Contains("r5apex") || n.Contains("cod") || n.Contains("bloodstrike") || n.Contains("marvel") || n.Contains("rivals") || n.Contains("pubg") || n.Contains("tslgame") || n.Contains("cs2") || n.Contains("dota2") || n.Contains("leagueclient") || n.Contains("league of legends") || n.Contains("rainbowsix") || n.Contains("destiny2") || n.Contains("eldenring") || n.Contains("deltaforce") || n.Contains("thefinals") || n.Contains("overwatch") || n.Contains("genshin") || n.Contains("starrail") || n.Contains("zenless") || n.Contains("naraka") || n.Contains("eternalreturn")) return true;
      foreach (var d in new[] { dir, up }) foreach (var x in new[] { "EasyAntiCheat", "BattlEye", "EasyAntiCheat_EOS", "AntiCheat", "vgc", "AntiCheatExpert", "ACE", "Win64/AntiCheatExpert", "nProtect", "XignCode", "mhypbase" }) if (Directory.Exists(Path.Combine(d, x))) return true;
      foreach (var d in new[] { dir, up }) foreach (var x in new[] { "EasyAntiCheat_x64.dll", "BEClient_x64.dll", "EasyAntiCheat_EOS_Setup.exe", "start_protected_game.exe" }) if (File.Exists(Path.Combine(d, x))) return true;
    } catch {}
    return false;
  }
  static void Freeze(uint pid) {
    if (pid == 0 || frozenPid != 0 || HasAntiCheat(pid)) return;
    IntPtr h = OpenProcess(0x0800, false, pid); if (h == IntPtr.Zero) return;
    if (NtSuspendProcess(h) == 0) { frozenPid = pid; frozenAt = DateTime.UtcNow.Ticks; }
    CloseHandle(h);
  }
  static void Unfreeze() {
    uint pid = frozenPid; if (pid == 0) return;
    IntPtr h = OpenProcess(0x0800, false, pid);
    if (h != IntPtr.Zero) { NtResumeProcess(h); CloseHandle(h); }
    frozenPid = 0; Thread.Sleep(200); // dá um instante pro jogo acordar antes de voltar pra ele
  }
  // modo desempenho: o jogo ganha prioridade alta e o resto fica mais baixo
  static void Prio(uint gp, bool on) {
    try { if (gp != 0 && !IsAC(gp)) Process.GetProcessById((int)gp).PriorityClass = on ? ProcessPriorityClass.High : ProcessPriorityClass.Normal; } catch {} // anti-cheat: não mexe na prioridade
    foreach (var n in new[] { "steamwebhelper", "epicgameslauncher", "eadesktop", "onedrive", "searchapp", "searchui", "msedgewebview2" })
      foreach (var p in Process.GetProcessesByName(n)) { try { p.PriorityClass = on ? ProcessPriorityClass.BelowNormal : ProcessPriorityClass.Normal; } catch {} }
  }
  static void Key(byte vk, bool down) { keybd_event(vk, (byte)MapVirtualKey(vk, 0), down ? 0u : 2u, UIntPtr.Zero); }
  static void Combo(params byte[] keys) { foreach (var k in keys) Key(k, true); for (int i = keys.Length - 1; i >= 0; i--) Key(keys[i], false); }

  // ---------- leitura do controle de PS4 / PS5 ----------
  static void ScanPads() {
    try {
      Guid g; HidD_GetHidGuid(out g);
      IntPtr set = SetupDiGetClassDevs(ref g, IntPtr.Zero, IntPtr.Zero, 0x12);
      for (uint i = 0; ; i++) {
        DID did = new DID(); did.size = Marshal.SizeOf(typeof(DID));
        if (!SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref g, i, ref did)) break;
        uint req; SetupDiGetDeviceInterfaceDetail(set, ref did, IntPtr.Zero, 0, out req, IntPtr.Zero);
        IntPtr det = Marshal.AllocHGlobal((int)req + 8);
        try {
          Marshal.WriteInt32(det, IntPtr.Size == 8 ? 8 : 6);
          if (!SetupDiGetDeviceInterfaceDetail(set, ref did, det, req, out req, IntPtr.Zero)) continue;
          string path = Marshal.PtrToStringUni(new IntPtr(det.ToInt64() + 4));
          string p = path.ToLower();
          if (!p.Contains("vid_054c") && !p.Contains("054c")) continue;
          bool sense = p.Contains("pid_0ce6") || p.Contains("pid_0df2") || p.Contains("&0ce6") || p.Contains("_0ce6") || p.Contains("_0df2");
          bool ds4 = p.Contains("05c4") || p.Contains("09cc") || p.Contains("0ba0");
          if (!sense && !ds4) continue;
          lock (openPads) { if (openPads.Contains(p)) continue; }
          SafeFileHandle h = CreateFile(path, 0x80000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
          if (h.IsInvalid) continue;
          lock (openPads) openPads.Add(p);
          bool bt = p.Contains("00001124") || p.Contains("bthenum") || p.Contains("_bt");
          string key = p; bool isSense = sense;
          var th = new Thread(() => ReadPad(h, key, isSense, bt)); th.IsBackground = true; th.Start();
        } finally { Marshal.FreeHGlobal(det); }
      }
      SetupDiDestroyDeviceInfoList(set);
    } catch {}
  }
  static int Stick(byte v) { int x = (v - 128) * 256; return x > 32767 ? 32767 : x; }
  static void ReadPad(SafeFileHandle h, string key, bool sense, bool bt) {
    try {
      using (var fs = new FileStream(h, FileAccess.Read, 1, false)) {
        byte[] b = new byte[1024];
        while (true) {
          int n = fs.Read(b, 0, b.Length);
          if (n <= 0) break;
          int o, face, sh, ps;
          if (sense) {
            if (b[0] == 0x31) { o = 2; face = 9; sh = 10; ps = 11; }
            else if (b[0] == 0x01 && !bt) { o = 1; face = 8; sh = 9; ps = 10; }
            else if (b[0] == 0x01) { o = 1; face = 5; sh = 6; ps = 7; }
            else continue;
          } else {
            if (b[0] == 0x11) { o = 3; face = 7; sh = 8; ps = 9; }
            else if (b[0] == 0x01) { o = 1; face = 5; sh = 6; ps = 7; }
            else continue;
          }
          int btn = 0, hat = b[face] & 0x0F, f = b[face], s2 = b[sh];
          if (hat == 0 || hat == 1 || hat == 7) btn |= 0x1;
          if (hat == 3 || hat == 4 || hat == 5) btn |= 0x2;
          if (hat == 5 || hat == 6 || hat == 7) btn |= 0x4;
          if (hat == 1 || hat == 2 || hat == 3) btn |= 0x8;
          if ((f & 0x10) != 0) btn |= 0x4000; // quadrado = X
          if ((f & 0x20) != 0) btn |= 0x1000; // xis = A
          if ((f & 0x40) != 0) btn |= 0x2000; // bolinha = B
          if ((f & 0x80) != 0) btn |= 0x8000; // triângulo = Y
          if ((s2 & 0x01) != 0) btn |= 0x100; if ((s2 & 0x02) != 0) btn |= 0x200;
          if ((s2 & 0x10) != 0) btn |= 0x20; if ((s2 & 0x20) != 0) btn |= 0x10;
          if ((s2 & 0x40) != 0) btn |= 0x40; if ((s2 & 0x80) != 0) btn |= 0x80;
          if ((b[ps] & 0x01) != 0) btn |= 0x400; // botão PS
          try {
            int bi = sense ? (b[0] == 0x31 ? 54 : (b[0] == 0x01 && !bt ? 53 : -1)) : (b[0] == 0x11 ? 32 : (b[0] == 0x01 && !bt ? 30 : -1));
            if (bi > 0 && bi < n) { int lv = b[bi] & 0x0F; psBat = Math.Min(100, lv * (sense ? 10 : 10)); }
          } catch {}
          psButtons = btn; psLX = Stick(b[o]); psLY = -Stick(b[o + 1]); psRX = Stick(b[o + 2]); psRY = -Stick(b[o + 3]);
          psTime = DateTime.UtcNow.Ticks;
        }
      }
    } catch {}
    lock (openPads) openPads.Remove(key);
    psButtons = 0;
  }

  public static void Run(int pid, long hwndVal, string dir) {
    IntPtr me = new IntPtr(hwndVal);
    Process proc = null; try { proc = Process.GetProcessById(pid); } catch { Taskbar(true); return; }
    try { starkExe = proc.MainModule.FileName; } catch {}
    string modeF = Path.Combine(dir, "modo.txt"), hbF = Path.Combine(dir, "vivo.txt");
    IntPtr game = IntPtr.Zero; uint gamePid = 0; bool guideDown = false; int xi = 2; long tick = 0;
    // Jogo em tela cheia exclusiva/anti-cheat que não deixa o menu do meio ficar na frente
    // (ex.: Marvel Rivals): em vez de brigar pelo primeiro plano, o StarkOS minimiza a janela
    // dele, mostra o menu/teclado e restaura a MESMA janela ao voltar. Guardado em arquivo
    // para o jogo não ficar minimizado para sempre se o ajudante reiniciar no meio.
    IntPtr minGame = IntPtr.Zero; uint minGamePid = 0; string minF = Path.Combine(dir, "minimizado.txt");
    try {
      string[] mp = File.ReadAllText(minF).Trim().Split(','); long mh; uint mpid;
      if (mp.Length == 2 && long.TryParse(mp[0], out mh) && uint.TryParse(mp[1], out mpid) && mh != 0 && IsWindow(new IntPtr(mh))) {
        uint chk = 0; GetWindowThreadProcessId(new IntPtr(mh), out chk);
        if (chk == mpid) { minGame = new IntPtr(mh); minGamePid = mpid; game = minGame; gamePid = mpid; }
      }
      if (minGame == IntPtr.Zero) File.Delete(minF);
    } catch {}
    string pend = null; DateTime pendUntil = DateTime.MinValue; var done = new HashSet<long>(); var pidKind = new Dictionary<uint, string>();
    string closedName = null; DateTime closeUntil = DateTime.MinValue; // jogo que acabou de ser fechado: a Steam não pode abrir ele de novo
    bool stark = false, mine = true, gameMouse = false, overlayMode = false, kbdMode = false, emuSent = false, overlayFailSent = false, modComboDown = false; DateTime lastPendSeen = DateTime.MinValue, lastCmd = DateTime.MinValue, lastResume = DateTime.MinValue, lastModCombo = DateTime.MinValue; int prevBtn = 0;
    PT lastPos; GetCursorPos(out lastPos); LII lii = new LII(); lii.size = 8; GetLastInputInfo(ref lii); uint lastInput = lii.time;
    long lastPad = 0, lastPadOut = 0, lastInject = 0, lastFix = 0; string heldDir = null; long dirNext = 0; double accX = 0, accY = 0; int wheelWait = 0, wheelWaitX = 0;
    Out("PRONTO"); Out("PID|" + Process.GetCurrentProcess().Id);
    if (minGame != IntPtr.Zero) Out("GAMEMIN|" + PName(minGamePid)); // ajudante reiniciou com o jogo minimizado: avisa de novo
    // vigia: se o ajudante ficar parado (esperando algum programa travado), ele reinicia sozinho
    beat = DateTime.UtcNow.Ticks;
    var dog = new Thread(() => { while (true) { Thread.Sleep(1000); if (DateTime.UtcNow.Ticks - beat > 60000000) { Unfreeze(); Out("TRAVOU"); Environment.Exit(3); } } });
    dog.IsBackground = true; dog.Start();
    ScanPads();
    snapDir = dir; var snapTh = new Thread(SnapLoop); snapTh.IsBackground = true; snapTh.Start();
    long lastAlive = 0;
    while (true) {
      beat = DateTime.UtcNow.Ticks;
      if (beat - lastAlive > 20000000) { lastAlive = beat; Out("VIVO"); } // sinal de vida pro StarkOS (se parar, ele liga outro ajudante)
      try {
        if (proc.HasExited) { Unfreeze(); if (!powerOff) { Taskbar(true); FullWorkArea(false); } ShowCursor(); return; }
        if (frozenPid != 0 && (!overlayMode || DateTime.UtcNow.Ticks - frozenAt > 3000000000L)) Unfreeze(); // nunca deixa o jogo pausado sem o menu (no máximo 5 min)
        if (freezeWant != 0 && frozenPid == 0) {
          if (!overlayMode || DateTime.UtcNow.Ticks - freezeSince > 30000000) freezeWant = 0; // o menu não veio pra frente em 3 s: não pausa
          else { uint fgp; GetWindowThreadProcessId(GetForegroundWindow(), out fgp); if (fgp == (uint)pid) { Freeze(freezeWant); freezeWant = 0; } }
        }
        // a cada ~0,5 s no modo StarkOS (sem exigir a tela inicial na frente:
        // overlay da AMD aparece por cima do jogo/menu também): some com os
        // avisos de outros programas e mostra como aviso do StarkOS
        if (stark && tick % 16 == 0) CatchPopups((uint)pid);
        if (tick % 66 == 0 && stark) {
          RECT wa = new RECT(); SPIRect(0x30, 0, ref wa, 0);
          if (wa.b < GetSystemMetrics(1) || wa.t > 0 || wa.l > 0) FullWorkArea(true);
        }
        if (tick % 33 == 0) {
          string mode = "windows"; try { mode = File.ReadAllText(modeF).Trim(); } catch {}
          bool alive = false; try { alive = (DateTime.UtcNow - File.GetLastWriteTimeUtc(hbF)).TotalSeconds < 12; } catch {}
          stark = mode == "starkos" && alive;
          // outro ajudante assumiu: este sai
          if (!string.IsNullOrEmpty(token)) { string tk = null; try { tk = File.ReadAllText(Path.Combine(dir, "dono.txt")).Trim(); } catch {} if (tk != null && tk != token) { Unfreeze(); return; } }
          if (!powerOff) Taskbar(!stark);
        }
        if (tick % 200 == 0) ScanPads();
        if (tick % 6 == 0) {
          string[] cmds = new string[0]; try { cmds = Directory.GetFiles(dir, "comando-*.txt"); Array.Sort(cmds); } catch {}
          foreach (var cf in cmds) {
            string cmd = ""; try { cmd = File.ReadAllText(cf).Trim(); File.Delete(cf); } catch { continue; }
            lastCmd = DateTime.UtcNow; if (cmd == "resume") lastResume = DateTime.UtcNow;
            if (cmd == "home" || cmd == "homemin") { homeWantUntil = DateTime.UtcNow.AddSeconds(5); frontTries = 0; }
            if (cmd == "home" || cmd == "homemin") {
              // tela inicial com o jogo aberto: o jogo vai pra trás (ou minimiza se ele insistir em ficar na frente)
              IntPtr f0 = GetForegroundWindow(); if (SteamBig(f0)) ShowWindowAsync(f0, 6);
              if (game != IntPtr.Zero && IsWindow(game) && (GetWindowLong(game, -20) & 0x8) != 0) SetWindowPos(game, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000);
              Front(me);
            }
            else if (cmd == "front") { IntPtr f0 = GetForegroundWindow(); if (SteamBig(f0)) ShowWindowAsync(f0, 6); Front(me); }
            else if (cmd.StartsWith("fronthwnd|")) { long v; if (long.TryParse(cmd.Substring(10), out v)) { ovHwnd = new IntPtr(v); frontTries = 0; Front(ovHwnd); } }
            else if (cmd.StartsWith("frontpid|")) {
              // app que abriu atrás da tela do StarkOS (apps da Microsoft Store): traz a janela dele pra frente
              uint want; if (uint.TryParse(cmd.Substring(9), out want) && want != 0) {
                // 1.42.5 Toy Story 3: processo vivo com musica, janela INVISIVEL
                // (MainWindowHandle 0): frontpid so olhava janela visivel e nunca
                // trazia. Agora inclui invisivel/minimizada, escolhe a maior,
                // restaura/mostra e adota como jogo (GAME|) pra fechar/mudo valerem.
                IntPtr found = IntPtr.Zero; long bestArea = -1;
                EnumWindows((h, l) => {
                  uint wp; GetWindowThreadProcessId(h, out wp);
                  if (wp == want) { RECT wr; GetWindowRect(h, out wr); long area = (long)Math.Max(0, wr.r - wr.l) * Math.Max(0, wr.b - wr.t); if (IsWindowVisible(h)) area += 1L << 40; if (area > bestArea) { bestArea = area; found = h; } return true; }
                  if (Cls(h) == "ApplicationFrameWindow") { IntPtr cw = FindWindowEx(h, IntPtr.Zero, "Windows.UI.Core.CoreWindow", null); uint cp = 0; if (cw != IntPtr.Zero) GetWindowThreadProcessId(cw, out cp); if (cp == want) { found = h; bestArea = long.MaxValue; return false; } }
                  return true;
                }, IntPtr.Zero);
                if (found != IntPtr.Zero) {
                  if (!IsWindowVisible(found)) ShowWindowAsync(found, 5); // SW_SHOW: janela escondida volta
                  ShowWindowAsync(found, 9); Front(found); // SW_RESTORE + frente
                  if (gamePid != want) { game = found; gamePid = want; Out("GAME|" + want + "|" + found.ToInt64() + "|" + Title(found)); }
                }
              }
            }
            else if (cmd.StartsWith("frontproc|")) {
              // traz pra frente a janelinha de um programa (ex.: a pergunta da Steam) pra responder nela com o Cursor ligado
              string want = cmd.Substring(10); IntPtr found = IntPtr.Zero;
              EnumWindows((h, l) => {
                if (!IsWindowVisible(h)) return true;
                uint wp; GetWindowThreadProcessId(h, out wp); if (!PName(wp).StartsWith(want)) return true;
                RECT wr; GetWindowRect(h, out wr); if (wr.r - wr.l < 150 || wr.b - wr.t < 100 || SteamBig(h)) return true;
                found = h; return false;
              }, IntPtr.Zero);
              if (found != IntPtr.Zero && GetForegroundWindow() != found) Front(found);
            }
            else if (cmd == "overlay|on") { overlayMode = true; Out("LOG|overlay|on frente=" + PName(fp0())); overlayFailSent = false; kbdMode = false; mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero); ShowCursor(); if (ovHwnd != IntPtr.Zero && IsWindow(ovHwnd)) Front(ovHwnd); } // solta o clique do A e puxa o foco pro menu na hora: jogo que respeita o foco para de ler o controle por tras
            else if (cmd == "overlay|off") { overlayMode = false; Out("LOG|overlay|off"); kbdMode = false; if (gameMouse) ShowCursor(); else if (DateTime.UtcNow.Ticks - lastPad < 300000000) HideCursor(); }
            // teclado ao vivo: o controle navega no teclado (PAD, sem virar mouse), mas o foco do
            // Windows fica no app/jogo/campo — cada letra aparece na hora onde a pessoa está escrevendo.
            // Diferente do menu do meio, ninguém puxa a janela do teclado pra frente (kbdMode).
            else if (cmd == "kbd|on") { overlayMode = true; kbdMode = true; mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero); }
            else if (cmd == "kbd|off") { overlayMode = false; kbdMode = false; if (gameMouse) ShowCursor(); else if (DateTime.UtcNow.Ticks - lastPad < 300000000) HideCursor(); }
            else if (cmd.StartsWith("type|")) { WaitType(); try { TypeText(Encoding.UTF8.GetString(Convert.FromBase64String(cmd.Substring(5)))); } catch {} }
            else if (cmd == "key|enter") { WaitType(); SendScan(0x1C, false, false); Thread.Sleep(15); SendScan(0x1C, true, false); }
            else if (cmd == "key|all") { WaitType(); SendScan(0x1D, false, false); Thread.Sleep(20); SendScan(0x1E, false, false); Thread.Sleep(20); SendScan(0x1E, true, false); Thread.Sleep(20); SendScan(0x1D, true, false); } // Ctrl+A: seleciona o texto que já estava no campo (igual ao Edge do Xbox)
            else if (cmd == "key|back") { WaitType(); SendScan(0x0E, false, false); Thread.Sleep(15); SendScan(0x0E, true, false); }
            else if (cmd.StartsWith("media|")) { byte mv = cmd == "media|next" ? (byte)0xB0 : cmd == "media|prev" ? (byte)0xB1 : (byte)0xB3; keybd_event(mv, 0, 1, UIntPtr.Zero); keybd_event(mv, 0, 3, UIntPtr.Zero); }
            else if (cmd == "hidetaskbar") {
              // um app (ex.: Spotify) abriu a área de trabalho do Windows sem o jogador pedir, ou o jogador voltou
              // do Windows pro StarkOS: só esconde a barra e devolve a tela toda. NUNCA matar o Explorer aqui:
              // o Windows religa ele na hora (AutoRestartShell), a barra voltava a cada poucos segundos e o
              // StarkOS ficava travando/piscando e voltando pra tela inicial ao abrir um app.
              if (stark) { taskbarShown = true; Taskbar(false); }
            }
            else if (cmd.StartsWith("mmove|")) { var mv = cmd.Split('|'); int mx2, my2; if (mv.Length == 3 && int.TryParse(mv[1], out mx2) && int.TryParse(mv[2], out my2)) { mouse_event(0x0001, mx2, my2, 0, UIntPtr.Zero); lastInject = DateTime.UtcNow.Ticks; ShowCursor(); } } // controle pelo celular
            else if (cmd == "mclick|l" || cmd == "mclick|r") { bool rr = cmd.EndsWith("r"); mouse_event(rr ? 0x0008u : 0x0002u, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(30); mouse_event(rr ? 0x0010u : 0x0004u, 0, 0, 0, UIntPtr.Zero); lastInject = DateTime.UtcNow.Ticks; }
            else if (cmd.StartsWith("mscroll|")) { int sn; if (int.TryParse(cmd.Substring(8), out sn)) { mouse_event(0x0800, 0, 0, sn * 120, UIntPtr.Zero); lastInject = DateTime.UtcNow.Ticks; } }
            else if (cmd.StartsWith("vk|")) { int vkn; if (int.TryParse(cmd.Substring(3), out vkn) && vkn > 0 && vkn < 256) { Key((byte)vkn, true); Thread.Sleep(20); Key((byte)vkn, false); lastInject = DateTime.UtcNow.Ticks; } }
            else if (cmd == "chatopen") {
              // teclado abriu dentro de um jogo: o chat tem que estar aberto e focado ANTES da
              // primeira letra (digitação ao vivo). Roblox abre com a barra (ou clicando na caixa
              // se a setinha ficou sobre ela); Minecraft abre com T. Outro jogo: só devolve o foco
              // e digita no que estiver focado (não inventa tecla que pode mexer no personagem).
              IntPtr alvoC = (game != IntPtr.Zero && IsWindow(game)) ? game : kbdPrev;
              uint alvoPid = 0; if (alvoC != IntPtr.Zero) GetWindowThreadProcessId(alvoC, out alvoPid);
              string pnC = alvoPid != 0 ? PName(alvoPid) : "", ttC = alvoC != IntPtr.Zero ? Title(alvoC).ToLower() : "";
              bool robloxC = pnC.Contains("roblox"), mineC = pnC.Contains("minecraft") || ttC.Contains("minecraft");
              if (robloxC || mineC) System.Threading.Interlocked.Exchange(ref typeWaitUntil, DateTime.UtcNow.Ticks + 17000000); // segura as letras até o chat abrir
              ThreadPool.QueueUserWorkItem(_ => {
                try {
                  if (alvoC != IntPtr.Zero && IsWindow(alvoC)) Front(alvoC);
                  if (!robloxC && !mineC) return;
                  Thread.Sleep(650); // o jogo demora pra voltar e "esquece" o campo de texto
                  if (mineC) { SendScan(0x14, false, false); Thread.Sleep(20); SendScan(0x14, true, false); Thread.Sleep(400); return; } // T abre o chat do Minecraft
                  bool clicou = false; PT cp3; RECT gr2;
                  if (alvoC != IntPtr.Zero && IsWindow(alvoC) && GetWindowRect(alvoC, out gr2) && GetCursorPos(out cp3)) {
                    int gwW2 = gr2.r - gr2.l, gwH2 = gr2.b - gr2.t, relX2 = cp3.x - gr2.l, relY2 = cp3.y - gr2.t;
                    // setinha sobre a caixa do chat (abaixo da barrinha do topo, onde fica o botão que
                    // abre/fecha o chat): clica nela pra focar, sem apertar a barra de novo
                    if (relX2 >= 0 && relX2 < gwW2 * 55 / 100 && relY2 > gwH2 * 6 / 100 && relY2 < gwH2 * 40 / 100) {
                      mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(40); mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero);
                      clicou = true; Thread.Sleep(450);
                    }
                  }
                  if (!clicou) {
                    TypeChar('/'); Thread.Sleep(500); // abre o chat (se já estava aberto, a barra entra no campo...)
                    SendScan(0x0E, false, false); Thread.Sleep(15); SendScan(0x0E, true, false); Thread.Sleep(250); // ...e sai com o apagar
                  }
                } catch {}
              });
            }
            else if (cmd == "closeall") { int c2 = CloseAll((uint)pid); uint keep = (uint)pid; ThreadPool.QueueUserWorkItem(_ => { Thread.Sleep(3000); KillBackground(); int f = ForceLeft(keep); Out("FORCED|" + f); }); game = IntPtr.Zero; gamePid = 0; minGame = IntPtr.Zero; minGamePid = 0; try { File.Delete(minF); } catch {} Out("NOGAME"); Out("CLOSED|" + c2); }
            else if (cmd == "vol|get") VolStatus();
            else if (cmd.StartsWith("vol|")) { var v = Vol(); float f; if (v != null && float.TryParse(cmd.Substring(4), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out f)) { Guid g0 = Guid.Empty; v.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(1, f)), ref g0); v.SetMute(false, ref g0); } VolStatus(); }
            else if (cmd == "mute") { var v = Vol(); if (v != null) { bool m; v.GetMute(out m); Guid g0 = Guid.Empty; v.SetMute(!m, ref g0); } VolStatus(); }
            else if (cmd == "bat|get") {
              string r = "BAT|none";
              try { for (uint i = 0; i < 4; i++) { XBat bb; XState st0; if (XInputGetState(i, out st0) == 0 && XInputGetBatteryInformation(i, 0, out bb) == 0) { r = "BAT|xbox|" + bb.level + "|" + bb.type; break; } } } catch {}
              if (r == "BAT|none" && (DateTime.UtcNow.Ticks - psTime) < 50000000 && psBat >= 0) r = "BAT|ps|" + psBat;
              Out(r);
            }
            else if (cmd == "sleepscreen") { ShowCursor(); PostMessage(new IntPtr(0xFFFF), 0x0112, new IntPtr(0xF170), new IntPtr(2)); }
            else if (cmd == "perf|get") Perf();
            else if (cmd == "keepsteam|on") keepSteam = true;
            else if (cmd == "keepsteam|off") keepSteam = false;
            else if (cmd == "killbg") { foreach (var n in BG) { if (keepSteam && n.StartsWith("steam")) continue; foreach (var p in Process.GetProcessesByName(n)) { try { if ((uint)p.Id != gamePid) p.Kill(); } catch {} } } }
            else if (cmd == "cloak|on" || cmd == "cloak|off") {
              // isolamento rapido: o ajudante ja esta elevado e de pe, chama SO
              // o HidHideCLI com argumento fixo (nada alem disso) e confirma.
              // Antes cada cloak disparava tarefa admin + PowerShell (~2 s) e
              // o jogo recebia o controle no comeco do menu.
              bool con = cmd == "cloak|on"; int crc = 1;
              try {
                string cli = null;
                foreach (var cand in new[] {
                  System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Nefarius Software Solutions", "HidHide", "x64", "HidHideCLI.exe"),
                  System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Nefarius Software Solutions e.U.", "HidHide", "x64", "HidHideCLI.exe"),
                  System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Nefarius Software Solutions", "HidHide", "HidHideCLI.exe"),
                  System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Nefarius Software Solutions e.U.", "HidHide", "HidHideCLI.exe"),
                  System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Nefarius Software Solutions", "HidHide", "x64", "HidHideCLI.exe"),
                  System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Nefarius Software Solutions", "HidHide", "HidHideCLI.exe")
                }) if (System.IO.File.Exists(cand)) { cli = cand; break; }
                if (cli != null) {
                  var psi = new ProcessStartInfo(cli, con ? "--cloak-on" : "--cloak-off") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
                  using (var pr = Process.Start(psi)) { pr.StandardOutput.ReadToEndAsync(); pr.StandardError.ReadToEndAsync(); if (pr.WaitForExit(4000)) crc = pr.ExitCode; else { try { pr.Kill(); } catch {} } }
                }
              } catch {}
              Out("CLOAK|" + (con ? "on" : "off") + "|" + crc);
            }
            else if (cmd.StartsWith("gamemute|on")) { uint mp; MuteGame(cmd.Length > 12 && uint.TryParse(cmd.Substring(12), out mp) ? mp : gamePid, true); }
            else if (cmd.StartsWith("gamemute|off")) { uint mp; MuteGame(cmd.Length > 13 && uint.TryParse(cmd.Substring(13), out mp) ? mp : 0, false); }
            else if (cmd == "snap|on") { snapWin = game; snapOn = game != IntPtr.Zero; }
            else if (cmd == "snap|off") snapOn = false;
            else if (cmd == "gamemouse|on") { gameMouse = true; restX = 0; restY = 0; lastCursorForce = 0; ShowCursor(); } // força a setinha na hora, mesmo sem mouse físico
            else if (cmd == "gamemouse|off") { gameMouse = false; HideCursor(); }
            else if (cmd == "killosk") { foreach (var n in new[] { "osk", "TextInputHost" }) foreach (var p in Process.GetProcessesByName(n)) { try { p.Kill(); } catch {} } } // fecha o teclado do Windows: quem escreve é o teclado do StarkOS
            else if (cmd == "uacnormal") {
              // tela de permissão do Windows (UAC) na área de trabalho NORMAL, sem escurecer a tela:
              // na área segura nenhuma janela do StarkOS aparece e o clique do controle não chega,
              // então não dava pra apertar Sim/Não sem mouse. Só esse valor muda: o UAC continua
              // ligado e perguntando igual (EnableLUA não é tocado). Precisa do ajudante administrador.
              try {
                string rp = string.Join(((char)92).ToString(), new[] { "SOFTWARE", "Microsoft", "Windows", "CurrentVersion", "Policies", "System" });
                using (var rk = Registry.LocalMachine.CreateSubKey(rp)) {
                  object cur = rk.GetValue("PromptOnSecureDesktop");
                  if (cur == null || (int)cur != 0) rk.SetValue("PromptOnSecureDesktop", 0, RegistryValueKind.DWord);
                }
                Out("UACOK");
              } catch (Exception e) { Out("UACFAIL|" + e.Message); }
            }
            else if (cmd == "poweroff") powerOff = true; // desligando/reiniciando: a barra do Windows não precisa aparecer
            else if (cmd == "kbdprev") { IntPtr pf = GetForegroundWindow(); uint pp = 0; if (pf != IntPtr.Zero) GetWindowThreadProcessId(pf, out pp); if (pf != IntPtr.Zero && pp != (uint)pid) kbdPrev = pf; else if (game != IntPtr.Zero && IsWindow(game)) kbdPrev = game; else kbdPrev = IntPtr.Zero; } // guarda a janela de antes do teclado; abrindo pelo menu do meio quem está na frente é o StarkOS, então vale a janela do jogo conhecida
            else if (cmd == "kbdfocus") { IntPtr alvo2 = (kbdPrev != IntPtr.Zero && IsWindow(kbdPrev)) ? kbdPrev : ((game != IntPtr.Zero && IsWindow(game)) ? game : IntPtr.Zero); if (alvo2 != IntPtr.Zero) Front(alvo2); } // foco de volta pro app/jogo com o teclado aberto por cima (digitação ao vivo)
            else if (cmd == "kbdback") { IntPtr alvo = (kbdPrev != IntPtr.Zero && IsWindow(kbdPrev)) ? kbdPrev : ((game != IntPtr.Zero && IsWindow(game)) ? game : IntPtr.Zero); if (alvo != IntPtr.Zero) { Front(alvo); if (gameMouse) { lastCursorForce = 0; ShowCursor(); } else HideCursor(); } kbdPrev = IntPtr.Zero; } // devolve pra ela (navegador, app ou jogo)
            else if (cmd == "freeze|on") { freezeWant = gamePid; freezeSince = DateTime.UtcNow.Ticks; } // só pausa depois que o menu estiver na frente
            else if (cmd == "freeze|off") { freezeWant = 0; Unfreeze(); }
            else if (cmd == "homeprio|on") { foreach (var sp in Process.GetProcessesByName("StarkOS")) { try { sp.PriorityClass = ProcessPriorityClass.AboveNormal; } catch {} } if (gamePid != 0 && !IsAC(gamePid)) { try { Process.GetProcessById((int)gamePid).PriorityClass = ProcessPriorityClass.BelowNormal; } catch {} } }
            else if (cmd == "homeprio|off") { foreach (var sp in Process.GetProcessesByName("StarkOS")) { try { sp.PriorityClass = ProcessPriorityClass.Normal; } catch {} } if (gamePid != 0 && !IsAC(gamePid)) { try { Process.GetProcessById((int)gamePid).PriorityClass = perfOn ? ProcessPriorityClass.High : ProcessPriorityClass.Normal; } catch {} } }
            else if (cmd == "prio|on") { perfOn = true; Prio(gamePid, true); }
            else if (cmd == "prio|off") { perfOn = false; Prio(gamePid, false); }
            else if (cmd.StartsWith("launch|")) { homeWantUntil = DateTime.MinValue; pend = cmd.Substring(7); pendUntil = DateTime.UtcNow.AddSeconds(150); }
            else if (cmd == "gamerestore" || cmd.StartsWith("gamerestore-type|")) {
              // voltar pro jogo que foi minimizado pro menu aparecer. Com texto (teclado aberto com o
              // jogo minimizado, ex.: nome de usuário): restaura, foca, clica onde a setinha estava
              // (se o Cursor estiver ligado), digita o texto coletado e aperta Enter.
              string textoR = null;
              if (cmd.StartsWith("gamerestore-type|")) { try { textoR = Encoding.UTF8.GetString(Convert.FromBase64String(cmd.Substring(17))); } catch { textoR = ""; } }
              IntPtr alvoR = (minGame != IntPtr.Zero && IsWindow(minGame)) ? minGame : ((game != IntPtr.Zero && IsWindow(game)) ? game : IntPtr.Zero);
              minGame = IntPtr.Zero; minGamePid = 0; try { File.Delete(minF); } catch {}
              homeWantUntil = DateTime.MinValue; freezeWant = 0; Unfreeze();
              if (alvoR != IntPtr.Zero) {
                game = alvoR; GetWindowThreadProcessId(alvoR, out gamePid);
                ShowWindowAsync(alvoR, 9); Front(alvoR); // SW_RESTORE: a mesma janela que foi minimizada
                if (textoR != null) ThreadPool.QueueUserWorkItem(_ => {
                  try {
                    Thread.Sleep(800); // o jogo demora pra voltar da minimização e focar o campo de novo
                    if (!IsWindow(alvoR)) return; // fechou enquanto estava minimizado: não trava
                    Front(alvoR); Thread.Sleep(250);
                    if (gameMouse) { mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(40); mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(300); }
                    TypeText(textoR);
                    SendScan(0x1C, false, false); Thread.Sleep(15); SendScan(0x1C, true, false); // Enter = enviar
                  } catch {}
                });
              }
              Out("GAMERESTORE");
              if (gameMouse) ShowCursor(); else if (DateTime.UtcNow.Ticks - lastPad < 300000000) HideCursor();
            }
            else if (cmd == "resume" && ((game != IntPtr.Zero && IsWindow(game)) || (minGame != IntPtr.Zero && IsWindow(minGame)))) {
              homeWantUntil = DateTime.MinValue; freezeWant = 0; Unfreeze();
              if (minGame != IntPtr.Zero && IsWindow(minGame)) { game = minGame; gamePid = minGamePid; ShowWindowAsync(minGame, 9); minGame = IntPtr.Zero; minGamePid = 0; try { File.Delete(minF); } catch {} Out("GAMERESTORE"); }
              Front(game); if (gameMouse) ShowCursor(); else if (DateTime.UtcNow.Ticks - lastPad < 300000000) HideCursor();
            }
            else if ((cmd == "close" || cmd.StartsWith("close|")) && (game != IntPtr.Zero || cmd.Length > 6)) {
              IntPtr g = game; uint gp = gamePid;
              if (gp == 0 && cmd.Length > 6) uint.TryParse(cmd.Substring(6), out gp); // fechar de verdade mesmo se o ajudante ja esqueceu a janela
              if (g == IntPtr.Zero && gp != 0) { /* sem janela conhecida: mata a arvore abaixo */ }
              if (IsWindow(g)) PostMessage(g, 0x0010, IntPtr.Zero, IntPtr.Zero);
              string gn = PName(gp);
              pend = null; pendUntil = DateTime.MinValue; // o pedido de abrir já foi atendido: não adota mais janela nenhuma
              if (gn != "" && gn != "explorer" && !gn.StartsWith("steam") && gn != "starkos") { closedName = gn; closeUntil = DateTime.UtcNow.AddSeconds(30); }
              ThreadPool.QueueUserWorkItem(_ => {
                Thread.Sleep(2000);
                if (gp != 0 && Alive(gp) && gn != "explorer") KillTree(gp);
                // fecha também as outras partes do mesmo jogo que ficaram abertas (som, recarregamento...)
                if (gn != "" && gn != "explorer" && !gn.StartsWith("steam") && gn != "starkos") foreach (var p in Process.GetProcessesByName(gn)) { try { p.Kill(); } catch {} }
              });
              game = IntPtr.Zero; gamePid = 0; minGame = IntPtr.Zero; minGamePid = 0; try { File.Delete(minF); } catch {} Out("NOGAME"); Front(me);
            }
          }
        }
        // jogo fechou (inclusive enquanto estava minimizado pro menu aparecer): esquece ele, sem travar
        if (tick % 20 == 0 && game != IntPtr.Zero && !IsWindow(game) && !(gamePid != 0 && Alive(gamePid))) { game = IntPtr.Zero; gamePid = 0; minGame = IntPtr.Zero; minGamePid = 0; try { File.Delete(minF); } catch {} Out("NOGAME"); }

        if (stark) {
          if (tick % 8 == 0) {
            IntPtr fg = GetForegroundWindow(); uint fp = 0; if (fg != IntPtr.Zero) GetWindowThreadProcessId(fg, out fp);
            bool wasMine = mine; // a tela inicial estava na frente antes desta janela aparecer?
            mine = fp == (uint)pid;
            if (!mine && fg != IntPtr.Zero && NeverGame(fp, Cls(fg))) {
              // console/AMD na frente nunca vira jogo: se a tela inicial estava
              // na frente, ela volta pra frente (o flash não rouba a tela)
              if (wasMine && !overlayMode && !kbdMode) Front(me);
            }
            // o menu do botão do meio (ou a tela inicial que acabou de ser pedida) TEM que ficar na frente:
            // se o jogo continuar na frente, o controle mexe nele por trás. Puxa de volta; se o jogo
            // não deixar de jeito nenhum (tela cheia exclusiva/anti-cheat, ex.: Marvel Rivals), em vez
            // de brigar pelo primeiro plano e assustar com aviso de problema, MINIMIZA a janela do
            // jogo, mostra o menu normalmente e restaura a mesma janela ao voltar (resume/gamerestore).
            // Jogo normal, que deixa o menu ficar por cima, nunca é minimizado.
            if (!mine && fg != IntPtr.Zero && Cls(fg) != "#32770" && PName(fp) != "consent") { // tela de permissão do Windows: não puxa o menu por cima dela
              IntPtr wantH = (overlayMode && !kbdMode) ? ovHwnd : (DateTime.UtcNow < homeWantUntil ? me : IntPtr.Zero); // teclado aberto: quem fica na frente é o app/jogo, não a janela do teclado
              if (wantH != IntPtr.Zero && IsWindow(wantH) && (DateTime.UtcNow - lastFrontTry).TotalMilliseconds > 300) {
                lastFrontTry = DateTime.UtcNow; frontTries++;
                bool fgJogo = game != IntPtr.Zero && (fg == game || (gamePid != 0 && fp == gamePid));
                if (overlayMode && !kbdMode && IsWorkApp(fp) && frontTries >= 8 && !overlayFailSent) {
                  // app de trabalho/stream nao deixa o menu assumir: NUNCA minimiza e NUNCA fica
                  // preso navegando num menu invisivel. Desiste do menu, devolve o foco pro app
                  // (Cursor volta a mexer se estava ligado) e avisa o StarkOS pra fechar o menu.
                  overlayFailSent = true; overlayMode = false; frontTries = 0;
                  Out("OVERLAYFAIL|" + PName(fp)); Front(fg);
                }
                else if (fgJogo && !IsWorkApp(fp) && frontTries >= 5 && minGame == IntPtr.Zero && IsWindowVisible(fg) && !IsIconic(fg)) {
                  minGame = fg; minGamePid = fp; game = fg; gamePid = fp;
                  try { File.WriteAllText(minF, fg.ToInt64() + "," + fp); } catch {}
                  ShowWindowAsync(fg, 6); // SW_MINIMIZE: só quando o menu não conseguiu ficar na frente
                  Out("GAMEMIN|" + PName(fp));
                  frontTries = 0; Front(wantH);
                } else {
                  Front(wantH);
                  if (frontTries == 12) Out("FGFAIL|" + PName(fp)); // uma vez só, e só se nem minimizando resolveu
                }
              }
            } else if (mine) frontTries = 0;
            if (!mine) {
              string c = fg == IntPtr.Zero ? "" : Cls(fg);
              if (fg == IntPtr.Zero || c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd") {
                // só volta pra tela inicial se ninguém acabou de pedir outra coisa (teclado, menu, voltar ao jogo)
                if (!overlayMode && (DateTime.UtcNow - lastCmd).TotalSeconds > 2.5) {
                  if (game != IntPtr.Zero && IsWindow(game) && (DateTime.UtcNow - lastResume).TotalSeconds < 6) Front(game);
                  else { Front(me); Out("FRONT"); }
                }
              }
              else if (c != "Windows.UI.Core.CoreWindow" && c != "MultitaskingViewFrame" && c != "ForegroundStaging" && c != "TaskSwitcherWnd" && c != "#32770" && c != "OSKMainClass" && PName(fp) != "consent" && !NeverGame(fp, c) && IsWindowVisible(fg)) { // consent = tela de permissão e console/AMD: nunca viram "jogo", nunca tela cheia
                if (closedName != null && DateTime.UtcNow < closeUntil && fp != 0 && string.Equals(PName(fp), closedName, StringComparison.OrdinalIgnoreCase)) {
                  // o jogo que acabou de ser fechado tentou abrir de novo (a Steam fez isso): fecha de novo
                  KillTree(fp); Thread.Sleep(15); tick++; continue;
                }
                if (pend != null && DateTime.UtcNow < pendUntil) lastPendSeen = DateTime.UtcNow;
                if (!done.Contains(fg.ToInt64()) && SteamBig(fg) && !(pend != null && DateTime.UtcNow < pendUntil) && (DateTime.UtcNow - lastPendSeen).TotalSeconds > 20) {
                  // a Steam abriu sozinha por cima: manda ela pra barra e volta pra tela certa
                  done.Add(fg.ToInt64()); ShowWindowAsync(fg, 6);
                  if (game != IntPtr.Zero && IsWindow(game)) Front(game); else { Front(me); Out("FRONT"); }
                  Thread.Sleep(15); tick++; continue;
                }
                if (!done.Contains(fg.ToInt64())) {
                  done.Add(fg.ToInt64());
                  if (IsWorkApp(fp)) { // TikTok/OBS adotado como APP: maximiza, menu por cima, Cursor clica
                    Out("LOG|app de trabalho adotado: " + PName(fp) + (IsElevated(fp) ? " (elevado/admin: clique precisa do ajudante admin)" : ""));
                    if (!IsZoomed(fg)) ShowWindowAsync(fg, 3);
                  }
                  if (pend != null && DateTime.UtcNow < pendUntil) { string k2 = (pend == "app" && IsGameProc(fp, c)) ? "game" : pend; pidKind[fp] = k2; MakeFull(fg, k2 == "game"); }
                  else {
                    // qualquer janela grande (Steam, apps...) ocupa a tela toda
                    RECT r0; GetWindowRect(fg, out r0);
                    int sw = GetSystemMetrics(0), sh = GetSystemMetrics(1);
                    if ((GetWindowLong(fg, -16) & 0x00C00000) == 0x00C00000 && (r0.r - r0.l) > sw / 2 && (r0.b - r0.t) > sh / 2) {
                      if (IsZoomed(fg)) ShowWindowAsync(fg, 9);
                      ShowWindowAsync(fg, 3);
                    }
                  }
                }
                string pn = PName(fp), ttl = Title(fg);
                bool steamUi = pn.StartsWith("steam"), bp = ttl.Contains("Big Picture");
                if (fg != game && (!steamUi || bp)) { game = fg; gamePid = fp; Out("GAME|" + fp + "|" + fg.ToInt64() + "|" + ttl); if (perfOn) Prio(fp, true); }
              }
            }
          }
          // junta o controle de Xbox e o de PS
          int btn = 0, lx = 0, ly = 0, rx = 0, ry = 0;
          if (xi > 0) {
            for (uint i = 0; i < 4; i++) {
              XState st; uint r = 1;
              try { r = xi == 2 ? XInputGetStateEx(i, out st) : XInputGetState(i, out st); }
              catch { xi = xi == 2 ? 1 : 0; break; }
              if (r == 0) { btn |= st.pad.buttons; if (Math.Abs((int)st.pad.lx) > Math.Abs(lx)) lx = st.pad.lx; if (Math.Abs((int)st.pad.ly) > Math.Abs(ly)) ly = st.pad.ly; if (Math.Abs((int)st.pad.rx) > Math.Abs(rx)) rx = st.pad.rx; if (Math.Abs((int)st.pad.ry) > Math.Abs(ry)) ry = st.pad.ry; }
            }
          }
          if ((DateTime.UtcNow.Ticks - psTime) < 5000000) {
            btn |= psButtons;
            if (Math.Abs(psLX) > Math.Abs(lx)) lx = psLX; if (Math.Abs(psLY) > Math.Abs(ly)) ly = psLY; if (Math.Abs(psRX) > Math.Abs(rx)) rx = psRX; if (Math.Abs(psRY) > Math.Abs(ry)) ry = psRY;
          }
          int pressed = btn & ~prevBtn, released = prevBtn & ~btn;

          // botão do meio (Xbox / PS)
          bool guide = (btn & 0x0400) != 0 || ((btn & 0x30) == 0x30);
          if (guide && !guideDown) { Out(mine ? "GUIDE" : "COMBO"); guideSince = DateTime.UtcNow.Ticks; emergDone = false; }
          // botão de emergência: segurar o botão do meio por 10 segundos reinicia o StarkOS
          if (guide && guideDown && !emergDone && DateTime.UtcNow.Ticks - guideSince > 100000000) {
            emergDone = true; Unfreeze(); Out("EMERG");
            ThreadPool.QueueUserWorkItem(_ => {
              Thread.Sleep(4000);
              // o StarkOS não respondeu (travado): o ajudante fecha e abre ele de novo
              try { if (!proc.HasExited && !string.IsNullOrEmpty(starkExe)) { foreach (var sp in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(starkExe))) { try { sp.Kill(); } catch {} } Thread.Sleep(800); bool adm = new System.Security.Principal.WindowsPrincipal(System.Security.Principal.WindowsIdentity.GetCurrent()).IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator); if (adm) Process.Start("runas.exe", "/trustlevel:0x20000 " + (char)34 + starkExe + (char)34); else Process.Start(starkExe); } } catch {}
            });
          }
          guideDown = guide;
          // Mod Menu estilo jogo: LB+RB juntos ou RB+X abre/fecha sobre o jogo
          bool modCombo = ((btn & 0x0300) == 0x0300) || ((btn & 0x4200) == 0x4200);
          if (modCombo && !modComboDown && (DateTime.UtcNow - lastModCombo).TotalMilliseconds > 600) { lastModCombo = DateTime.UtcNow; Out("MODCOMBO"); }
          modComboDown = modCombo;
          bool padActive = btn != 0 || Math.Abs(lx) > 9000 || Math.Abs(ly) > 9000 || Math.Abs(rx) > 9000 || Math.Abs(ry) > 9000;
          long nowT = DateTime.UtcNow.Ticks;
          // avisa de tempos em tempos enquanto o controle está em uso (antes avisava só na primeira mexida
          // e o StarkOS achava que o jogador tinha parado de usar o controle: o teclado não abria sozinho)
          if (padActive) { lastPad = nowT; if (nowT - lastPadOut > 5000000) { lastPadOut = nowT; Out("PADUSE"); } }
          // a tela do StarkOS está aparecendo, mas o Windows deixou o "foco" em outra janela escondida:
          // o controle parava de funcionar. Agora o StarkOS pega o foco de volta na hora.
          if (padActive && !mine && !overlayMode && nowT - lastFix > 8000000) {
            PT cp0; cp0.x = GetSystemMetrics(0) / 2; cp0.y = GetSystemMetrics(1) / 3;
            IntPtr top = GetAncestor(WindowFromPoint(cp0), 2); uint tp = 0;
            if (top != IntPtr.Zero) GetWindowThreadProcessId(top, out tp);
            // mas se a janela da frente está à mostra (uma pergunta da Steam, do Windows...), deixa ela: é nela que o jogador está mexendo
            IntPtr fw = GetForegroundWindow(); bool fwShown = false;
            if (fw != IntPtr.Zero && IsWindowVisible(fw)) {
              RECT fr; GetWindowRect(fw, out fr); PT fc; fc.x = (fr.l + fr.r) / 2; fc.y = (fr.t + fr.b) / 2;
              fwShown = (fr.r - fr.l) > 40 && GetAncestor(WindowFromPoint(fc), 2) == fw;
            }
            if (tp == (uint)pid && !fwShown) { lastFix = nowT; Front(me); Out("FRONT"); }
          }

          // central de controle aberta: o controle anda pelo menu (não importa qual janela está na frente)
          if (overlayMode) {
            if (emuSent) { emuSent = false; Out("EMU|0"); } // menu/teclado aberto: some a setinha própria do StarkOS
            string pdir = (btn & 0x1) != 0 || ly > 16000 ? "up" : (btn & 0x2) != 0 || ly < -16000 ? "down" : (btn & 0x4) != 0 || lx < -16000 ? "left" : (btn & 0x8) != 0 || lx > 16000 ? "right" : null;
            if (pdir != heldDir) { heldDir = pdir; if (pdir != null) { Out("PAD|" + pdir); dirNext = nowT + 3800000; } }
            else if (pdir != null && nowT > dirNext) { Out("PAD|" + pdir); dirNext = nowT + 1200000; }
            if ((pressed & 0x1000) != 0) Out("PAD|a");
            if ((pressed & 0x2000) != 0) Out("PAD|b");
            if ((pressed & 0x4000) != 0) Out("PAD|x");
            if ((pressed & 0x8000) != 0) Out("PAD|y");
            if ((pressed & 0x0010) != 0) Out("PAD|start");
            if ((pressed & 0x0100) != 0) Out("PAD|lb");
            if ((pressed & 0x0200) != 0) Out("PAD|rb");
            prevBtn = btn; Thread.Sleep(15); tick++; continue;
          }

          // o controle SÓ vira mouse quando o jogador liga o Cursor no menu do meio (gameMouse).
          // Nada de ligar sozinho ao entrar num app (Twitch, Edge, Steam, janelinha de aviso):
          // o menu mostrava Desligado e a setinha aparecia mesmo assim, e o João pediu pra parar.
          bool emu = gameMouse && !overlayMode && !guide;
          // jogo com anti-cheat na frente: avisa uma vez que o Cursor está ligado de propósito (igual ao mouse do Steam)
          if (emu && !mine) { uint afp; GetWindowThreadProcessId(GetForegroundWindow(), out afp); if (IsAC(afp)) { if (!acWarned) { acWarned = true; Out("ACPAUSE"); } } else acWarned = false; }
          // avisa o StarkOS quando o controle vira mouse (e quando deixa de ser): é ele que desenha
          // a setinha própria na tela, sem depender da setinha do Windows (some sem mouse físico)
          if (emu != emuSent) { emuSent = emu; Out("EMU|" + (emu ? "1" : "0")); }
          if (tick % 4 == 0) {
            PT cp; GetCursorPos(out cp); LII l2 = new LII(); l2.size = 8; GetLastInputInfo(ref l2);
            bool moved = cp.x != lastPos.x || cp.y != lastPos.y, typed = l2.time != lastInput;
            bool byMe = (nowT - lastInject) < 2000000 || (nowT - lastPad) < 2000000;
            if (moved && typed && !byMe) ShowCursor();
            else if (typed && !byMe && !moved && (nowT - lastPad) > 30000000) ShowCursor();
            else if (emu) ShowCursor(); // Cursor ligado no menu: setinha viva mesmo sem mouse físico
            else if (padActive) HideCursor();
            lastPos = cp; lastInput = l2.time;
          }
          if (emu && cursorHidden) ShowCursor();

          // controle como mouse nos aplicativos (Edge, Arquivos...)
          if (emu) {
            if (padActive) lastInject = nowT;
            // zona morta redonda e maior + filtro de "analógico gasto": parado num cantinho por 1 s vira o novo centro (a setinha não anda sozinha)
            double sx = lx - restX, ryy = ly - restY, mag = Math.Sqrt(sx * sx + ryy * ryy);
            if (Math.Abs(lx - lastLx) < 600 && Math.Abs(ly - lastLy) < 600 && mag < 14000) { if (stillSince == 0) stillSince = nowT; else if (nowT - stillSince > 10000000) { restX = lx; restY = ly; sx = 0; ryy = 0; mag = 0; } } else stillSince = 0;
            lastLx = lx; lastLy = ly;
            double dz = 9500, vx = 0, vy = 0;
            if (mag > dz) { double k = (mag - dz) / (32767 - dz) / mag; vx = sx * k; vy = ryy * k; }
            accX += Math.Sign(vx) * vx * vx * 26; accY += -Math.Sign(vy) * vy * vy * 26;
            int mx = (int)accX, my = (int)accY; accX -= mx; accY -= my;
            if (mx != 0 || my != 0) mouse_event(0x0001, mx, my, 0, UIntPtr.Zero);
            if (Math.Abs(ry) > 9000) { if (wheelWait <= 0) { mouse_event(0x0800, 0, 0, ry > 0 ? 60 : -60, UIntPtr.Zero); wheelWait = Math.Abs(ry) > 25000 ? 2 : 5; } else wheelWait--; } else wheelWait = 0;
            if (Math.Abs(rx) > 9000) { if (wheelWaitX <= 0) { mouse_event(0x1000, 0, 0, rx > 0 ? 60 : -60, UIntPtr.Zero); wheelWaitX = Math.Abs(rx) > 25000 ? 2 : 5; } else wheelWaitX--; } else wheelWaitX = 0; // analógico direito também rola pros lados
            if ((pressed & 0x1000) != 0) {
              mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero);
              try {
                PT cp2;
                if (GetCursorPos(out cp2)) {
                  // avisa onde foi o clique: o ajudante de texto vê se embaixo da setinha tem um campo
                  // de texto (busca do navegador/Twitch...) e abre o teclado pelo CLIQUE, mesmo se o
                  // campo já estava selecionado (só pela mudança de foco ele não abria na segunda vez)
                  try { File.WriteAllText(Path.Combine(dir, "clique.txt"), cp2.x + "," + cp2.y + "," + nowT); } catch {}
                  // clicou no chat do Roblox (parte de cima, do lado esquerdo, incluindo o botãozinho
                  // na barrinha do topo): o jogo desenha o próprio chat, então o StarkOS não percebe
                  // pelo campo de texto do Windows. Avisa pra abrir o teclado na hora.
                  IntPtr fgW = GetForegroundWindow(); uint fgP = 0; if (fgW != IntPtr.Zero) GetWindowThreadProcessId(fgW, out fgP);
                  bool robloxFg = fgP != 0 && PName(fgP).Contains("roblox");
                  if (!mine && (robloxFg || (gamePid != 0 && PName(gamePid).Contains("roblox")))) {
                    IntPtr gw = robloxFg ? fgW : game; RECT gr;
                    if (gw != IntPtr.Zero && IsWindow(gw) && GetWindowRect(gw, out gr)) {
                      int gwW = gr.r - gr.l, gwH = gr.b - gr.t, relX = cp2.x - gr.l, relY = cp2.y - gr.t;
                      if (relX >= 0 && relX < gwW * 55 / 100 && relY >= 0 && relY < gwH * 40 / 100) Out("TEXTCLICK");
                    }
                  }
                }
              } catch {}
            }
            if ((released & 0x1000) != 0) mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero);
            if ((pressed & 0x4000) != 0) { mouse_event(0x0008, 0, 0, 0, UIntPtr.Zero); mouse_event(0x0010, 0, 0, 0, UIntPtr.Zero); }
            if ((pressed & 0x2000) != 0) Combo(0x12, 0x25);           // B = voltar
            if ((pressed & 0x8000) != 0) Out("KBD");                 // Y = teclado do StarkOS (nunca o teclado gigante do Windows)
            if ((pressed & 0x0100) != 0) Combo(0x11, 0x10, 0x09);     // LB = aba anterior
            if ((pressed & 0x0200) != 0) Combo(0x11, 0x09);           // RB = próxima aba
            if ((pressed & 0x0001) != 0) Combo(0x26); if ((pressed & 0x0002) != 0) Combo(0x28);
            if ((pressed & 0x0004) != 0) Combo(0x25); if ((pressed & 0x0008) != 0) Combo(0x27);
            if ((pressed & 0x0010) != 0) Combo(0x0D);                 // Menu = Enter
            if ((pressed & 0x0020) != 0) Combo(0x1B);                 // View = Esc
          } else if ((prevBtn & 0x1000) != 0 && gameMouse) mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero);
          prevBtn = btn;
        }
      } catch (Exception e) { Out("ERRO|" + e.Message); }
      Thread.Sleep(15); tick++;
    }
  }
}
'@
if ($outF -eq 'none') { $outF = '' }
[StarkHelper]::outFile = $outF; [StarkHelper]::token = $token
[StarkHelper]::Run($starkPid, $hwnd, $dir)
`;

let appWin = null, lastActive = 'native';
let helper = null, helperGame = null, quitting = false, rendererPing = 0, pendingLaunch = null, lastEmuLaunch = null;
let coverActive = false; // tela de cobertura (atualizar/reiniciar): desktop nunca aparece no caminho normal
const kindById = {};
// ---------- Quick Resume: no maximo 2 jogos abertos ----------
// Abrir um 3o jogo fecha de verdade o que foi aberto ha mais tempo (o primeiro dos dois), com um
// aviso calmo. Voltar a um jogo ja aberto so traz a janela dele pra frente, sem abrir de novo.
// Apps nao contam. O ajudante continua cuidando do jogo que esta na frente (fundo ao vivo, menu,
// Cursor); aqui o StarkOS so guarda a lista dos jogos abertos, na ordem em que abriram, com o
// processo de cada um (o ajudante avisa pid/janela na linha GAME|). Fechar = encerrar a arvore de
// processos do jogo, conferindo nome e pasta do processo antes: nunca Steam, launcher, StarkOS
// nem Explorer. Se nao der pra identificar o processo com seguranca, nao fecha e anota no registro.
const QR_MAX = 2;
let openGames = [];
const QR_PROTECTED = /^(steam|steamwebhelper|explorer|starkos|electron|powershell|pwsh|starkosajudante|conhost|consent|dwm|epicgameslauncher|battle\.net|eadesktop|eaapp|ubisoftconnect|uplay|riotclientservices|galaxyclient|origin|minecraftlauncher)$/i;
const qrPublic = () => openGames.map(g => ({ id: g.id, name: g.name, pid: g.pid || null, hwnd: g.hwnd || null, openedAt: g.openedAt, pending: !g.pid }));
function qrSend() { if (win && !win.isDestroyed()) win.webContents.send('games:open', qrPublic()); }
const qrFind = id => openGames.find(g => g.id === id) || null;
function qrRemove(g) { const i = openGames.indexOf(g); if (i >= 0) { openGames.splice(i, 1); qrSend(); } }
function qrClear() { if (openGames.length) { openGames = []; qrSend(); } }
function qrPrunePending() { // pedido de abrir que nunca virou janela (deu erro, o jogador desistiu): nao trava a vaga pra sempre
  const antes = openGames.length;
  openGames = openGames.filter(g => g.pid || Date.now() - g.openedAt < 150000);
  if (openGames.length !== antes) qrSend();
}
function qrDirFor(item) {
  try {
    if (item.installLocation) return item.installLocation;
    if (String(item.id).startsWith('steam:') && item.installdir) {
      for (const lib of (typeof steamLibs !== 'undefined' ? steamLibs : [])) {
        const d = path.join(lib, 'common', item.installdir);
        if (fs.existsSync(d)) return d;
      }
      return null;
    }
    const exe = item.target || (item.launch && /\.exe$/i.test(item.launch.value || '') ? item.launch.value : '');
    if (exe && /\.exe$/i.test(exe) && !/^shell:/i.test(exe)) return path.dirname(exe);
  } catch (e) {}
  return null;
}
function qrCreate(item) {
  const exe = item.target || (item.launch && /\.exe$/i.test(item.launch.value || '') ? item.launch.value : '');
  const g = {
    id: item.id, name: item.name, pid: 0, hwnd: null, pids: [], procs: {},
    dir: qrDirFor(item), exeName: exe && /\.exe$/i.test(exe) ? path.basename(exe, '.exe') : null,
    appid: (String(item.id).match(/^steam:(\d+)$/) || [])[1] || null,
    openedAt: Date.now(), lastSeenAt: 0, closing: false
  };
  openGames.push(g);
  log('Quick Resume: abrindo ' + g.name + ' (' + openGames.length + ' de ' + QR_MAX + ')');
  return g;
}
function qrLaunchFailed(g) { if (g && !g.pid) qrRemove(g); }
// nome e caminho de cada processo (so os pids pedidos). Caminho pode vir vazio em jogo como administrador.
function qrProcInfo(pids) {
  const ids = [...new Set((pids || []).map(Number).filter(x => x > 0))];
  if (!ids.length) return Promise.resolve({});
  const cmd = 'foreach ($id in @(' + ids.join(',') + ')) { try { $p = Get-Process -Id $id -ErrorAction Stop; $c = \'\'; try { $c = $p.Path } catch {}; "$id|$($p.ProcessName)|$c" } catch {} }';
  return new Promise(r => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', cmd], { windowsHide: true, timeout: 8000 }, (e, so) => {
    const out = {};
    for (const l of String(so || '').split(/\r?\n/)) { const m = l.match(/^(\d+)\|([^|]*)\|(.*)$/); if (m) out[m[1]] = { name: m[2], path: m[3].trim() }; }
    r(out);
  }));
}
// Jogo aberto mas janela nunca adotada (invisivel, ex. Toy Story 3 1.42.4):
// descobre o processo pelo nome do .exe + identidade (pasta/nome) pra
// Continuar trazer pra frente, Fechar fechar de verdade e o mudo na home valer.
function qrDiscoverPid(g) {
  if (!g || g.pid || !g.exeName) return Promise.resolve(0);
  const nome = String(g.exeName).replace(/'/g, "''");
  const cmd = "try { Get-Process -Name '" + nome + "' -ErrorAction Stop | ForEach-Object { $c=''; try { $c=$_.Path } catch {}; \"$($_.Id)|$($_.ProcessName)|$c\" } } catch {}";
  return new Promise(r => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', cmd], { windowsHide: true, timeout: 8000 }, (e, so) => {
    for (const l of String(so || '').split(/\r?\n/)) {
      const m = l.match(/^(\d+)\|([^|]*)\|(.*)$/); if (!m) continue;
      const pid = +m[1], info = { name: m[2], path: m[3].trim() };
      if (qrIdentityOk(g, pid, info)) {
        g.pid = pid; if (!g.pids.includes(pid)) g.pids.push(pid); g.procs[pid] = info; g.lastSeenAt = Date.now();
        log('Quick Resume: ' + g.name + ' processo descoberto pelo nome (pid ' + pid + '), janela nao tinha sido adotada');
        qrSend(); return r(pid);
      }
    }
    r(0);
  }));
}
function qrRecordProc(g, pid) {
  qrProcInfo([pid]).then(info => {
    const i = info[pid]; if (!i) return;
    g.procs[pid] = i;
    if (QR_PROTECTED.test(i.name) || /^steam/i.test(i.name)) {
      log('Quick Resume: a janela de ' + g.name + ' por enquanto e do ' + i.name + ' (launcher/Steam), esperando a janela do jogo');
      g.pids = g.pids.filter(x => x !== pid);
      if (g.pid === pid) g.pid = g.pids[g.pids.length - 1] || 0;
      qrSend();
    }
  }).catch(() => {});
}
// a janela que veio pra frente e de qual jogo aberto? (o ajudante avisa GAME|pid|hwnd|titulo)
function qrRegisterWindow(pid, hwnd, title) {
  pid = +pid; if (!pid) return null;
  let g = openGames.find(x => x.pids.includes(pid)) || null;
  const pend = pendingLaunch && Date.now() - pendingLaunch.at < 150000 && pendingLaunch.kind === 'game' ? pendingLaunch : null;
  if (pend && (!g || g.id !== pend.id)) {
    // acabou de pedir pra abrir um jogo: a janela nova e dele (launcher primeiro, jogo depois: o pid troca e a gente acompanha)
    g = qrFind(pend.id) || qrCreate({ id: pend.id, name: pend.name, launch: {}, target: '' });
  }
  if (!g && helperGame && +helperGame.pid === pid && helperGame.id && kindById[helperGame.id] === 'game') {
    g = qrCreate({ id: helperGame.id, name: helperGame.name || title || 'Jogo aberto', launch: {}, target: '' });
  }
  if (!g) return null;
  if (!g.pids.includes(pid)) g.pids.push(pid);
  g.pid = pid; g.hwnd = hwnd; g.lastSeenAt = Date.now();
  if (!g.procs[pid]) qrRecordProc(g, pid);
  qrSend();
  return g;
}
let qrVerifying = false;
async function qrVerify() { // jogo que fechou sozinho sai da lista
  if (qrVerifying) return;
  qrVerifying = true;
  try {
    qrPrunePending();
    for (const g of openGames.filter(x => !x.pid)) await qrDiscoverPid(g);
    const comPid = openGames.filter(g => g.pid);
    if (!comPid.length) return;
    const info = await qrProcInfo(comPid.flatMap(g => g.pids));
    let mudou = false;
    for (const g of [...comPid]) {
      const vivos = g.pids.filter(pid => {
        const i = info[pid]; if (!i) return false;
        if (QR_PROTECTED.test(i.name) || /^steam/i.test(i.name)) return false;
        const rec = g.procs[pid];
        if (rec && rec.name && i.name.toLowerCase() !== rec.name.toLowerCase()) return false; // pid reaproveitado por outro programa
        if (rec && rec.path && i.path && i.path.toLowerCase() !== rec.path.toLowerCase()) return false;
        return true;
      });
      if (vivos.length) { if (!vivos.includes(g.pid)) { g.pid = vivos[vivos.length - 1]; mudou = true; } g.pids = vivos; }
      else if (Date.now() - (g.lastSeenAt || g.openedAt) > 3000) { log('Quick Resume: ' + g.name + ' fechou, saiu da lista'); qrRemove(g); mudou = true; }
    }
    if (mudou) { qrSend(); sendRunning(); }
  } catch (e) { log('Quick Resume: conferindo jogos abertos: ' + e); }
  finally { qrVerifying = false; }
}
setInterval(() => { if (openGames.length) qrVerify(); }, 12000); // so gasta CPU se tiver jogo aberto
function qrIdentityOk(g, pid, i) {
  if (!i || !i.name) return false;
  if (pid === process.pid || pid === helperPid) return false;
  if (QR_PROTECTED.test(i.name) || /^steam/i.test(i.name)) return false; // nunca Steam/launcher/StarkOS/Explorer
  const rec = g.procs[pid] || {};
  const p = String(i.path || '').toLowerCase();
  if (g.dir && p && (p === g.dir.toLowerCase() || p.startsWith(g.dir.toLowerCase() + '\\'))) return true; // processo de dentro da pasta do jogo
  if (rec.path && p && p === rec.path.toLowerCase()) return true; // o mesmo .exe que abriu a janela do jogo
  if (g.exeName && i.name.toLowerCase() === g.exeName.toLowerCase() && p) return true;
  if (g.appid && p.includes('\\steamapps\\common\\') && rec.name && i.name.toLowerCase() === rec.name.toLowerCase()) return true;
  if (!g.dir && !g.exeName && rec.name && i.name.toLowerCase() === rec.name.toLowerCase()) return true; // jogo da Microsoft Store etc.: vale o nome conferido na abertura
  return false;
}
async function qrClose(g) { // fecha de verdade (arvore de processos). false = nao deu pra identificar com seguranca, nao fechou
  if (!g || g.closing) return false;
  if (!g.pid) await qrDiscoverPid(g); // janela invisivel: fechar tem que funcionar mesmo assim (1.42.5)
  if (!g.pid) {
    if (Date.now() - g.openedAt >= 150000) { qrRemove(g); return true; }
    log('Quick Resume: ' + g.name + ' ainda esta abrindo, nao fechei'); return false;
  }
  g.closing = true;
  try {
    const info = await qrProcInfo(g.pids);
    const vivos = g.pids.filter(pid => info[pid] && !QR_PROTECTED.test(info[pid].name) && !/^steam/i.test(info[pid].name));
    if (!vivos.length) { log('Quick Resume: ' + g.name + ' ja estava fechado'); qrRemove(g); return true; }
    const matar = vivos.filter(pid => qrIdentityOk(g, pid, info[pid]));
    if (!matar.length || (vivos.includes(g.pid) && !matar.includes(g.pid))) {
      log('Quick Resume: nao fechei ' + g.name + ' porque nao identifiquei o processo com seguranca (' + vivos.map(pid => pid + ' ' + info[pid].name + ' ' + (info[pid].path || '?')).join('; ') + ')');
      return false;
    }
    log('Quick Resume: fechando ' + g.name + ' (processos ' + matar.join(', ') + ')');
    for (const pid of matar) {
      const ok = await new Promise(r => execFile('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 15000 }, e => r(!e)));
      if (!ok) { try { adminKill(pid); } catch (e) {} } // jogo como administrador: fecha pela permissao do StarkOS
    }
    for (let t = 0; t < 6; t++) {
      await new Promise(r => setTimeout(r, 800));
      const resto = await qrProcInfo(matar);
      if (!matar.some(pid => resto[pid] && qrIdentityOk(g, pid, resto[pid]))) {
        if (helperGame && matar.includes(+helperGame.pid)) helperGame = null;
        qrRemove(g); sendRunning();
        log('Quick Resume: ' + g.name + ' fechado');
        return true;
      }
    }
    log('Quick Resume: ' + g.name + ' nao fechou (processo continuou vivo)');
    return false;
  } catch (e) { log('Quick Resume: fechando ' + g.name + ': ' + e); return false; }
  finally { g.closing = false; }
}
// Fechar jogo de verdade: pede pro ajudante (WM_CLOSE + mata a arvore em 2 s)
// e CONFERE; se o processo continuar vivo, fecha pela arvore com identidade
// conferida (qrClose). Nunca so volta pra home fingindo que fechou.
function fecharJogoConfirmado(g, pid) {
  sendCmd(pid ? 'close|' + pid : 'close');
  if (!g || !g.pids || !g.pids.length) return;
  setTimeout(async () => {
    try {
      const info = await qrProcInfo(g.pids);
      const vivo = g.pids.some(p => info[p] && qrIdentityOk(g, p, info[p]));
      if (vivo) { log('Quick Resume: ' + g.name + ' continuou vivo apos Fechar jogo; fechando pela arvore'); await qrClose(g); }
      else log('Quick Resume: ' + g.name + ' fechado de verdade (processo morreu)');
    } catch (e) {}
  }, 4000);
}
function qrBringFront(g) { // jogo ja aberto: so traz pra frente, nao abre de novo
  sendCmd('homeprio|off'); unmuteGamePid(g.pid); muteBackgroundGames(g.pid);
  if (helperGame && +helperGame.pid === g.pid) { sendCmd('resume'); return; } // e o jogo que o ajudante esta cuidando (restaura se minimizou)
  if (!g.pid) { qrDiscoverPid(g).then(pid => { if (pid) qrBringFront(g); }); return; } // janela invisivel: descobre e traz
  sendCmd('frontpid|' + g.pid);
  for (const t of [700, 1800]) setTimeout(() => { if (win && win.isFocused() && !(overlay && overlay.isVisible())) sendCmd('frontpid|' + g.pid); }, t);
}

const modeFile = () => path.join(ud(), 'modo.txt');
let lastMode = null;
function setMode(m) { if (m === lastMode) return; lastMode = m; try { fs.writeFileSync(modeFile(), m); } catch (e) {} }
let cmdN = 0;
function sendCmd(c) { try { fs.writeFileSync(path.join(ud(), `comando-${Date.now()}-${String(cmdN++).padStart(4, '0')}.txt`), c); } catch (e) {} }

// O ajudante (controle, barra de tarefas, foco...) roda com a permissão de administrador quando ela existe:
// assim ele também consegue mexer em jogos que abrem como administrador (mouse do controle, tela cheia).
let helperPid = 0, helperTail = null, elevFailed = 0, helperWatch = null, helperSeen = 0, helperRestarting = false; // elevFailed = quando falhou; expira em 5 min e tenta admin de novo
function restartHelper() {
  if (helperRestarting || quitting) return;
  helperRestarting = true;
  clearInterval(helperWatch); clearInterval(helperTail); helperPid = 0;
  try { if (helper) helper.kill(); } catch (e) {}
  setTimeout(() => { helperRestarting = false; if (!quitting && win) startHelper(); }, 1500);
}
function startHelper() {
  try {
    const ps1 = path.join(ud(), 'ajudante.ps1');
    fs.writeFileSync(ps1, '\ufeff' + HELPER_PS, 'utf8');
    helperKind = helperExeExiste() ? 'exe' : 'ps';
    if (helperKind === 'ps') log('ajudante: executável próprio não encontrado, usando a reserva (sem isolamento do controle)');
    const hwnd = win.getNativeWindowHandle().readBigInt64LE(0).toString();
    const token = 't' + Date.now();
    fs.writeFileSync(path.join(ud(), 'dono.txt'), token);
    adminReady().then(async ok => {
      if (ok && Date.now() - elevFailed > 300000 && !quitting) { // falhou há pouco: usa o normal; depois de 5 min tenta admin de novo
        if (await startHelperAdmin(ps1, hwnd, token)) return;
        elevFailed = Date.now(); log('ajudante: sem permissão de administrador, usando o normal');
      }
      const t2 = 't' + Date.now(); fs.writeFileSync(path.join(ud(), 'dono.txt'), t2);
      startHelperNormal(ps1, hwnd, t2);
    });
  } catch (e) { log('ajudante não iniciou: ' + e); }
}
function startHelperNormal(ps1, hwnd, token) {
  try {
    helper = helperKind === 'exe'
      ? spawn(helperExePath(), [String(process.pid), hwnd, ud(), 'none', token], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      : spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps1, String(process.pid), hwnd, ud(), 'none', token],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let buf = '';
    helper.stdout.on('data', d => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { onHelper(buf.slice(0, i).trim()); buf = buf.slice(i + 1); }
    });
    helper.stderr.on('data', d => log('ajudante: ' + d.toString().slice(0, 300)));
    helper.on('exit', code => {
      log('ajudante saiu: ' + code); helper = null; if (!quitting && code !== 0) problem('O ajudante do controle fechou do nada (código ' + code + ')');
      if (!quitting && !helperRestarting) setTimeout(() => { if (!quitting && win && !helperRestarting) startHelper(); }, 3000);
    });
    helperSeen = Date.now(); clearInterval(helperWatch);
    helperWatch = setInterval(() => { if (!quitting && Date.now() - helperSeen > 8000) { log('ajudante parou de responder'); restartHelper(); } }, 2000);
  } catch (e) { log('ajudante não iniciou: ' + e); }
}
// ---------- Windows leve: desliga coisas do Windows que o StarkOS não usa (dá pra voltar tudo) ----------
const LEVE_PS = String.raw`
param([string]$modo)
$ErrorActionPreference = 'SilentlyContinue'
function SetV($p, $n, $v) { if (-not (Test-Path $p)) { New-Item -Path $p -Force | Out-Null }; New-ItemProperty -Path $p -Name $n -Value $v -PropertyType DWord -Force | Out-Null }
function DelV($p, $n) { Remove-ItemProperty -Path $p -Name $n -Force }
$cdm = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager'
$regs = @(
  @('HKLM:\SOFTWARE\Policies\Microsoft\Windows\DataCollection', 'AllowTelemetry', 0),
  @('HKLM:\SOFTWARE\Policies\Microsoft\Windows\Windows Search', 'AllowCortana', 0),
  @('HKLM:\SOFTWARE\Policies\Microsoft\Windows\DeliveryOptimization', 'DODownloadMode', 0),
  @('HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'StartupBoostEnabled', 0),
  @('HKCU:\Software\Microsoft\Windows\CurrentVersion\GameDVR', 'AppCaptureEnabled', 0),
  @('HKCU:\System\GameConfigStore', 'GameDVR_Enabled', 0),
  @($cdm, 'SilentInstalledAppsEnabled', 0),
  @($cdm, 'SystemPaneSuggestionsEnabled', 0),
  @($cdm, 'SoftLandingEnabled', 0),
  @($cdm, 'SubscribedContent-338388Enabled', 0),
  @($cdm, 'SubscribedContent-338389Enabled', 0)
)
# serviço = como volta quando desliga o modo leve
$svcs = @{ 'DiagTrack' = 'Automatic'; 'dmwappushservice' = 'Manual'; 'WSearch' = 'Automatic'; 'MapsBroker' = 'Automatic'; 'WMPNetworkSvc' = 'Manual'; 'RetailDemo' = 'Manual'; 'Fax' = 'Manual' }
if ($modo -eq 'on') {
  foreach ($r in $regs) { SetV $r[0] $r[1] $r[2] }
  foreach ($s in $svcs.Keys) { if (Get-Service $s) { Stop-Service $s -Force; Set-Service $s -StartupType Disabled } }
} else {
  foreach ($r in $regs) { DelV $r[0] $r[1] }
  foreach ($s in $svcs.Keys) { if (Get-Service $s) { Set-Service $s -StartupType $svcs[$s]; if ($svcs[$s] -eq 'Automatic') { Start-Service $s } } }
  SetV 'HKCU:\System\GameConfigStore' 'GameDVR_Enabled' 1
}
exit 0
`;
ipcMain.handle('win:leve', async (e, on) => {
  if (!(await adminReady())) return 'semadm';
  fs.mkdirSync(adminDir(), { recursive: true });
  const f = path.join(adminDir(), 'leve.ps1');
  fs.writeFileSync(f, '﻿' + LEVE_PS, 'utf8');
  const id = await adminRun(PS_EXE(), `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${f}" ${on ? 'on' : 'off'}`);
  if (!id) return 'semadm';
  for (let i = 0; i < 120; i++) { // espera até 1 minuto
    await new Promise(r => setTimeout(r, 500));
    const dn = adminFile(id, '.done');
    if (dn != null && String(dn).trim()) { log('Windows leve ' + (on ? 'ligado' : 'desligado') + ' (código ' + String(dn).trim() + ')'); return String(dn).trim() === '0' ? 'ok' : 'erro'; }
  }
  return 'demorou';
});

// ---------- Controle pelo celular: o app StarkOS do celular vira controle, mouse e teclado do PC ----------
// O celular acha o PC na rede de casa (pergunta "STARKOS?" pra rede) e conecta com um código de 4 números que aparece na TV.
const REMOTO_PORTA = 47800;
const remotoFile = () => path.join(ud(), 'remoto.json');
let remotoPin = String(Math.floor(1000 + Math.random() * 9000));
let remotoMx = 0, remotoMy = 0, remotoMT = null;
function remotoTela() { // a janela do StarkOS que está na frente (teclado, menu do meio, app de TV ou a tela inicial)
  for (const w of [kbdWin, overlay, appWin, win]) if (w && !w.isDestroyed() && w.isVisible() && (w === kbdWin || w === overlay || w.isFocused())) return w;
  return null;
}
function remotoTecla(k) {
  const KEYS = { up: 'Up', down: 'Down', left: 'Left', right: 'Right', a: 'Enter', b: 'Escape', x: 'X', y: 'Y' };
  const VK = { up: 0x26, down: 0x28, left: 0x25, right: 0x27, a: 0x0D, b: 0x1B, x: 0x58, y: 0x59 };
  if (k === 'guide') return onHelper('GUIDE');
  if (!KEYS[k]) return;
  const w = remotoTela();
  if (w === kbdWin || w === overlay) { w.webContents.send('pad', k); return; } // teclado da tela e menu do meio usam o mesmo caminho do controle
  if (w) { w.webContents.sendInputEvent({ type: 'keyDown', keyCode: KEYS[k] }); w.webContents.sendInputEvent({ type: 'keyUp', keyCode: KEYS[k] }); return; }
  sendCmd('vk|' + VK[k]); // um app ou jogo está na frente: aperta a tecla nele
}
function remotoLinha(l) {
  const [c, a, b] = l.split('|');
  if (c === 'k') remotoTecla(a);
  else if (c === 'm') { remotoMx += +a || 0; remotoMy += +b || 0; if (!remotoMT) remotoMT = setTimeout(() => { remotoMT = null; sendCmd('mmove|' + Math.round(remotoMx) + '|' + Math.round(remotoMy)); remotoMx = remotoMy = 0; }, 30); }
  else if (c === 'c') sendCmd('mclick|' + (a === 'r' ? 'r' : 'l'));
  else if (c === 's') sendCmd('mscroll|' + (Math.max(-10, Math.min(10, +a || 0))));
  else if (c === 't' && a) sendCmd('type|' + a); // texto já vem em base64
  else if (c === 'enter') sendCmd('key|enter');
  else if (c === 'apagar') sendCmd('key|back');
}
function remotoIniciar() {
  const net0 = require('net'), dgram = require('dgram'), crypto = require('crypto');
  const srv = net0.createServer(sock => {
    sock.setNoDelay(true); sock.setEncoding('utf8');
    let ok = false, buf = '', nome = 'Celular';
    const resp = t => { try { sock.write(t + '\n'); } catch (e) {} };
    sock.on('data', d => {
      buf += d; if (buf.length > 100000) return sock.destroy();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!l) continue;
        if (!ok) {
          const [c, v, n] = l.split('|'); if (n) nome = n.slice(0, 40);
          const r = readJson(remotoFile(), {}) || {}; r.tokens = r.tokens || {};
          if (c === 'PEDIR') { notice('Conectar o celular "' + nome + '"', 'Código: ' + remotoPin + ' · digite no celular'); resp('PIN'); }
          else if (c === 'PIN' && v === remotoPin) {
            const tk = crypto.randomBytes(16).toString('hex'); r.tokens[tk] = { nome, desde: Date.now() }; writeJson(remotoFile(), r);
            remotoPin = String(Math.floor(1000 + Math.random() * 9000)); ok = true; resp('OK|' + tk + '|' + os.hostname());
            notice('Celular conectado', nome + ' agora controla o StarkOS');
          }
          else if (c === 'TOKEN' && r.tokens[v]) { ok = true; resp('OK|' + v + '|' + os.hostname()); notice('Celular conectado', nome); }
          else { resp('NAO'); }
          continue;
        }
        remotoLinha(l);
      }
    });
    sock.on('error', () => {});
  });
  srv.on('error', e => log('controle pelo celular: ' + e.message));
  srv.listen(REMOTO_PORTA, '0.0.0.0');
  // o celular pergunta na rede de casa onde está o StarkOS
  const u = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  u.on('message', (m, rinfo) => { if (String(m).trim() === 'STARKOS?') u.send('STARKOS|' + os.hostname() + '|' + REMOTO_PORTA, rinfo.port, rinfo.address); });
  u.on('error', e => log('controle pelo celular (procura): ' + e.message));
  u.bind(REMOTO_PORTA + 1);
  // libera no firewall do Windows (uma vez, com a permissão de administrador que o StarkOS já tem)
  setTimeout(async () => {
    const r = readJson(remotoFile(), {}) || {};
    if (r.firewall || !app.isPackaged || !(await adminReady())) return;
    const exe = process.execPath;
    const id = await adminRun(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'netsh.exe'), `advfirewall firewall add rule name="StarkOS controle pelo celular" dir=in action=allow program="${exe}" enable=yes profile=private,domain,public`);
    if (id) { r.firewall = true; writeJson(remotoFile(), r); log('controle pelo celular: liberado no firewall'); }
  }, 15000);
}
ipcMain.handle('remoto:info', () => { const r = readJson(remotoFile(), {}) || {}; return { pin: remotoPin, celulares: Object.values(r.tokens || {}).map(t => t.nome) }; });
ipcMain.handle('remoto:esquecer', () => { const r = readJson(remotoFile(), {}) || {}; r.tokens = {}; writeJson(remotoFile(), r); return true; });

async function startHelperAdmin(ps1, hwnd, token) {
  const outF = path.join(ud(), 'ajudante-saida.txt');
  try { fs.writeFileSync(outF, ''); } catch (e) {}
  const q = x => "'" + String(x).replace(/'/g, "''") + "'";
  const dq = x => q('"' + x + '"');
  const id = helperKind === 'exe'
    ? await adminRun(helperExePath(), `${process.pid} ${hwnd} "${ud()}" "${outF}" ${token}`)
    : await (async () => {
        const cmd = `Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',${dq(ps1)},'${process.pid}','${hwnd}',${dq(ud())},${dq(outF)},'${token}')`;
        return adminRun(PS_EXE(), '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand ' + Buffer.from(cmd, 'utf16le').toString('base64'));
      })();
  if (!id) return false;
  let pos = 0, buf = '', ready = false;
  clearInterval(helperTail);
  helperTail = setInterval(() => {
    try {
      const st = fs.statSync(outF);
      if (st.size < pos) pos = 0;
      if (st.size === pos) return;
      const fd = fs.openSync(outF, 'r'), b = Buffer.alloc(st.size - pos);
      fs.readSync(fd, b, 0, b.length, pos); fs.closeSync(fd); pos = st.size;
      buf += b.toString('utf8');
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (line === 'PRONTO') ready = true;
        onHelper(line);
      }
      // o arquivo não cresce pra sempre
      if (pos > 2000000 && !buf) { fs.writeFileSync(outF, ''); pos = 0; }
    } catch (e) {}
  }, 30);
  for (let i = 0; i < 100 && !ready; i++) await new Promise(r => setTimeout(r, 100));
  if (!ready) { clearInterval(helperTail); return false; }
  log('ajudante rodando com permissão de administrador');
  clearInterval(helperWatch);
  // o ajudante com permissão de administrador não pode ser "visto" pelo StarkOS: então ele manda um sinal de vida a cada 2 s.
  // Se o sinal parar por 8 s, o StarkOS liga um ajudante novo (o antigo, se ainda existir, sai sozinho ao ver o novo).
  helperSeen = Date.now();
  helperWatch = setInterval(() => { if (!quitting && Date.now() - helperSeen > 8000) { log('ajudante (administrador) parou de responder'); restartHelper(); } }, 2000);
  return true;
}
function onHelper(line) {
  if (!line) return;
  helperSeen = Date.now();
  if (line === 'VIVO') return;
  if (line.startsWith('OVERLAYFAIL|')) { // menu nao conseguiu ficar na frente de app de trabalho/stream: fecha o menu e devolve o controle pro app, nunca estado preso
    log('menu nao assumiu a frente do app ' + line.slice(12) + ': fechando o menu e devolvendo o foco');
    hideOverlay(); sendCmd('resume');
    notice('Menu do StarkOS', 'Este aplicativo não deixou o menu ficar por cima, então ele foi fechado e o controle voltou pra ele. Aperte o botão do meio de novo se quiser tentar outra vez.');
    return;
  }
  if (line.startsWith('FGFAIL|')) { log('FGFAIL: menu nao assumiu a frente de ' + line.slice(7) + ' (recuperacao continua fecha o menu se ele ficar sem foco)'); return; }
  if (line === 'ACPAUSE') { notice('Cursor ligado neste jogo', 'Aviso do StarkOS, não é punição do jogo. Se a setinha não aparecer, coloque o jogo em janela sem bordas nas configurações de vídeo do jogo. Use o Cursor só para clicar no que precisa e desligue no menu do botão do meio.'); return; }
  if (line.startsWith('GAMEMIN|')) { // jogo minimizado pro menu aparecer (tela cheia exclusiva/anti-cheat)
    gameMinimized = true;
    log('jogo minimizado para o menu do StarkOS aparecer: ' + line.slice(8) + ' (restaura ao voltar)');
    if (!minNoticeShown) { minNoticeShown = true; notice('Menu do StarkOS aberto', 'Este jogo não deixa o menu ficar por cima, então ele foi minimizado. Ao voltar, ele abre de novo do mesmo jeito. Aviso do StarkOS, não é punição do jogo.'); }
    return;
  }
  if (line === 'GAMERESTORE') { gameMinimized = false; log('jogo restaurado da minimização'); return; }
  if (line.startsWith('PID|')) { helperPid = +line.slice(4) || 0; return; }
  if (line === 'EMERG') { log('botão de emergência: reiniciando o StarkOS'); if (hidApi) hidApi.shutdownSync(); try { if (appWin && !appWin.isDestroyed()) appWin.destroy(); } catch (e) {} if (consoleApi) consoleApi.markIntentional('reiniciar-starkos'); quitting = true; showCover({ stage: 'reiniciando', title: 'Reiniciando o StarkOS', info: 'Um instante: já volta para a tela inicial.', warn: 'Não desligue o PC.', percent: -1 }); setTimeout(() => { app.relaunch(); app.exit(0); }, 900); return; }
  if (line === 'TRAVOU') { log('ajudante ficou parado (algum programa travado): reiniciando'); problem('Um programa travou e o StarkOS reiniciou o ajudante do controle'); restartHelper(); return; }
  if (line === 'PRONTO') { log('ajudante pronto'); emuOn = false; gameMinimized = false; updateCursorWin(); sendCmd('uacnormal'); if (hidApi) hidApi.ensure(); } // ajudante novo avisa EMU/GAMEMIN de novo (setinha e estado não ficam presos) e deixa a tela de permissão do Windows clicável com o controle
  else if (line === 'FRONT') bringToFront();
  else if (line.startsWith('LOG|')) log('ajudante: ' + line.slice(4));
  else if (line === 'MODCOMBO') { log('MODCOMBO (LB+RB/RB+X)'); toggleModMenu(); }
  else if (line === 'COMBO') { log('COMBO (botao do meio fora da home)'); if (kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible()) hideKbd(); else showOverlay(); } // botão do meio com o teclado aberto fecha o teclado (o foco está no jogo)
  else if (line === 'GUIDE') { log('GUIDE (botao do meio)');
    if (kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible()) { hideKbd(); return; }
    if (overlay && overlay.isVisible()) overlayAction(overlayFromGame ? 'resume' : 'hide');
    else { if (appWin && !appWin.isDestroyed() && appWin.isFocused()) lastActive = 'web'; showOverlay(); }
  }
  else if (line === 'UACOK') log('tela de permissão do Windows na área normal (dá pra clicar com o Cursor)');
  else if (line.startsWith('UACFAIL|')) uacFalhou(line.slice(8)); // nunca problem(): era o aviso de erro a cada abertura/atualização
  else if (line === 'PADUSE') lastPadTime = Date.now();
  else if (line.startsWith('EMU|')) { emuOn = line === 'EMU|1'; log('EMU|' + (emuOn ? '1 controle virou mouse' : '0 controle normal')); updateCursorWin(); } // controle virou mouse: mostra a setinha própria
  else if (line === 'KBD') { // Y no modo mouse: sempre o teclado do StarkOS, igual ao menu do meio
    if (kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible()) hideKbd();
    else if (!(overlay && overlay.isVisible())) showKbd();
  }
  else if (line === 'TEXTCLICK') {
    // clicou no chat do jogo com o A (modo Cursor): abre o teclado na hora, depois que o clique termina
    setTimeout(() => {
      if (Date.now() - kbdClosedAt > 600 && !(kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible()) && !(overlay && overlay.isVisible())) showKbd({ fromField: true });
    }, 350);
  }
  else if (line.startsWith('SNAP|')) { if (!snapLogged) { snapLogged = true; log('fundo ao vivo: fotos do jogo funcionando'); } if (win && win.isVisible() && !win.isMinimized()) win.webContents.send('live-snap', line.slice(5)); }
  else if (line.startsWith('PAD|')) {
    if (modWin && !modWin.isDestroyed() && modWin.isVisible()) modWin.webContents.send('pad', line.slice(4));
    else if (kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible()) kbdWin.webContents.send('pad', line.slice(4));
    else if (overlay && overlay.isVisible()) overlay.webContents.send('pad', line.slice(4));
  }
  else if (line.startsWith('VOL|') || line.startsWith('BAT|') || line.startsWith('PERF|')) {
    if (line.startsWith('BAT|')) { lastBat = line; batWaiters.splice(0).forEach(f => f(line)); }
    if (overlay && overlay.isVisible()) overlay.webContents.send('status', line);
    if (line.startsWith('PERF|') && hudWin && !hudWin.isDestroyed() && hudWin.isVisible()) hudWin.webContents.send('status', line);
  }
  else if (line.startsWith('POPUP|')) {
    const [, pn, t, cls, size, known] = line.split('|');
    if (known === '0') problem('Janela de outro programa por cima do StarkOS foi escondida: ' + pn, 'classe ' + cls + ' · tamanho ' + size + ' · título ' + t);
    const nome = /radeon|amd|cncmd|atie/.test(pn) ? 'AMD Software' : /nv/.test(pn) ? 'NVIDIA' : pn === 'discord' ? 'Discord' : pn === 'steamwebhelper' ? 'Steam' : pn === 'onedrive' ? 'OneDrive' : pn;
    log('aviso de programa escondido: ' + pn + ' · ' + t);
    notice(nome, t && t.trim() ? t.trim() : 'Mandou um aviso');
  }
  else if (line.startsWith('CLOAK|')) { const p = line.split('|'); if (hidApi && hidApi.confirmCloak) hidApi.confirmCloak(p[1] === 'on', p[2] === '0'); }
  else if (line.startsWith('CLOSED|')) { sendRunning(); notice('Apps fechados', line.slice(7) + ' janela(s) fechada(s)'); }
  else if (line.startsWith('GAME|')) {
    const [, pid, hwnd, ...rest] = line.split('|'); const title = rest.join('|');
    lastActive = 'native';
    const qr = qrRegisterWindow(pid, hwnd, title);
    let id = qr ? qr.id : null;
    if (!id && pendingLaunch && Date.now() - pendingLaunch.at < 150000) id = pendingLaunch.id;
    else if (!id && helperGame && helperGame.pid === pid) id = helperGame.id;
    // (o Cursor continua ligado quando o launcher passa para o jogo; ele só desliga quando o jogo fecha)
    if (!helperGame || helperGame.pid !== pid) minNoticeShown = false; // jogo novo: pode avisar uma vez da minimização
    helperGame = { pid, hwnd, title: title || 'Jogo aberto', id, name: qr ? qr.name : (pendingLaunch && id === pendingLaunch.id ? pendingLaunch.name : (helperGame && helperGame.pid === pid ? helperGame.name : null)) };
    audioForegroundGame(+pid);
    sendRunning();
  }
  else if (line === 'NOGAME') {
    helperGame = null; gameMinimized = false; minNoticeShown = false; sendRunning();
    setTimeout(() => qrVerify(), 1500); // o jogo da frente fechou: confere se o outro continua aberto
    // o Cursor só desliga sozinho se o jogador voltou mesmo pra tela inicial sem nada aberto
    // (antes desligava quando um app trocava de janela — tela de carregamento, launcher — e a setinha sumia)
    setTimeout(() => { if (gameMouse && !helperGame && !(appWin && !appWin.isDestroyed()) && win && win.isFocused()) { cursorOff(); notice('Cursor desligado', 'O app fechou, o controle voltou ao normal'); } }, 4000);
  }
  else if (line.startsWith('ERRO|')) log('ajudante: ' + line.slice(5));
}
function gameInfo() {
  const web = appWin && !appWin.isDestroyed();
  const open = qrPublic();
  if (web && (lastActive === 'web' || !helperGame)) return { game: true, web: true, title: appWin.__name, id: 'web:' + appWin.__key, openGames: open };
  return helperGame ? { game: true, title: helperGame.name || helperGame.title, id: helperGame.id, hwnd: helperGame.hwnd, openGames: open } : { game: false, openGames: open };
}
function sendRunning() { win && win.webContents.send('running', gameInfo()); }

// Preferências de aviso do perfil atual (Ajustes > Geral/Som/Aparência)
function avisoPrefs() {
  try {
    const c = cfgRead() || {};
    return { avisos: c.avisos !== false, sons: c.sounds !== false, reduzir: !!(c.a11y && c.a11y.reduzir) };
  } catch (e) { return { avisos: true, sons: true, reduzir: false }; }
}
// Áudio do jogo em segundo plano (Ajustes > Som, ligado por padrão): ir pra
// tela inicial ou abrir outro jogo silencia SÓ o jogo conhecido que ficou pra
// trás; voltar pra ele restaura. YouTube/streaming/música/navegador nunca são
// silenciados (o ajudante recusa esses processos e o app web de streaming nem
// é mutado aqui). Jogo na nuvem (xCloud/GeForce NOW/Luna) conta como jogo.
const CLOUD_KEYS = ['xcloud', 'gfn', 'luna'];
function silenciarLigado() { try { return (cfgRead() || {}).silenciarJogoFundo !== false; } catch (e) { return true; } }
// Perfil por jogo (1.40.3): preferência guardada em cfg.jogoPrefs[id] pode
// ligar/desligar o silêncio só pra aquele jogo; sem preferência vale o geral.
function jogoPref(id) { try { return ((cfgRead() || {}).jogoPrefs || {})[id] || {}; } catch (e) { return {}; } }
function silenciarParaPid(pid) {
  const g = openGames.find(x => (x.pids || []).includes(+pid)) || (helperGame && +helperGame.pid === +pid ? helperGame : null);
  const pref = g && g.id ? jogoPref(g.id).silenciar : null;
  return pref == null ? silenciarLigado() : !!pref;
}
function muteBackgroundGames(exceptPid, skipCloud) {
  const pids = new Set();
  if (helperGame && +helperGame.pid) pids.add(+helperGame.pid);
  for (const g of openGames) for (const pid of (g.pids || [])) if (+pid) pids.add(+pid);
  for (const pid of pids) if (pid !== +exceptPid && silenciarParaPid(pid)) sendCmd('gamemute|on|' + pid);
  const prefNuvem = appWin && !appWin.isDestroyed() ? jogoPref('web:' + appWin.__key).silenciar : null;
  if (!skipCloud && appWin && !appWin.isDestroyed() && CLOUD_KEYS.includes(appWin.__key) && (prefNuvem == null ? silenciarLigado() : !!prefNuvem)) appWin.webContents.setAudioMuted(true);
}
function unmuteGamePid(pid) { if (+pid) sendCmd('gamemute|off|' + (+pid)); }
function audioHome() { // tela inicial na frente
  muteBackgroundGames(0);
  // a sessao de audio do jogo pode nascer depois do pedido (jogo abrindo):
  // repete algumas vezes enquanto a home estiver na frente
  for (const t of [1500, 4000, 9000]) setTimeout(() => { if (win && win.isFocused() && !(overlay && overlay.isVisible())) muteBackgroundGames(0); }, t);
  // streaming continua tocando na home; só jogo na nuvem silencia
  if (appWin && !appWin.isDestroyed() && !CLOUD_KEYS.includes(appWin.__key)) appWin.webContents.setAudioMuted(false);
}
function audioForegroundGame(pid) { // um jogo/app veio pra frente: ele toca, os outros jogos silenciam
  unmuteGamePid(pid);
  muteBackgroundGames(pid);
}
// Notificação própria do StarkOS: uma por vez no canto, com contador da fila,
// barra de tempo e som próprio opcional. Respeita "Avisos do StarkOS"
// desligado (só passa o essencial) e reduzir animações.
let noticeWin = null, noticeT = null, noticeFila = [], noticeAtual = null;
function notice(title, text, img, opts) {
  opts = opts || {};
  const prefs = avisoPrefs();
  if (!prefs.avisos && !opts.essencial) return;
  const item = { title: String(title || ''), text: String(text || ''), img: img || '', tipo: opts.tipo || 'info' };
  if (noticeAtual && noticeAtual.title === item.title && noticeAtual.text === item.text) return;
  if (noticeFila.some(x => x.title === item.title && x.text === item.text)) return;
  noticeFila.push(item);
  if (noticeFila.length > 6) noticeFila.splice(0, noticeFila.length - 6);
  noticeProxima();
}
function noticeProxima() {
  if (noticeAtual || !noticeFila.length) return;
  noticeAtual = noticeFila.shift();
  try {
    const { screen } = require('electron');
    const b = screen.getPrimaryDisplay().bounds;
    if (!noticeWin || noticeWin.isDestroyed()) {
      noticeWin = new BrowserWindow({ x: b.x + b.width - 480, y: b.y + 28, width: 452, height: 128, show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000', webPreferences: { preload: path.join(__dirname, 'preload.js') } });
      noticeWin.setAlwaysOnTop(true, 'screen-saver'); noticeWin.setIgnoreMouseEvents(true);
      noticeWin.setContentProtection(true); // não sai nas gravações e capturas
      noticeWin.loadFile(path.join(__dirname, 'src', 'notice.html'));
    }
    try { noticeWin.setBounds({ x: b.x + b.width - 480, y: b.y + 28, width: 452, height: 128 }); } catch (e) {} // reancora se a tela/escala mudou
    const prefs = avisoPrefs();
    const dur = Math.max(4200, Math.min(8000, 3200 + (noticeAtual.title.length + noticeAtual.text.length) * 28));
    const send = () => {
      noticeWin.webContents.send('notice', Object.assign({}, noticeAtual, {
        fila: noticeFila.length, dur, som: prefs.sons, reduzir: prefs.reduzir
      }));
      noticeWin.showInactive();
      clearTimeout(noticeT);
      noticeT = setTimeout(() => {
        if (noticeWin && !noticeWin.isDestroyed()) noticeWin.hide();
        noticeAtual = null;
        setTimeout(noticeProxima, 260);
      }, dur);
    };
    if (noticeWin.webContents.isLoading()) noticeWin.webContents.once('did-finish-load', send); else send();
  } catch (e) { log('aviso: ' + e); noticeAtual = null; }
}
ipcMain.handle('notice', (e, t, x, i) => notice(t, x, i));

// ---------- setinha própria do StarkOS ----------
// A setinha do Windows some sem mouse físico (e página de vídeo esconde ela também), então quem
// desenha a setinha é o StarkOS: uma janelinha transparente que segue a posição real do cursor,
// sem roubar o foco e com o clique atravessando ela. Aparece só quando o controle está como
// mouse (o ajudante avisa com EMU|1/EMU|0) e some com o menu do meio ou o teclado abertos.
let cursorWin = null, cursorTimer = null, emuOn = false, cursorPos = '';
function updateCursorWin() {
  try {
    const show = emuOn && !windowsMode && !quitting && !(overlay && !overlay.isDestroyed() && overlay.isVisible()) && !(kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible());
    if (!show) {
      if (cursorTimer) { clearInterval(cursorTimer); cursorTimer = null; }
      if (cursorWin && !cursorWin.isDestroyed()) cursorWin.hide();
      return;
    }
    if (!cursorWin || cursorWin.isDestroyed()) {
      cursorWin = new BrowserWindow({ width: 44, height: 44, show: false, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000', webPreferences: { backgroundThrottling: false } });
      cursorWin.setAlwaysOnTop(true, 'screen-saver');
      cursorWin.setIgnoreMouseEvents(true); // o clique atravessa a setinha: quem clica é o controle como mouse
      cursorWin.setMenu(null);
      cursorWin.loadFile(path.join(__dirname, 'src', 'cursor.html'));
      cursorWin.on('closed', () => { cursorWin = null; if (cursorTimer) { clearInterval(cursorTimer); cursorTimer = null; } });
    }
    const { screen } = require('electron');
    const move = () => {
      try {
        const p = screen.getCursorScreenPoint(), k = p.x + ',' + p.y;
        if (k !== cursorPos) { cursorPos = k; cursorWin.setPosition(p.x - 4, p.y - 2); } // a pontinha da seta fica no ponto do cursor
      } catch (e) {}
    };
    move();
    if (!cursorWin.isVisible()) cursorWin.showInactive(); // nunca rouba o foco do jogo/app
    if (!cursorTimer) cursorTimer = setInterval(move, 16);
  } catch (e) { log('setinha: ' + e); }
}

// ---------- percebe quando uma caixa de texto foi selecionada (funciona em apps; jogos desenham o próprio texto) ----------
const TEXT_PS = `
param([int]$starkPid, [string]$dir)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
# campo de texto de verdade? (caixa de escrever, combo editável ou área editável da página)
# Documento comum de página NÃO conta (senão o teclado abriria em qualquer site): só se for editável.
function IsText($e) {
  try {
    if ($e -eq $null) { return $false }
    $c = $e.Current
    if ($c.ProcessId -eq $starkPid -or -not $c.IsEnabled) { return $false }
    $ct = $c.ControlType
    if ($ct -eq [System.Windows.Automation.ControlType]::Edit) { return [bool]$c.IsKeyboardFocusable }
    if ($ct -eq [System.Windows.Automation.ControlType]::ComboBox -or $ct -eq [System.Windows.Automation.ControlType]::Document) {
      try {
        $vp = $e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
        return ($vp -ne $null -and -not $vp.Current.IsReadOnly)
      } catch { return $false }
    }
  } catch {}
  return $false
}
# texto que já está escrito no campo (pra abrir o teclado mostrando ele, selecionado, igual ao
# Edge do Xbox). Senha nunca é lida. Sem valor legível (jogo, campo estranho) vai vazio.
function FieldText($e) {
  try {
    if ($e -eq $null -or $e.Current.IsPassword) { return '' }
    try { $vp = $e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern); if ($vp -ne $null) { return [string]$vp.Current.Value } } catch {}
    try { $tp = $e.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern); if ($tp -ne $null) { return ([string]$tp.DocumentRange.GetText(-1)).TrimEnd("\`r", "\`n") } } catch {}
  } catch {}
  return ''
}
function Say($kind, $e) {
  $v = FieldText $e; if ($v.Length -gt 500) { $v = $v.Substring(0, 500) }
  [Console]::Out.WriteLine($kind + '|' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($v))); [Console]::Out.Flush()
}
$last = $null; $lastClick = ''; $pend = $null
while ($true) {
  Start-Sleep -Milliseconds 120
  try { if (-not (Get-Process -Id $starkPid -ErrorAction SilentlyContinue)) { break } } catch { break }
  # clique do A no modo Cursor: o ajudante do controle anota onde foi em clique.txt
  try {
    $cl = [IO.File]::ReadAllText((Join-Path $dir 'clique.txt')).Trim()
    if ($cl -and $cl -ne $lastClick) {
      $lastClick = $cl; $p = $cl.Split(',')
      $pend = @{ x = [double]$p[0]; y = [double]$p[1]; ate = (Get-Date).AddMilliseconds(900) }
    }
  } catch {}
  if ($pend -ne $null) {
    $campo = $null
    try {
      $pt = New-Object System.Windows.Point($pend.x, $pend.y)
      # o que está embaixo da setinha, subindo pelos pais (no navegador o clique cai num pedaço dentro da caixa)
      $e = [System.Windows.Automation.AutomationElement]::FromPoint($pt)
      $w = [System.Windows.Automation.TreeWalker]::RawViewWalker
      for ($i = 0; $i -lt 7 -and $e -ne $null -and $campo -eq $null; $i++) {
        if (IsText $e) { $campo = $e } else { $e = $w.GetParent($e) }
      }
      if ($campo -eq $null) {
        # a setinha própria do StarkOS fica por cima do campo: vale o campo que ficou selecionado pelo clique
        $f = [System.Windows.Automation.AutomationElement]::FocusedElement
        if ((IsText $f) -and $f.Current.BoundingRectangle.Contains($pt)) { $campo = $f }
      }
    } catch {}
    if ($campo -ne $null) { Say 'TEXTCLICK' $campo; $pend = $null }
    elseif ((Get-Date) -gt $pend.ate) { $pend = $null }
  }
  # reserva: campo selecionado sem clique (ex.: Tab do controle) também abre, uma vez por campo
  try {
    $e = [System.Windows.Automation.AutomationElement]::FocusedElement
    if ($e -eq $null) { continue }
    $c = $e.Current
    if ($c.ProcessId -eq $starkPid) { continue } # voltar pro mesmo campo depois de fechar o teclado não abre ele de novo
    $isText = IsText $e
    $key = '' + $c.ProcessId + '|' + $c.AutomationId + '|' + $c.Name + '|' + $c.BoundingRectangle
    if ($isText -and $key -ne $last) { Say 'TEXTFOCUS' $e }
    $last = if ($isText) { $key } else { $null }
  } catch {}
}
`;
let textHelper = null, lastPadTime = 0, kbdClosedAt = 0, kbdSentAt = 0;
function startTextHelper() {
  try {
    const ps1 = path.join(ud(), 'texto.ps1');
    fs.writeFileSync(ps1, '\ufeff' + TEXT_PS, 'utf8');
    try { fs.unlinkSync(path.join(ud(), 'clique.txt')); } catch (e) {} // clique velho não abre o teclado ao ligar
    textHelper = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps1, String(process.pid), ud()], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    textHelper.stdout.on('data', d => {
      const livre = !(kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible()) && !(overlay && overlay.isVisible());
      for (const linha of String(d).split(/\r?\n/)) {
        const m = linha.match(/^(TEXTCLICK|TEXTFOCUS)\|(.*)$/); if (!m) continue;
        let inicial = ''; try { inicial = Buffer.from(m[2], 'base64').toString('utf8'); } catch (e) {}
        // clicou num campo de texto com o A (Cursor ligado): abre na hora, mesmo se o campo já estava
        // selecionado — era isso que falhava ao clicar de novo na barra de pesquisa do Google.
        // O texto que já estava no campo vai junto, pra abrir selecionado (apagar ou escrever por cima).
        if (m[1] === 'TEXTCLICK' && livre && Date.now() - kbdClosedAt > 600) { showKbd({ fromField: true, initialText: inicial }); return; }
        // reserva por foco: espera um pouco depois de fechar/enviar pra não reabrir sozinho quando o
        // foco volta pro campo, mas sem travar por 5 s quem quer escrever de novo em outro campo
        if (m[1] === 'TEXTFOCUS' && livre && Date.now() - lastPadTime < 4000 && Date.now() - kbdClosedAt > 1500 && Date.now() - kbdSentAt > 2500) { showKbd({ fromField: true, initialText: inicial }); return; }
      }
    });
    textHelper.on('exit', () => { textHelper = null; });
  } catch (e) { log('ajudante de texto: ' + e); }
}

// ---------- teclado na tela (digitação AO VIVO no jogo ou app que está na frente) ----------
let kbdWin = null, kbdLive = false, kbdBuffer = '', kbdTouched = false;
let gameMinimized = false, minNoticeShown = false, kbdCollect = false, kbdFromGame = false;
// Igual ao Xbox: o teclado abre por cima, mas o foco do Windows fica no app/jogo/campo e cada
// letra aparece na hora onde a pessoa está escrevendo (nada de juntar tudo e colar no envio —
// era assim que o texto se perdia no chat do Roblox). O controle navega no teclado pelos eventos
// PAD do ajudante (kbd|on: sem virar mouse e sem puxar a janela do teclado pra frente).
// Abrindo pelo clique num campo que já tem texto, o texto vem junto e abre SELECIONADO (azul,
// igual ao Edge do Xbox): X apaga tudo, a primeira letra escreve por cima, apagar limpa a seleção
// e B fecha sem apagar nada se nada foi mexido. Sem app/jogo na frente (tela inicial), não há onde
// digitar: avisa e guarda o texto só na tela do teclado.
// Exceção: jogo MINIMIZADO pro menu aparecer (tela cheia exclusiva/anti-cheat, ex.: Marvel Rivals
// pedindo nome de usuário) não recebe digitação ao vivo. Nesse caso o teclado COLETA o texto na
// própria tela e, ao enviar, o StarkOS restaura o jogo, foca de volta (clica onde a setinha estava,
// se o Cursor estiver ligado), digita o texto e aperta Enter. Jogo que não precisou minimizar
// continua com digitação ao vivo normal.
function showKbd(opts) {
  const fromField = !!(opts && opts.fromField);
  const inicial = String((opts && opts.initialText) || '');
  const { screen } = require('electron');
  const b = screen.getPrimaryDisplay().bounds, h = Math.round(b.height * 0.46);
  if (!kbdWin || kbdWin.isDestroyed()) {
    kbdWin = new BrowserWindow({ x: b.x, y: b.y + b.height - h, width: b.width, height: h, show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000', webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false } });
    kbdWin.setAlwaysOnTop(true, 'screen-saver');
    kbdWin.setIgnoreMouseEvents(true); // clique atravessa: quem recebe é o app/jogo atrás do teclado
    kbdWin.loadFile(path.join(__dirname, 'src', 'keyboard.html'));
  }
  reancora(kbdWin, 0.46);
  const g = gameInfo();
  if (hidApi) hidApi.cloakWant(true); // teclado aberto: controle some para o jogo, venha do menu, do Y ou do clique (condicionar ao jogo detectado desligava o cloak na transição menu->teclado)
  if (g.game && !g.web) avisaLimiteControle();
  kbdCollect = !!(gameMinimized && g.game && !g.web);
  kbdFromGame = !!(opts && opts.fromGame);
  kbdLive = !kbdCollect && !!(g.web || g.game || fromField); kbdBuffer = inicial; kbdTouched = false;
  estrelas.event('kbd');
  sendCmd('kbdprev'); // guarda a janela de antes (abrindo pelo menu, quem está na frente é o StarkOS)
  sendCmd('killosk'); // se o teclado gigante do Windows abriu sozinho, fecha: quem escreve é este aqui
  sendCmd('kbd|on'); // controle navega no teclado, sem virar mouse
  const go = () => {
    kbdWin.webContents.send('kbd-open', { text: inicial, selected: !!inicial, collect: kbdCollect });
    kbdWin.showInactive(); // nunca rouba o foco do campo/jogo: é lá que as letras têm que cair
    updateCursorWin(); // teclado aberto: some a setinha própria
    if (kbdCollect) return; // jogo minimizado: coleta aqui; ao enviar, restaura o jogo e digita lá
    if (!kbdLive) { notice('Teclado aberto', 'Abra um app ou jogo para escrever nele'); return; }
    const jogoChat = /roblox|minecraft/i.test(String(g.title || '') + ' ' + String(g.name || ''));
    if (g.web && appWin && !appWin.isDestroyed()) { if (!fromField) { appWin.show(); appWin.focus(); } } // veio do clique: o campo já está focado, não mexe
    else if (g.game && !g.web && jogoChat) sendCmd('chatopen'); // jogo: foco de volta e chat aberto/focado antes da primeira letra (Roblox/Minecraft)
    else if (!fromField) sendCmd('kbdfocus'); // app comum pelo menu/Y: foco de volta pra janela de antes (veio do clique: já está focado)
    // texto que já estava no campo abre selecionado nele também (azul), igual ao Edge do Xbox —
    // só se ele ainda não mexeu em nada, senão selecionaria a primeira letra que ele acabou de escrever
    if (inicial && fromField) setTimeout(() => { if (!kbdTouched && kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible()) sendCmd('key|all'); }, 350);
  };
  if (kbdWin.webContents.isLoading()) kbdWin.webContents.once('did-finish-load', go); else go();
}
function hideKbd(enter) {
  kbdClosedAt = Date.now();
  if (hidApi && !(overlay && overlay.isVisible())) hidApi.cloakWant(false); // fechou/enviou: controle visível de novo
  const collect = kbdCollect, texto = kbdBuffer, fromGame = kbdFromGame;
  if (enter) {
    kbdSentAt = Date.now(); // o foco voltando pro campo não pode reabrir o teclado sozinho
    if (collect) { sendCmd('gamerestore-type|' + Buffer.from(String(texto), 'utf8').toString('base64')); gameMinimized = false; } // restaura o jogo, foca, digita o texto coletado e aperta Enter
    else if (kbdLive) sendCmd('key|enter'); // enviar = Enter na hora, no campo/chat que já está focado
  }
  if (kbdWin && !kbdWin.isDestroyed()) kbdWin.hide();
  sendCmd('kbd|off');
  updateCursorWin(); // teclado fechou: a setinha própria volta se o Cursor continua ligado
  if (collect) {
    // B sem enviar, vindo do jogo: volta pro jogo restaurado. Vindo da tela inicial, o jogo
    // continua minimizado atrás (nada de kbdback aqui: ele restauraria o jogo sem pedir).
    if (!enter && fromGame) { sendCmd('gamerestore'); gameMinimized = false; }
  } else {
    const g = gameInfo();
    if (g.web && appWin && !appWin.isDestroyed()) { /* o foco já estava no app o tempo todo */ }
    else sendCmd('kbdback'); // garante o foco de volta no jogo/app (e esquece a janela guardada)
  }
  kbdLive = false; kbdBuffer = ''; kbdCollect = false; kbdFromGame = false;
}
ipcMain.handle('kbd:send', () => hideKbd(true));
ipcMain.handle('kbd:type', (e, t) => { kbdTouched = true; if (kbdLive) sendCmd('type|' + Buffer.from(String(t), 'utf8').toString('base64')); else kbdBuffer += String(t); });
ipcMain.handle('kbd:key', (e, k) => {
  kbdTouched = true;
  if (kbdLive) { sendCmd('key|' + k); return; }
  if (k === 'back') kbdBuffer = kbdBuffer.slice(0, -1); else if (k === 'all') kbdBuffer = '';
});
ipcMain.handle('kbd:close', () => hideKbd());
ipcMain.handle('kbd:open', () => showKbd());

// ---------- gravar vídeo da tela ----------
let recWin = null, recFile = null, recStream = null;
function toggleRec() {
  if (recFile) { recWin && recWin.webContents.send('rec-stop'); return; }
  const { screen, desktopCapturer } = require('electron');
  desktopCapturer.getSources({ types: ['screen'] }).then(src => {
    if (!src[0]) return;
    fs.mkdirSync(shotsDir(), { recursive: true });
    const n = new Date(), p2 = x => String(x).padStart(2, '0');
    recFile = path.join(shotsDir(), `StarkOS ${n.getFullYear()}-${p2(n.getMonth() + 1)}-${p2(n.getDate())} ${p2(n.getHours())}-${p2(n.getMinutes())}-${p2(n.getSeconds())}.webm`);
    recStream = fs.createWriteStream(recFile);
    recWin = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false } });
    recWin.loadFile(path.join(__dirname, 'src', 'recorder.html'));
    const d = screen.getPrimaryDisplay(), w = Math.round(d.size.width * d.scaleFactor), hh = Math.round(d.size.height * d.scaleFactor);
    const fps = Math.min(60, Math.round(d.displayFrequency || 60));
    recWin.webContents.once('did-finish-load', () => recWin.webContents.send('rec-start', { id: src[0].id, w, h: hh, fps }));
    notice('Gravando a tela', 'Botão do meio > Parar gravação pra terminar');
  });
}
ipcMain.on('rec:chunk', (e, buf) => { if (recStream) recStream.write(Buffer.from(buf)); });
ipcMain.on('rec:end', () => {
  if (recStream) recStream.end();
  const f = recFile; recFile = null; recStream = null;
  if (recWin && !recWin.isDestroyed()) recWin.destroy(); recWin = null;
  if (f) { notice('Vídeo salvo', 'Veja no app Galeria'); estrelas.event('video'); }
});
ipcMain.on('rec:error', (e, m) => { log('gravação: ' + m); if (recStream) recStream.end(); recFile = null; recStream = null; if (recWin && !recWin.isDestroyed()) recWin.destroy(); recWin = null; notice('Não deu pra gravar', String(m).slice(0, 80)); });

// ---------- captura de tela ----------
const shotsDir = () => path.join(app.getPath('pictures'), 'StarkOS');
async function screenshot() {
  try {
    const { screen, desktopCapturer } = require('electron');
    const d = screen.getPrimaryDisplay();
    const size = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
    const src = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    if (!src[0]) return;
    fs.mkdirSync(shotsDir(), { recursive: true });
    const n = new Date(), p2 = x => String(x).padStart(2, '0');
    const file = path.join(shotsDir(), `StarkOS ${n.getFullYear()}-${p2(n.getMonth() + 1)}-${p2(n.getDate())} ${p2(n.getHours())}-${p2(n.getMinutes())}-${p2(n.getSeconds())}.png`);
    fs.writeFileSync(file, src[0].thumbnail.toPNG());
    estrelas.event('shot');
    notice('Captura de tela salva', 'Veja em Ajustes > Capturas de tela', src[0].thumbnail.resize({ width: 160 }).toDataURL());
  } catch (e) { log('captura: ' + e); }
}
ipcMain.handle('shots:list', () => {
  try { return fs.readdirSync(shotsDir()).filter(f => /\.(png|webm|mp4)$/i.test(f)).map(f => path.join(shotsDir(), f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs).slice(0, 200).map(f => pathToFileURL(f).href); } catch (e) { return []; }
});
ipcMain.handle('shots:save', (e, url, bytes) => {
  try {
    const src = require('url').fileURLToPath(url);
    const dst = src.replace(/(\.\w+)$/, ' (cortado)$1').replace(/\.mp4$/i, '.webm');
    fs.writeFileSync(dst, Buffer.from(bytes));
    estrelas.event('cut');
    return pathToFileURL(dst).href;
  } catch (er) { log('salvar corte: ' + er); return null; }
});
ipcMain.handle('shots:delete', (e, url) => { try { fs.unlinkSync(require('url').fileURLToPath(url)); } catch (er) {} return true; });

ipcMain.handle('prof:list', () => loadProfs());
ipcMain.handle('prof:create', (e, name, color) => { loadProfs(); const p = { id: 'p' + Date.now(), name: String(name).slice(0, 24) || 'Jogador', color: color || '#7b3fe4' }; profs.list.push(p); writeJson(profFile(), profs); return profs; });
ipcMain.handle('prof:rename', (e, id, name) => { loadProfs(); const p = profs.list.find(x => x.id === id); if (p) p.name = String(name).slice(0, 24); writeJson(profFile(), profs); return profs; });
ipcMain.handle('prof:delete', (e, id) => {
  loadProfs(); if (id === 'principal' || id === profs.active) return profs;
  profs.list = profs.list.filter(x => x.id !== id); writeJson(profFile(), profs);
  try { fs.rmSync(path.join(ud(), 'perfis', id), { recursive: true, force: true }); } catch (er) {}
  return profs;
});
ipcMain.handle('prof:switch', (e, id) => {
  loadProfs(); if (!profs.list.some(x => x.id === id) || id === profs.active) return false;
  flushCfg(); cfgCache = null;
  profs.active = id; writeJson(profFile(), profs);
  playtime = readJson(playFile(), {});
  estrelas.reload();
  if (appWin && !appWin.isDestroyed()) appWin.destroy();
  win.webContents.reload();
  return true;
});

// ---------- tempo jogado ----------
const playFile = () => path.join(pdir(), 'tempo.json');
let playtime = {}, playTicks = 0;
setInterval(() => {
  const g = gameInfo();
  if (g.game && g.id) { playtime[g.id] = (playtime[g.id] || 0) + 30; if (++playTicks % 2 === 0) writeJson(playFile(), playtime); } // grava a cada 60 s (e na saida)
  // app (YouTube, Edge, Netflix...) conta o tempo de uso, mas não ganha estrelas: estrelas são só pra jogos
  const isApp = g.web || (g.id && kindById[g.id] === 'app');
  try { estrelas.tick(isApp ? { game: false } : g); } catch (e) { log('estrelas: ' + e); }
}, 30000);
ipcMain.handle('playtime', () => playtime);

// ---------- perfil ----------
function profilePhoto() { const c = cfgRead() || {}; return c.photo ? c.photo : null; }
ipcMain.handle('profile:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Escolher foto do perfil', properties: ['openFile'], filters: [{ name: 'Fotos e vídeos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'mp4', 'webm'] }] });
  bringToFront();
  if (r.canceled || !r.filePaths[0]) return null;
  for (const f of fs.readdirSync(ud())) if (/^perfil\./.test(f)) try { fs.unlinkSync(path.join(ud(), f)); } catch (e) {}
  const dst = path.join(ud(), 'perfil' + path.extname(r.filePaths[0]).toLowerCase());
  fs.copyFileSync(r.filePaths[0], dst);
  estrelas.event('photo');
  return pathToFileURL(dst).href + '?v=' + Date.now();
});

// ---------- Wi-Fi ----------
function wifiInfo() {
  return new Promise(res => exec('netsh wlan show interfaces', { windowsHide: true, timeout: 4000 }, (e, so) => {
    const t = String(so || '');
    const ssid = (t.match(/^\s*SSID\s*:\s*(.+)$/m) || [])[1];
    const sig = (t.match(/:\s*(\d+)%/) || [])[1];
    res({ online: net.isOnline(), ssid: ssid ? ssid.trim() : null, signal: sig ? +sig : null });
  }));
}
ipcMain.handle('closeall', () => { if (appWin && !appWin.isDestroyed()) appWin.close(); qrClear(); sendCmd('closeall'); });

let overlay = null;
// Janela de menu/painel criada uma vez pode ficar fora do lugar se a tela/escala mudar
// (TV, DPI): a cada abertura ela volta pra tela principal inteira, sem deslocar nem cortar.
function reancora(w, frac) {
  try {
    if (!w || w.isDestroyed()) return;
    const b = require('electron').screen.getPrimaryDisplay().bounds;
    const h = frac ? Math.round(b.height * frac) : b.height;
    w.setBounds({ x: b.x, y: b.y + b.height - h, width: b.width, height: h });
  } catch (e) {}
}
function createOverlay() {
  const { screen } = require('electron');
  const b = screen.getPrimaryDisplay().bounds;
  overlay = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, show: false, frame: false, transparent: true,
    resizable: false, movable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setMenu(null);
  overlay.loadFile(path.join(__dirname, 'src', 'overlay.html'));
  overlay.on('closed', () => { overlay = null; });
}
let overlayFromGame = false, perfT = null;
let limiteControleAvisadoPara = null;
// Jogos com anti-cheat (Roblox, Marvel Rivals...) leem o controle direto
// (XInput), mesmo com o menu/teclado na frente. Sem um driver (HidHide, que
// so entra com o Joao aprovando) nao existe isolamento seguro: suspender o
// processo travou o PC inteiro no passado e minimizar sempre foi regressao.
// Entao: menu/teclado funcionam igual, e o StarkOS avisa uma vez por jogo,
// com calma, que o personagem pode mexer por tras.
// A tela de permissão do Windows só fica clicável com o Cursor se
// PromptOnSecureDesktop=0 (HKLM: só administrador escreve). Sem admin, o
// ajudante falha TODA abertura — e isso virava "Algo deu errado" + relatório
// pro GitHub a cada início/atualização. Agora: tenta pela permissão do
// StarkOS; sem ela, registra no log e avisa UMA vez, com calma, onde ligar.
let uacTentando = false;
async function uacFalhou(detalhe) {
  if (uacTentando) return; uacTentando = true;
  try {
    const r = await adminRunWait('C:\\Windows\\System32\\reg.exe', 'add "' + UAC_KEY + '" /v PromptOnSecureDesktop /t REG_DWORD /d 0 /f', 15000).catch(() => null);
    if (r && r.ok) { log('tela de permissão do Windows na área normal (pela permissão do StarkOS)'); return; }
    log('tela de permissão do Windows continua na área protegida (sem administrador): ' + String(detalhe || '').slice(0, 160));
    if (!ccGet().uacWarned) {
      ccSet({ uacWarned: true });
      notice('Tela de permissão do Windows', 'Pra clicar no Sim/Não com o Cursor, ligue "Instalar e desinstalar sem perguntar" em Ajustes > Sistema e permissões (confirma uma vez). Sem isso, a permissão só aceita mouse ou teclado físico.');
    }
  } finally { uacTentando = false; }
}
function avisaLimiteControle() {
  if (hidApi && hidApi.ready()) return; // isolamento ligado: o jogo não enxerga o controle com menu/teclado abertos
  if (!helperGame || gameMinimized) return;
  const alvo = String(helperGame.title || '') + ' ' + String(helperGame.name || '') + ' ' + String(helperGame.id || '');
  if (!/roblox|marvel|rivals|valorant|fortnite|apex|bloodstrike|pubg|cs2|dota|league|rainbowsix|destiny|elden|deltaforce|thefinals|overwatch|genshin/i.test(alvo)) return;
  if (limiteControleAvisadoPara === helperGame.pid) return;
  limiteControleAvisadoPara = helperGame.pid;
  log('limite do controle sem driver: ' + alvo.trim() + ' le o controle mesmo com menu/teclado abertos');
  notice('Menu e teclado neste jogo', hidApi && hidApi.available()
    ? 'O isolamento do controle está instalado, mas não conseguiu ligar agora, então neste jogo o controle pode mexer no personagem enquanto o menu ou o teclado do StarkOS está aberto. Aviso do StarkOS, não é punição do jogo.'
    : 'Neste jogo o controle pode mexer no personagem enquanto o menu ou o teclado do StarkOS está aberto. É um limite do Windows sem um programa extra (driver) — me peça se quiser que eu instale a solução completa. Aviso do StarkOS, não é punição do jogo.');
}
// modo desempenho máximo: energia no máximo e fecha o que pesa em segundo plano
let perfMode = false, oldScheme = null;
// plano "Desempenho Máximo" do Windows (cria uma vez e guarda)
function perfScheme(cb) {
  const f = path.join(ud(), 'desempenho.json'), saved = (readJson(f, {}) || {}).guid;
  exec('powercfg /list', { windowsHide: true }, (e, so) => {
    if (saved && String(so).toLowerCase().includes(saved.toLowerCase())) return cb(saved);
    exec('powercfg -duplicatescheme e9a42b02-d5df-448d-aa00-03f14749eb61', { windowsHide: true }, (e2, o2) => {
      const g = (String(o2).match(/([0-9a-f]{8}-[0-9a-f-]{27})/i) || [])[1];
      if (g) { writeJson(f, { guid: g }); cb(g); } else cb('SCHEME_MIN');
    });
  });
}
function setPerfMode(on) {
  perfMode = on;
  if (on) exec('powercfg /getactivescheme', { windowsHide: true }, (e, so) => {
    const cur = (String(so).match(/([0-9a-f]{8}-[0-9a-f-]{27})/i) || [])[1] || null;
    if (!oldScheme) oldScheme = cur;
    perfScheme(g => exec('powercfg /setactive ' + g, { windowsHide: true }, err => { if (err) exec('powercfg /setactive SCHEME_MIN', { windowsHide: true }); log('desempenho: plano ' + g + (err ? ' falhou, usando alto desempenho' : '')); }));
    sendCmd('killbg'); sendCmd('prio|on');
  });
  else { exec('powercfg /setactive ' + (oldScheme || 'SCHEME_BALANCED'), { windowsHide: true }); oldScheme = null; sendCmd('prio|off'); }
  notice(on ? 'Desempenho máximo ligado' : 'Desempenho normal', on ? 'Processador no máximo, jogo com prioridade e apps pesados fechados' : 'Tudo voltou ao normal');
}
let gameMouse = false;
// jogo fechou: desliga o Cursor de verdade (antes só o StarkOS achava que estava desligado, e o analógico continuava mexendo a setinha)
function cursorOff() {
  gameMouse = false; sendCmd('gamemouse|off');
  if (win && !win.isDestroyed()) win.webContents.send('cursor-mode', false);
}
let wifiLast = null;
async function centerInfo(fast) {
  if (fast) { const g = gameInfo(); const dl = [...downloads.values()].filter(d => d.state !== 'concluido').map(pub);
    return { ...g, modGow: gowRodando(), perfMode, cursor: !!gameMouse, hud: !!ccGet().hud, hidden: ccGet().hidden || [], downloads: dl, wifi: wifiLast || { online: net.isOnline(), ssid: null, signal: null }, played: g.id ? (playtime[g.id] || 0) : 0, photo: profilePhoto(), recording: !!recFile }; }
  const g = gameInfo();
  const dl = [...downloads.values()].filter(d => d.state !== 'concluido').map(pub);
  return { ...g, modGow: gowRodando(), perfMode, cursor: !!gameMouse, hud: !!ccGet().hud, hidden: ccGet().hidden || [], downloads: dl, wifi: (wifiLast = await wifiInfo()), played: g.id ? (playtime[g.id] || 0) : 0, photo: profilePhoto(), recording: !!recFile };
}
// ícones escondidos da central (o jogador escolhe no modo editar)
const ccFile = () => path.join(ud(), 'central.json');
function ccGet() { return readJson(ccFile(), {}) || {}; }
function ccSet(o) { writeJson(ccFile(), Object.assign(ccGet(), o)); }
// Desempenho na tela: um quadrinho pequeno no canto, por cima do jogo
let hudWin = null, hudT = null;
function setHud(on) {
  ccSet({ hud: on });
  if (!on) { if (hudWin && !hudWin.isDestroyed()) hudWin.hide(); clearInterval(hudT); return; }
  const { screen } = require('electron');
  const b = screen.getPrimaryDisplay().workArea;
  if (!hudWin || hudWin.isDestroyed()) {
    hudWin = new BrowserWindow({ x: b.x + 16, y: b.y + 16, width: 330, height: 46, show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000', webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false } });
    hudWin.setAlwaysOnTop(true, 'screen-saver'); hudWin.setIgnoreMouseEvents(true);
    hudWin.loadFile(path.join(__dirname, 'src', 'hud.html'));
  }
  try { hudWin.setBounds({ x: b.x + 16, y: b.y + 16, width: 330, height: 46 }); } catch (e) {}
  hudWin.showInactive();
  clearInterval(hudT); hudT = setInterval(() => { if (hudWin && !hudWin.isDestroyed() && hudWin.isVisible()) sendCmd('perf|get'); }, 1500);
  sendCmd('perf|get');
}
let modWin = null;
function toggleModMenu() {
  if (modWin && !modWin.isDestroyed() && modWin.isVisible()) return hideModMenu();
  if (!gowRodando()) { log('MODCOMBO fora do God of War: ignorado'); return; }
  if (overlay && overlay.isVisible()) hideOverlay();
  if (!modWin || modWin.isDestroyed()) {
    const b = require('electron').screen.getPrimaryDisplay().bounds;
    modWin = new BrowserWindow({ x: b.x, y: b.y, width: b.width, height: b.height, show: false, frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000', webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false } });
    modWin.setAlwaysOnTop(true, 'screen-saver'); modWin.setMenu(null);
    modWin.loadFile(path.join(__dirname, 'src', 'modmenu.html'));
    modWin.on('closed', () => { modWin = null; });
  }
  reancora(modWin);
  if (hidApi) hidApi.cloakWant(true); // isolamento: jogo nao mexe atras do mod menu
  modWin.show(); modWin.focus(); updateCursorWin();
  sendCmd('overlay|on');
  try { sendCmd('fronthwnd|' + modWin.getNativeWindowHandle().readBigInt64LE(0).toString()); } catch (e) {}
  log('mod menu sobre o jogo aberto (LB+RB/RB+X)');
}
function hideModMenu() {
  if (hidApi && !(overlay && overlay.isVisible()) && !(kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible())) hidApi.cloakWant(false);
  sendCmd('overlay|off'); sendCmd('resume');
  if (modWin && !modWin.isDestroyed()) modWin.hide();
  updateCursorWin(); log('mod menu sobre o jogo fechado');
}
let ovHideTk = 0;
let ovWatchT = null; // vigia continuo do menu preso (showOverlay/hideOverlay)
async function showOverlay() {
  if (hidApi) hidApi.cloakWant(true); // menu aberto: o jogo não enxerga o controle por trás
  if (!overlay) createOverlay();
  reancora(overlay);
  ovHideTk++; overlay.setOpacity(1);
  overlayFromGame = !(win && win.isFocused());
  // abre na hora (o Wi-Fi demorava até 4 s para responder e o menu parecia travado); o Wi-Fi atualiza logo depois
  overlay.webContents.send('overlay-info', await centerInfo(true));
  overlay.show(); overlay.focus(); updateCursorWin(); log('menu do meio aberto (overlay|on, veio de ' + (overlayFromGame ? 'jogo/app' : 'home') + ')'); // menu aberto: some a setinha própria
  if (overlayFromGame) avisaLimiteControle();
  musicRefresh(0);
  wifiInfo().then(w => { wifiLast = w; if (overlay && overlay.isVisible()) overlay.webContents.send('overlay-info', { wifiOnly: true, wifi: w }); }).catch(() => {});
  sendCmd('overlay|on'); sendCmd('vol|get'); sendCmd('bat|get'); sendCmd('perf|get');
  // rede de seguranca CONTINUA: menu aberto mas sem foco por mais de ~2 s = estado
  // preso (controle navegando num menu invisivel, Cursor congelado), nao importa
  // quem esta na frente (jogo, app ou a propria home). Antes era uma checagem
  // unica aos 3,5 s e o OVERLAYFAIL do ajudante nao disparava com a home na
  // frente: o menu ficava preso para sempre (TikTok, 2026-12-16).
  const ovTk = ovHideTk;
  let semFocoDesde = 0;
  clearInterval(ovWatchT);
  ovWatchT = setInterval(() => {
    if (!overlay || overlay.isDestroyed() || !overlay.isVisible() || ovTk !== ovHideTk) { clearInterval(ovWatchT); ovWatchT = null; return; }
    if (overlay.isFocused()) { semFocoDesde = 0; return; }
    if (!semFocoDesde) { semFocoDesde = Date.now(); return; }
    if (Date.now() - semFocoDesde > 2000) {
      clearInterval(ovWatchT); ovWatchT = null;
      log('menu preso sem foco por ' + Math.round((Date.now() - semFocoDesde) / 1000) + 's: fechando o menu e devolvendo o controle (overlay|off)');
      hideOverlay();
      if (overlayFromGame) sendCmd('resume'); else goStark();
    }
  }, 500);
  if (ovWatchT.unref) ovWatchT.unref();
  clearInterval(perfT); perfT = setInterval(() => { if (overlay && overlay.isVisible()) sendCmd('perf|get'); else clearInterval(perfT); }, 2000);
  try { sendCmd('fronthwnd|' + overlay.getNativeWindowHandle().readBigInt64LE(0).toString()); } catch (e) {}
  // o jogo fica pausado por baixo (o controle mexe só no menu) — o ajudante só pausa depois que o menu estiver mesmo na frente
  // (pausa do jogo por baixo do menu desligada: estava travando o PC em alguns jogos)
}
function hideOverlay() {
  clearInterval(ovWatchT); ovWatchT = null;
  log('menu do meio fechando (overlay|off)');
  if (hidApi && !(kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible())) hidApi.cloakWant(false); // voltou: controle visível de novo
  sendCmd('freeze|off'); sendCmd('overlay|off');
  // o jogo volta a rodar antes de o menu sumir (senão o Windows ficaria esperando o jogo pausado)
  if (overlay) { const tk = ++ovHideTk; overlay.setOpacity(0); setTimeout(() => { if (overlay && tk === ovHideTk) { overlay.hide(); overlay.setOpacity(1); updateCursorWin(); } }, 180); }
}
// ---------- Música tocando (Spotify, Deezer, YouTube...): aparece na central do botão do meio ----------
const MUSIC_PS = String.raw`
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
  function Await($op, $t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(4000) | Out-Null; $task.Result }
  $M = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $mgr = Await ($M::RequestAsync()) $M
  $s = $mgr.GetCurrentSession()
  if (-not $s) { 'null'; exit }
  $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime])
  $img = ''
  if ($p.Thumbnail) {
    try {
      $st = Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime])
      $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($st); $ms = New-Object IO.MemoryStream; $net.CopyTo($ms); $img = [Convert]::ToBase64String($ms.ToArray())
    } catch {}
  }
  [pscustomobject]@{ app = $s.SourceAppUserModelId; title = $p.Title; artist = $p.Artist; playing = ($s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing'); img = $img } | ConvertTo-Json -Compress
} catch { 'null' }
`;
function musicInfo() {
  return new Promise(res => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from('[Console]::OutputEncoding=[Text.Encoding]::UTF8; ' + MUSIC_PS, 'utf16le').toString('base64')], { windowsHide: true, timeout: 12000, maxBuffer: 20e6 }, (e, so) => {
    try { const m = JSON.parse(String(so || '').trim() || 'null'); res(m && m.title ? m : null); } catch (er) { res(null); }
  }));
}
let musicNow = null;
function musicRefresh(delay) {
  setTimeout(() => musicInfo().then(m => { musicNow = m; if (overlay && !overlay.isDestroyed() && overlay.isVisible()) overlay.webContents.send('overlay-music', m); }), delay || 0);
}
function musicClose() {
  const m = musicNow; if (!m) return;
  const app0 = String(m.app || '');
  musicNow = null;
  if (/starkos|electron/i.test(app0)) { if (appWin && !appWin.isDestroyed()) appWin.close(); return; }
  const q = x => "'" + String(x).replace(/'/g, "''") + "'";
  let cmd;
  if (/\.exe$/i.test(app0)) cmd = `Stop-Process -Name ${q(path.basename(app0, path.extname(app0)))} -Force -ErrorAction SilentlyContinue`;
  else { const fam = app0.split('!')[0].split('_')[0]; if (!fam) return; cmd = `Get-Process | Where-Object { $_.Path -and $_.Path -like ${q('*WindowsApps*' + fam + '*')} } | Stop-Process -Force -ErrorAction SilentlyContinue`; }
  execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(cmd, 'utf16le').toString('base64')], { windowsHide: true, timeout: 20000 }, () => {});
  notice('Música fechada', (m.title || '') + (m.artist ? ' · ' + m.artist : ''));
}
// um app abriu a área de trabalho do Windows sem o jogador pedir (ex.: Spotify): o ajudante esconde a barra
// (sem matar o Explorer: o Windows religa ele e a barra voltava a cada poucos segundos, travando o StarkOS)
setInterval(() => { if (app.isPackaged && getAuto() && !windowsMode && !quitting) sendCmd('hidetaskbar'); }, 10000); // o ajudante ja esconde a barra sozinho; isto e so rede de seguranca
function overlayAction(a) {
  if (a.startsWith('vol|') || a === 'mute') { sendCmd(a); return; }
  if (a.startsWith('cc|')) { try { ccSet({ hidden: JSON.parse(a.slice(3)) }); } catch (e) {} return; }
  if (a === 'bat') { sendCmd('bat|get'); return; }
  if (a === 'm_prev' || a === 'm_next' || a === 'm_play') { sendCmd('media|' + a.slice(2)); musicRefresh(900); return; }
  if (a === 'm_close') { musicClose(); return; }
  hideOverlay();
  // volta pra onde estava: o jogo, ou a tela inicial (antes ela ficava sem foco e o controle parava)
  const back = () => { if (overlayFromGame) sendCmd('resume'); else goStark(); };
  if (a === 'hide') { if (overlayFromGame) overlayAction('resume'); else goStark(); return; }
  if (a === 'shot') { setTimeout(screenshot, 350); back(); return; }
  if (a === 'rest') { setTimeout(() => sendCmd('sleepscreen'), 500); return; }
  if (a === 'bt') { goStark(); win && win.webContents.send('open-view', 'ajustes:bluetooth'); return; }
  if (a === 'wifi') { goStark(); win && win.webContents.send('open-view', 'ajustes:internet'); return; }
  if (a === 'perf') { const on = !ccGet().hud; setHud(on); notice(on ? 'Desempenho na tela' : 'Desempenho escondido', on ? 'Aparece no cantinho de cima. Aperte de novo pra tirar.' : ''); back(); return; }
  if (a === 'closeall') { if (appWin && !appWin.isDestroyed()) appWin.close(); qrClear(); sendCmd('closeall'); goStark(); return; }
  if (a === 'kbd') { showKbd({ fromGame: overlayFromGame }); return; } // teclado por cima do jogo (ou coletando, se o jogo foi minimizado pro menu aparecer)
  if (a === 'cursor') { // Cursor: o controle vira mouse em qualquer lugar (apps e jogos) até desligar
    gameMouse = !gameMouse; sendCmd('gamemouse|' + (gameMouse ? 'on' : 'off')); log('gamemouse|' + (gameMouse ? 'on (Cursor ligado)' : 'off (Cursor desligado)'));
    if (win && !win.isDestroyed()) win.webContents.send('cursor-mode', gameMouse); // na tela do StarkOS o controle passa a mexer só a setinha
    notice(gameMouse ? 'Cursor ligado' : 'Cursor desligado', gameMouse ? 'Analógico esquerdo move · A clica · B volta · X clique direito · analógico direito rola pra cima, pra baixo e pros lados. Abra o menu do meio pra desligar' : 'O controle voltou ao normal');
    back(); return;
  }
  if (a === 'gmouse_old') { gameMouse = !gameMouse; sendCmd('gamemouse|' + (gameMouse ? 'on' : 'off')); notice(gameMouse ? 'Controle como mouse' : 'Controle normal', gameMouse ? 'Analógico move a setinha · A clica · aperte o botão do meio pra desligar' : 'O controle voltou a jogar'); if (overlayFromGame) sendCmd('resume'); return; }
  if (a === 'perfmode') { setPerfMode(!perfMode); overlay && overlay.webContents.send('overlay-info', null); back(); return; }
  if (a === 'rec') { toggleRec(); back(); return; }
  if (a === 'downloads') { goStark(); win && win.webContents.send('open-view', 'downloads'); return; }
  const g = gameInfo();
  if (g.web) {
    if (a === 'resume') { appWin.show(); appWin.focus(); }
    else if (a === 'home') goStark();
    else if (a === 'close') appWin.close();
    return;
  }
  if (a === 'resume') { sendCmd('homeprio|off'); if (helperGame) unmuteGamePid(+helperGame.pid); sendCmd('resume'); }
  else if (a === 'home') goStark();
  else if (a === 'close') { const pidFechar = helperGame && +helperGame.pid; const gFechar = openGames.find(x => x.pids.includes(pidFechar)); fecharJogoConfirmado(gFechar, pidFechar); helperGame = null; if (gFechar) qrRemove(gFechar); sendRunning(); goStark(); }
}
ipcMain.handle('overlay:action', (e, a) => overlayAction(a));

function bringToFront() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show(); win.setFullScreen(true); win.focus(); try { win.webContents.focus(); } catch (e) {}
}
function goStark() {
  if (hidApi && !(overlay && overlay.isVisible()) && !(kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible())) hidApi.cloakOffNow('tela inicial');
  if (consoleApi) consoleApi.clearIntentional();
  windowsMode = false; setMode('starkos'); sendCmd('home'); sendCmd('hidetaskbar'); bringToFront();
  audioHome();
  if (helperGame) sendCmd('homeprio|on'); // jogo aberto atrás: a tela inicial fica com a preferência (menu liso)
  // se o jogo não deixou a tela inicial aparecer, minimiza ele
  setTimeout(() => { if (win && !win.isFocused() && !(overlay && overlay.isVisible())) { sendCmd('home'); bringToFront(); } }, 1200);
}

// Batimento: só deixa a barra escondida enquanto a tela do StarkOS estiver respondendo
let lastVivo = 0;
setInterval(() => {
  // sinal de vida pra barra continuar escondida: o ajudante aceita ate 12 s, entao gravar a cada 4 s basta
  if (Date.now() - rendererPing < 30000 && Date.now() - lastVivo > 4000) { lastVivo = Date.now(); try { fs.writeFileSync(path.join(ud(), 'vivo.txt'), String(Date.now())); } catch (e) {} }
  if (!windowsMode && !quitting) setMode('starkos'); // garante: a barra do Windows não aparece por cima dos apps (ex.: o Spotify abriu a área de trabalho do Windows)
}, 2000);
ipcMain.on('alive', () => { rendererPing = Date.now(); });

// ===================== Janela =====================
function createWin() {
  log('criando janela');
  setTimeout(() => {
    if (!win) return;
    win.on('focus', () => { if (windowsMode && !quitting) { windowsMode = false; setMode('starkos'); } audioHome(); });
    win.on('blur', () => { sendCmd('snap|off'); }); // quem restaura e a volta pro jogo (resume/GAME), nao o desfoco da home
  }, 0);
  win = new BrowserWindow({
    fullscreen: true, frame: false, backgroundColor: '#0a1530', show: true, skipTaskbar: false,
    icon: path.join(__dirname, 'src', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  // se adapta a qualquer TV: a tela foi feita pra 1920 de largura; em TVs 4K ou com zoom do Windows diferente, tudo fica no mesmo tamanho
  fitZoomFn = () => fitZoom();
  const fitZoom = () => { try { const { screen } = require('electron'); const w = screen.getPrimaryDisplay().size.width; const z = Math.max(0.6, Math.min(2.5, w / 1920 * (zoomMult || 1.05))); if (win && !win.isDestroyed()) win.webContents.setZoomFactor(z); } catch (e) {} };
  win.webContents.on('did-finish-load', fitZoom);
  try { require('electron').screen.on('display-metrics-changed', fitZoom); } catch (e) {}
  win.webContents.on('render-process-gone', (e, d) => { log('tela caiu: ' + d.reason); if (d.reason !== 'clean-exit') { problem('A tela do StarkOS fechou do nada (' + d.reason + ')'); try { win.reload(); } catch (er) {} } });
  win.webContents.on('unresponsive', () => problem('A tela do StarkOS travou'));
  win.on('closed', () => { win = null; });
}

// ===================== Procurar jogos e apps =====================
const SKIP_DIR = /(administrative tools|ferramentas administrativas|accessibility|acessibilidade|windows system|sistema do windows|windows powershell|system tools|ferramentas do sistema|maintenance|manuten|^startup$|^inicializar$|windows kits|ease of access|facilidade de acesso)/i;
const SKIP_NAME = /(uninstall|desinstal|readme|leia-me|help|ajuda|manual|licen|website|support|suporte|release notes|documenta|prompt|painel de controle|control panel|^executar$|^run$|gerenciador de tarefas|task manager|registro|regedit|event viewer|visualizador de eventos|servi[cç]os|services|limpeza|cleanup|recovery|recupera|odbc|iscsi|desempenho|performance|gerenciamento|management|desfragment|defrag|diagn[oó]stic|configura[cç][aã]o do sistema|system configuration|informa[cç][oõ]es do sistema|system information|monitor de recursos|resource monitor|fax|xps|math input|mapa de caracteres|character map|gravador de passos|steps recorder|remote desktop|[aá]rea de trabalho remota|assist[eê]ncia r[aá]pida|quick assist|nvidia|amd software|radeon|realtek|driver|updater|atualiza|setup|instalador|installer|uninst|repair|reparar|crash|report|onedrive|windows media|windows fax|powershell|ise$|^starkos$|hidhide|nefarius|vigem|configuration client)/i;
const WORK_NAME = /(tiktok.*(live|studio)|obs studio|streamlabs|xsplit|vmix|wirecast|prism live|twitch studio|restream|meld studio)/i; // app de trabalho/stream: nunca jogo, nunca minimiza pro menu
const GAME_NAME = /(fortnite|roblox player|minecraft|gta|grand theft|counter-strike|valorant|league of legends|free fire|rocket league|fall guys|genshin|call of duty|fifa|ea sports fc|efootball|forza|need for speed|the sims|terraria|among us|brawlhalla|apex legends|overwatch|rainbow six|pubg|dota|warzone|cyberpunk|red dead|hollow knight|stardew|asphalt|bully|resident evil|mortal kombat|tekken|euro truck|farming simulator|hogwarts|elden ring|god of war|spider-man|the last of us|batman|assassin|far cry|sonic|dead by daylight|palworld|geometry dash)/i;
const GAME_PATH = /(\\steamapps\\common\\|\\epic games\\(?!launcher)|\\riot games\\|\\xboxgames\\|\\ubisoft game launcher\\games\\|\\ea games\\|\\gog games\\|\\games\\)/i;
const SYS_PATH = /\\windows\\(system32|syswow64)\\/i;
const SYS_OK = /(bloco de notas|notepad|paint|calculadora|calculator|ferramenta de captura|snipping|recorte)/i;

function readdir(d) { try { return fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return []; } }

function scanShortcuts(dir, out, depth) {
  for (const it of readdir(dir)) {
    const full = path.join(dir, it.name);
    if (it.isDirectory()) { if (depth < 3 && !SKIP_DIR.test(it.name)) scanShortcuts(full, out, depth + 1); }
    else if (/\.(lnk|url)$/i.test(it.name)) {
      const name = it.name.replace(/\.(lnk|url)$/i, '').replace(/\s*-\s*(atalho|shortcut)$/i, '').replace(/\.exe$/i, '').trim();
      if (name && !SKIP_NAME.test(name)) out.push({ name, file: full });
    }
  }
}

function regQuery(key, val) {
  return new Promise(r => exec(`reg query "${key}" /v ${val}`, { windowsHide: true }, (e, so) => {
    const m = !e && so.match(new RegExp(val + '\\s+REG_\\w+\\s+(.+)'));
    r(m ? m[1].trim() : null);
  }));
}

let steamLibs = [];
async function steamGames() {
  const out = [];
  let root = await regQuery('HKCU\\Software\\Valve\\Steam', 'SteamPath');
  if (!root) root = 'C:\\Program Files (x86)\\Steam';
  root = root.replace(/\//g, '\\');
  if (!fs.existsSync(root)) return out;
  const libs = new Set([path.join(root, 'steamapps').toLowerCase()]);
  try {
    const vdf = fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libs.add(path.join(m[1].replace(/\\\\/g, '\\'), 'steamapps').toLowerCase());
  } catch (e) {}
  const cache = path.join(root, 'appcache', 'librarycache');
  steamLibs = [...libs];
  for (const lib of libs) {
    for (const f of readdir(lib)) {
      if (!/^appmanifest_\d+\.acf$/.test(f.name)) continue;
      try {
        const t = fs.readFileSync(path.join(lib, f.name), 'utf8');
        const id = (t.match(/"appid"\s+"(\d+)"/) || [])[1];
        const name = (t.match(/"name"\s+"([^"]+)"/) || [])[1];
        const sflags = Number((t.match(/"StateFlags"\s+"(\d+)"/) || [])[1] || 4);
        if (!(sflags & 4)) continue; // ainda baixando pela primeira vez
        if (!id || !name || /(redistributable|steamworks|proton|steamvr|steam linux runtime|dedicated server|sdk$)/i.test(name) || id === '228980') continue;
        let art = null;
        for (const c of [`${id}/library_600x900.jpg`, `${id}_library_600x900.jpg`, `${id}/header.jpg`, `${id}_header.jpg`]) {
          const p = path.join(cache, c); if (fs.existsSync(p)) { art = pathToFileURL(p).href; break; }
        }
        if (!art) { // capas novas da Steam ficam numa pasta com nomes diferentes
          const d = path.join(cache, id);
          const all = []; // a Steam nova guarda as capas em subpastas
          for (const x of readdir(d)) { if (x.isDirectory()) for (const y of readdir(path.join(d, x.name))) all.push(path.join(d, x.name, y.name)); else all.push(path.join(d, x.name)); }
          const jpg = all.find(n => /600x900/i.test(path.basename(n))) || all.find(n => /header/i.test(path.basename(n)));
          if (jpg) art = pathToFileURL(jpg).href;
        }
        const installdir = ((t.match(/"installdir"\s+"([^"]+)"/) || [])[1] || '').toLowerCase();
        let iconPath = null, art2 = CDN(id) + 'header.jpg'; // capa larga oficial da Steam (fundo/hero), mesmo com a capa em pé guardada no PC
        if (!art) art = CDN(id) + 'library_600x900.jpg'; // sem capa boa no PC: pega a capa grande direto da Steam (nada de imagem pequena e embaçada)
        out.push({ id: 'steam:' + id, name, kind: 'game', launch: { type: 'uri', value: 'steam://rungameid/' + id }, art, art2, installdir, iconPath });
      } catch (e) {}
    }
  }
  return out;
}

function epicGames() {
  const out = [];
  const dir = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  for (const f of readdir(dir)) {
    if (!/\.item$/i.test(f.name)) continue;
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f.name), 'utf8'));
      const cats = (j.AppCategories || []).join(',');
      if (!/games/i.test(cats) || /plugins|engines/i.test(cats)) continue;
      const exe = path.join(j.InstallLocation || '', j.LaunchExecutable || '');
      out.push({
        id: 'epic:' + j.AppName, name: j.DisplayName, kind: 'game', installLocation: j.InstallLocation, manifest: path.join(dir, f.name),
        launch: { type: 'uri', value: `com.epicgames.launcher://apps/${j.CatalogNamespace}%3A${j.CatalogItemId}%3A${j.AppName}?action=launch&silent=true` },
        iconPath: fs.existsSync(exe) ? exe : null
      });
    } catch (e) {}
  }
  return out;
}

function edgePath() {
  const c = [path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe')];
  return c.find(p => fs.existsSync(p)) || c[0];
}
function fixedItems() {
  const e = edgePath(), x = path.join(process.env.windir || 'C:\\Windows', 'explorer.exe');
  return [
    { id: 'edge', name: 'Microsoft Edge', kind: 'app', launch: { type: 'path', value: e }, iconPath: e },
    { id: 'explorer', name: 'Arquivos', kind: 'app', launch: { type: 'path', value: x }, iconPath: x }
  ];
}

// reconhece um jogo pelo que tem na pasta dele (motor de jogo, peças de jogo online...) ou pela pasta do atalho
const GAME_MENU = /\\(battle\.net|blizzard|ea|electronic arts|riot games|ubisoft|rockstar games|gog\.com|epic games|bethesda|xbox games|hoyoplay|garena|netease|tencent|krafton|nexon|wargaming|mihoyo|playstation pc|square enix|sega|bandai namco|capcom|2k|activision)\\/i;
const gameDirCache = {};
function looksLikeGame(target, lnk) {
  try {
    if (lnk && GAME_MENU.test(String(lnk))) return !/(launcher|desinstal|uninstall|suporte|support|manual|site|website|battle\.net|^ea\b|ea app|origin|ubisoft connect|uplay|riot client|gog galaxy|hoyoplay|^xbox|epic games)/i.test(path.basename(lnk, path.extname(lnk)));
    if (!target || !/\.exe$/i.test(target) || /launcher|setup|install|update/i.test(path.basename(target))) return false;
    if (process.env.windir && target.toLowerCase().startsWith(process.env.windir.toLowerCase())) return false; // programas do Windows nunca são jogos
    const dir = path.dirname(target);
    if (dir in gameDirCache) return gameDirCache[dir];
    const base = path.basename(target, path.extname(target));
    const has = f => fs.existsSync(path.join(dir, f));
    const r = has('UnityPlayer.dll') || has(base + '_Data') || has('Engine') && fs.existsSync(path.join(dir, 'Engine', 'Binaries')) || has('steam_api64.dll') || has('steam_api.dll') || has('EOSSDK-Win64-Shipping.dll') ||
      has('GameAssembly.dll') || has('bink2w64.dll') || has('fmod.dll') || has('fmodstudio.dll') || has('PhysX3_x64.dll') || has('easyanticheat') || has('EasyAntiCheat') || has('BattlEye');
    gameDirCache[dir] = r; return r;
  } catch (e) { return false; }
}
// logo grande de um app da Microsoft Store (o ícone normal do Windows vem pequenininho com borda)
const logoCache = {};
function storeLogo(loc) {
  if (!loc) return null;
  if (loc in logoCache) return logoCache[loc];
  let best = null;
  try {
    const man = fs.readFileSync(path.join(loc, 'AppxManifest.xml'), 'utf8');
    const rels = [...man.matchAll(/(Square310x310Logo|Wide310x150Logo|Square150x150Logo|Square44x44Logo|<Logo>)\s*=?\s*"?([^"<]+\.png)/gi)].map(m => m[2]);
    let bestSize = 0;
    for (const rel of rels) {
      const full = path.join(loc, rel), dir = path.dirname(full), base = path.basename(full, '.png').toLowerCase();
      let files = []; try { files = fs.readdirSync(dir); } catch (e) {}
      for (const f of files) {
        const fl = f.toLowerCase();
        if (!fl.startsWith(base) || !fl.endsWith('.png') || /contrast|altform-lightunplated|_light/.test(fl) && !/unplated/.test(fl)) continue;
        if (/wide310x150/i.test(rel)) continue; // a larga fica esticada no quadrado
        try { const sz = fs.statSync(path.join(dir, f)).size; if (sz > bestSize) { bestSize = sz; best = path.join(dir, f); } } catch (e) {}
      }
    }
  } catch (e) {}
  logoCache[loc] = best; return best;
}
// apps instalados pela Microsoft Store, menos as peças do próprio Windows
let storeCache = null;
async function storeStartApps() {
  if (storeCache && Date.now() - storeCache.t < 60000) return storeCache.v;
  const v = await storeStartAppsRaw(); storeCache = { t: Date.now(), v }; return v;
}
function storeStartAppsRaw() {
  return new Promise(r => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; $loc = @{}; Get-AppxPackage | ForEach-Object { $loc[$_.PackageFamilyName] = [string]$_.InstallLocation }; Get-StartApps | Where-Object { $_.AppID -like "*!*" } | ForEach-Object { [pscustomobject]@{ Name = $_.Name; AppID = $_.AppID; Loc = $loc[($_.AppID -split "!")[0]] } } | ConvertTo-Json -Compress'], { windowsHide: true, timeout: 30000, maxBuffer: 5e6 }, (e, so) => {
    try {
      let j = JSON.parse(String(so || '').trim() || '[]'); if (!Array.isArray(j)) j = [j];
      // só esconde as peças do próprio Windows (calculadora, fotos, configurações...); o resto aparece
      const sys = /^(windows\.|microsoftwindows\.|microsoftcorporationii\.|ms-|c5e2524a-|e2a4f912-|1527c705-|f46d4000-|realtek|nvidia|amd|intel|dolby|appup\.intel|ad2f1837\.|microsoft\.(windows|zune|bing|getstarted|gethelp|people|mspaint|paint|office|microsoftofficehub|yourphone|mixedreality|microsoft3dviewer|screensketch|xboxgameoverlay|xboxgamingoverlay|xboxidentityprovider|xboxspeechtotextoverlay|wallet|microsoftstickynotes|549981c3f5f10|microsoftedge|skypeapp|outlookforwindows|powerautomatedesktop|todos|whiteboard|clipchamp|copilot|desktopappinstaller|storepurchaseapp|vp9|hevc|webp|heif|raw|av1|mpeg2|vclibs|net\.|ui\.xaml|services\.store|secHealthui|sechealthui|immersivecontrolpanel|bingweather|bingnews))/i;
      const okMs = /^microsoft\.(gamingapp|xboxapp|minecraftuwp|4297127d64ec6|microsoftsolitairecollection|windowsstore)/i;
      r(j.filter(x => x && x.AppID && x.Name).map(x => ({ name: x.Name, id: x.AppID, loc: x.Loc || '' })).filter(x => !sys.test(x.id) || okMs.test(x.id)));
    } catch (er) { r([]); }
  }));
}
// jogo de fora da Steam (Blood Strike, Epic...): usa a capa oficial da Steam em alta resolução, se o jogo existir lá
async function steamArtFor(list) {
  if (!list.length) return;
  const f = path.join(ud(), 'capas.json'), cache = readJson(f, {});
  const n = x => String(x).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  let changed = false;
  const one = async g => {
    const k = n(g.name); if (k.length < 3) return;
    if (!(k in cache)) {
      // "Jogo: Definitive Edition" as vezes so existe na Steam como "Jogo": tenta os dois nomes, mas so aceita nome igualzinho (capa errada e pior que icone)
      const termos = [g.name, String(g.name).replace(/[:\-–—]?\s*(definitive|complete|ultimate|deluxe|gold|goty|game of the year|remastered|remake|enhanced|special|collector'?s?)\s*(edition|edicao|edição)?\s*$/i, '').trim()].filter((t, i, a) => t && a.indexOf(t) === i);
      try {
        cache[k] = null; changed = true;
        for (const t of termos) {
          const j = await getJson(`${STEAM}/api/storesearch/?term=${encodeURIComponent(t)}&l=portuguese&cc=br`, 86400000);
          const hit = (j.items || []).find(x => n(x.name) === k || n(x.name) === n(t));
          if (hit) { cache[k] = String(hit.id); break; }
        }
      } catch (e) { delete cache[k]; return; }
    }
    if (cache[k]) { g.art = CDN(cache[k]) + 'library_600x900.jpg'; g.art2 = CDN(cache[k]) + 'header.jpg'; }
  };
  // poucas buscas por vez pra nao pesar a abertura (o resto completa na proxima procura)
  const fila = list.slice(0, 60);
  await Promise.race([Promise.all([0, 1, 2, 3].map(async () => { while (fila.length) await one(fila.shift()); })), new Promise(r => setTimeout(r, 6000))]);
  if (changed) writeJson(f, cache);
}
// Jogos de emulador organizados em Documentos\Jogos StarkOS viram jogos
// normais da biblioteca: aparecem como tile na tela inicial (com a capa do
// pacote quando houver) e apertar o tile abre direto no emulador certo em
// tela cheia, sem entrar no app do emulador. Tambem continuam em
// Biblioteca > Emuladores e ROMs e Downloads > Abrir jogo. Capa/imagem
// nunca vira jogo; patch/pasta do disco nao entram; Backups/Saves/BIOS fora.
const emuExeCache = {};
function emuladorExe(nome) {
  if (!(nome in emuExeCache)) emuExeCache[nome] = acharEmulador(nome);
  return emuExeCache[nome];
}
function nomeJogoEmu(nome) {
  return String(nome || '').replace(/^((SLUS|SCUS|SLES|SCES|SLPS|SCPS|SLPM|SCAJ|SLKA)[ ]?\d{3}[. ]?\d{2})[ ]+/i, '').trim() || String(nome || '');
}

// Capa obrigatoria: sem capa do pacote, arte desenhada com nome do jogo e
// sistema (nunca tile sem imagem). SVG embutido, sem baixar nada.
function capaDesenhada(nome, sistema) {
  const esc = t => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let h = 0; for (const c of String(nome)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  const palavras = String(nome || 'Jogo').split(/\s+/);
  const linhas = []; let atual = '';
  for (const w of palavras) { if ((atual + ' ' + w).trim().length > 14 && atual) { linhas.push(atual); atual = w; } else atual = (atual + ' ' + w).trim(); }
  if (atual) linhas.push(atual);
  const tam = linhas.some(l => l.length > 12) ? 54 : 68;
  const y0 = 450 - (linhas.length - 1) * (tam * 0.62);
  const textos = linhas.slice(0, 5).map((l, i) => `<text x="300" y="${Math.round(y0 + i * tam * 1.24)}" font-family="Segoe UI, Arial, sans-serif" font-size="${tam}" font-weight="800" fill="#f4f6ff" text-anchor="middle">${esc(l)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},72%,38%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},78%,14%)"/></linearGradient></defs><rect width="600" height="900" fill="url(#g)"/><circle cx="470" cy="150" r="190" fill="rgba(255,255,255,0.10)"/><circle cx="90" cy="790" r="150" fill="rgba(0,0,0,0.22)"/><rect x="150" y="84" width="300" height="52" rx="26" fill="rgba(0,0,0,0.35)"/><text x="300" y="119" font-family="Segoe UI, Arial, sans-serif" font-size="27" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(sistema || 'Emulador')}</text>${textos}<g transform="translate(215,690)" fill="rgba(255,255,255,0.92)"><rect x="0" y="18" width="170" height="78" rx="39"/><rect x="38" y="42" width="16" height="34" rx="4" fill="hsl(${hue},70%,30%)"/><rect x="29" y="51" width="34" height="16" rx="4" fill="hsl(${hue},70%,30%)"/><circle cx="122" cy="48" r="10" fill="hsl(${hue},70%,30%)"/><circle cx="144" cy="68" r="10" fill="hsl(${hue},70%,30%)"/></g></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}
function jogosEmulador() {
  const out = [], romsVistas = new Set(), idsVistos = new Set();
  const raiz = pastaJogosStark();
  if (!fs.existsSync(raiz)) return out;
  const platDaPasta = { 'PS2': 'ps2', 'PSP': 'psp', 'GameCube-Wii': 'gcwii', 'GBA': 'gba', 'Retro': 'retro' };
  const empurra = (pacote) => {
    if (!pacote || pacote.tipo || !pacote.romFile) return;
    if (/\.(jpe?g|png|webp|gif|bmp|txt|nfo|md)$/i.test(pacote.romFile)) return; // capa nunca e jogo
    const chaveRom = path.resolve(pacote.romFile).toLowerCase();
    if (romsVistas.has(chaveRom)) return;
    romsVistas.add(chaveRom);
    const nome = nomeJogoEmu(pacote.nome);
    let id = 'emu:' + pacote.plataforma + ':' + normNomeJogo(nome);
    if (idsVistos.has(id)) { // mesmo nome, outro arquivo: id estavel pelo caminho
      let h = 0; for (const c of chaveRom) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      id += ':' + h.toString(36);
    }
    idsVistos.add(id);
    const exe = emuladorExe(pacote.emulador);
    out.push({
      id, name: nome, kind: 'game', emu: true, sistema: pacote.sistema,
      launch: { type: 'rom', value: pacote.romFile, emu: pacote.emulador, plataforma: pacote.plataforma },
      target: exe || '', iconPath: exe || '',
      art: pacote.capa || capaDesenhada(nome, pacote.sistema)
    });
  };
  const varrePasta = (dir, platFixa) => {
    let itens; try { itens = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const it of itens) {
      if (it.isSymbolicLink()) continue;
      const p = path.join(dir, it.name);
      if (it.isDirectory()) {
        if (/^(backups|saves|bios)$/i.test(it.name)) continue;
        if (!platFixa && platDaPasta[it.name]) continue; // pastas do sistema ja varridas acima
        empurra(detectarJogoPacote(p, it.name)); // pacote: ROM + capa juntos
      } else if (it.isFile() && platFixa && EXT_ROM.test(it.name)) {
        // ROM solta na pasta do sistema: capa e a imagem de mesmo nome/capa.*
        const base = it.name.replace(/\.[^.]+$/, '');
        const capaArq = itens.find(x => x.isFile() && /\.(jpe?g|png|webp)$/i.test(x.name)
          && (x.name.replace(/\.[^.]+$/, '').toLowerCase() === base.toLowerCase() || /^(capa|cover|box|front)$/i.test(x.name.replace(/\.[^.]+$/, ''))));
        const info = PLATAFORMA[platFixa];
        empurra({
          plataforma: platFixa, sistema: info.sistema, emulador: info.emulador,
          nome: base.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim(),
          romFile: p, capa: capaArq ? pathToFileURL(path.join(dir, capaArq.name)).href : ''
        });
      }
    }
  };
  for (const sub of Object.keys(platDaPasta)) varrePasta(path.join(raiz, sub), platDaPasta[sub]);
  varrePasta(raiz, null); // pacote organizado direto na raiz tambem entra
  if (out.length) log('procura: ' + out.length + ' jogo(s) de emulador em Documentos\\Jogos StarkOS');
  return out;
}
async function scanAll() {
  log('procura: começando');
  const env = process.env, sc = [];
  [path.join(env.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs'),
   path.join(env.APPDATA || '', 'Microsoft\\Windows\\Start Menu\\Programs'),
   app.getPath('desktop'), path.join(env.PUBLIC || 'C:\\Users\\Public', 'Desktop')].forEach(d => scanShortcuts(d, sc, 0));

  const games = [...await steamGames(), ...epicGames(), ...jogosEmulador()].filter((g, i, a) => a.findIndex(x => x.id === g.id) === i);
  const apps = [];
  const norm = n => String(n).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const seen = new Set(games.map(g => norm(g.name)));
  ['Microsoft Edge', 'Explorador de Arquivos', 'File Explorer', 'Arquivos'].forEach(n => seen.add(norm(n)));
  const seenTarget = new Set();
  const similar = k => k.length >= 6 && games.some(g => { const n = norm(g.name); return n.length >= 6 && (n.startsWith(k) || k.startsWith(n)); });

  const info = await shortcutInfo([...sc.map(x => x.file), ...fixedItems().map(f => f.iconPath), ...games.map(g => g.iconPath).filter(Boolean)]);
  for (const s of sc) {
    const key = norm(s.name);
    if (!key || seen.has(key)) continue;
    let target = '', isGame = GAME_NAME.test(s.name) && !/launcher/i.test(s.name), uri = null;
    try {
      if (/\.lnk$/i.test(s.file)) target = (info[s.file] && info[s.file].t) || '';
      else {
        const t = fs.readFileSync(s.file, 'utf8');
        uri = ((t.match(/^URL=(.+)$/mi) || [])[1] || '').trim();
        const sid = (uri.match(/^steam:\/\/rungameid\/(\d+)/i) || [])[1];
        if (sid) { // atalho de um jogo da Steam que já está na lista: junta os dois
          const g = games.find(x => x.id === 'steam:' + sid);
          if (g) { if (!g.art) g.iconPath = s.file; continue; }
        }
        if (/^(steam:\/\/rungameid|com\.epicgames\.launcher:\/\/apps)/i.test(uri)) isGame = true;
        else continue; // links de sites e outros: não são apps
      }
    } catch (e) {}
    if (target && !/\.exe$/i.test(target)) continue; // só programas de verdade (documentos e pastas ficam de fora)
    const common = (target.match(/\\steamapps\\common\\([^\\]+)/i) || [])[1];
    if (common) { const g = games.find(x => x.installdir && x.installdir === common.toLowerCase()); if (g) { if (!g.art) g.iconPath = s.file; continue; } }
    if (games.some(g => g.iconPath && target && g.iconPath.toLowerCase() === target.toLowerCase())) continue;
    if (GAME_PATH.test(target) || looksLikeGame(target, s.file)) isGame = true;
    if (WORK_NAME.test(s.name) || /\\(tiktok live studio|obs-studio|streamlabs|xsplit)\\/i.test(target)) isGame = false;
    if (isGame && similar(key)) continue;
    if (target && seenTarget.has(target.toLowerCase())) continue;
    if (target) seenTarget.add(target.toLowerCase());
    if (!isGame && SYS_PATH.test(target) && !SYS_OK.test(s.name)) continue;
    if (/\\(nefarius software solutions|hidhide|vigem)\\/i.test(target)) continue; // ferramenta interna de driver (ex.: HidHide Configuration Client): nao e app pra tela inicial
    seen.add(key);
    const item = { id: 'lnk:' + key, name: s.name, kind: isGame ? 'game' : 'app', launch: { type: 'path', value: s.file }, iconPath: s.file, target };
    if (key === 'steam') item.launch = { type: 'uri', value: 'steam://open/bigpicture' }; // Steam no modo do controle
    (isGame ? games : apps).push(item);
  }
  // apps da Microsoft Store (Netflix, Prime Video, WhatsApp...): não têm atalho comum
  const storeApps = await storeStartApps();
  for (const u of storeApps) {
    const key = norm(u.name); if (!key || seen.has(key)) continue;
    seen.add(key);
    const p = 'shell:AppsFolder' + String.fromCharCode(92) + u.id;
    // jogos do app Xbox / Game Pass ficam na pasta XboxGames; os outros são reconhecidos pelo nome ou pela pasta
    const g2 = !WORK_NAME.test(u.name) && (GAME_NAME.test(u.name) || /[\\/]xboxgames[\\/]/i.test(u.loc) || /microsoft\.minecraftuwp/i.test(u.id) || (u.loc && !/windowsapps/i.test(u.loc) && looksLikeGame(path.join(u.loc, 'x.exe')))) && !/launcher/i.test(u.name);
    (g2 ? games : apps).push({ id: 'uwp:' + u.id.split('_')[0], name: u.name, kind: g2 ? 'game' : 'app', launch: { type: 'aumid', value: p }, iconPath: p, target: p });
  }
  for (const it of [...games, ...apps]) if (String(it.id).startsWith('uwp:')) { const u = storeApps.find(x => 'uwp:' + x.id.split('_')[0] === it.id); const lg = u && storeLogo(u.loc); if (lg) { try { it.bigIcon = 'data:image/png;base64,' + fs.readFileSync(lg).toString('base64'); } catch (e) {} } }
  const sInfo = storeApps.length ? await shortcutInfo(storeApps.map(u => 'shell:AppsFolder' + String.fromCharCode(92) + u.id)) : {};
  Object.assign(info, sInfo);
  // Minecraft Java: não tem atalho próprio, é jogado de dentro do Minecraft Launcher
  try {
    const mc = path.join(process.env.APPDATA || '', '.minecraft');
    const vers = fs.existsSync(path.join(mc, 'versions')) ? fs.readdirSync(path.join(mc, 'versions')).filter(v => fs.existsSync(path.join(mc, 'versions', v, v + '.jar'))) : [];
    const launcher = apps.find(a => /minecraft launcher/i.test(a.name));
    if (vers.length && launcher && !games.some(g => /java/i.test(g.name) && /minecraft/i.test(g.name))) {
      games.push({ id: 'mcjava', name: 'Minecraft: Java Edition', kind: 'game', launch: launcher.launch, iconPath: launcher.iconPath, target: launcher.target, bigIcon: launcher.bigIcon, viaLauncher: true });
    }
  } catch (e) {}
  // rede de segurança: jogos registrados no Windows que ficaram sem atalho (instalados por qualquer launcher)
  try {
    const reg = await uninstallEntries();
    const have = new Set([...games, ...apps].map(x => norm(x.name)));
    const haveT = new Set([...games, ...apps].map(x => String(x.target || '').toLowerCase()).filter(Boolean));
    for (const e of reg) {
      const exe = (String(e.DisplayIcon || '').match(/^"?([a-z]:[^",]+?\.exe)/i) || [])[1];
      if (!exe || haveT.has(exe.toLowerCase()) || have.has(norm(e.DisplayName))) continue;
      if (/(uninstall|unins|setup|launcher|redist|runtime|driver|update|helper|service)/i.test(exe + ' ' + e.DisplayName)) continue;
      if (!fs.existsSync(exe) || !(looksLikeGame(exe) || GAME_NAME.test(e.DisplayName))) continue;
      if (similar(norm(e.DisplayName))) continue;
      have.add(norm(e.DisplayName)); haveT.add(exe.toLowerCase());
      games.push({ id: 'reg:' + norm(e.DisplayName), name: String(e.DisplayName).replace(/\s+\(.*?\)$/, ''), kind: 'game', launch: { type: 'path', value: exe }, iconPath: exe, target: exe });
    }
    const extra = games.filter(g => String(g.id).startsWith('reg:')).map(g => g.iconPath);
    if (extra.length) Object.assign(info, await shortcutInfo(extra));
  } catch (e) {}
  await steamArtFor(games.filter(g => !g.art && !g.emu && !String(g.id).startsWith('steam:'))); // jogo de emulador usa a capa do pacote, nao arte de outro jogo da Steam
  const byName = (a, b) => a.name.localeCompare(b.name, 'pt');
  games.sort(byName); apps.sort(byName);
  const all = [...fixedItems(), ...games, ...apps];
  for (const i of all) if (!i.art && i.iconPath) i.icon = i.bigIcon || (info[i.iconPath] && info[i.iconPath].i) || null;
  log(`procura: ${games.length} jogos, ${apps.length} apps`);
  const fixed = all.slice(0, 2);
  return { games, apps: [...fixed, ...apps], fixed };
}

// ---------- Ícones grandes (256px) por um ajudante separado ----------
const ICON_PS = `
param([string]$inp, [string]$out)
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.IO; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class JIcon {
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItemImageFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr phbm); }
  [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx; public int cy; }
  [StructLayout(LayoutKind.Sequential)] struct BMIH { public int biSize, biWidth, biHeight; public short biPlanes, biBitCount; public int biCompression, biSizeImage, biXPels, biYPels, biClrUsed, biClrImportant; }
  [DllImport("shell32.dll", CharSet=CharSet.Unicode)] static extern int SHCreateItemFromParsingName(string p, IntPtr b, ref Guid r, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory o);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
  [DllImport("gdi32.dll")] static extern int GetDIBits(IntPtr dc, IntPtr bm, uint s, uint n, byte[] bits, ref BMIH bi, uint u);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
  public static string Get(string path, int size) {
    Guid g = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"); IShellItemImageFactory f;
    if (SHCreateItemFromParsingName(path, IntPtr.Zero, ref g, out f) != 0 || f == null) return null;
    SIZE s; s.cx = size; s.cy = size; IntPtr hb;
    if (f.GetImage(s, 0x4, out hb) != 0) return null;
    try {
      IntPtr dc = GetDC(IntPtr.Zero);
      BMIH bi = new BMIH(); bi.biSize = Marshal.SizeOf(typeof(BMIH));
      GetDIBits(dc, hb, 0, 0, null, ref bi, 0);
      int w = bi.biWidth, h = Math.Abs(bi.biHeight);
      bi = new BMIH(); bi.biSize = Marshal.SizeOf(typeof(BMIH)); bi.biWidth = w; bi.biHeight = -h; bi.biPlanes = 1; bi.biBitCount = 32;
      byte[] px = new byte[w * h * 4];
      GetDIBits(dc, hb, 0, (uint)h, px, ref bi, 0); ReleaseDC(IntPtr.Zero, dc);
      bool any = false; for (int i = 3; i < px.Length; i += 4) if (px[i] != 0) { any = true; break; }
      for (int i = 0; i < px.Length; i += 4) {
        int a = px[i + 3];
        if (!any) { px[i + 3] = 255; continue; }
        if (a > 0 && a < 255) { px[i] = (byte)Math.Min(255, px[i] * 255 / a); px[i+1] = (byte)Math.Min(255, px[i+1] * 255 / a); px[i+2] = (byte)Math.Min(255, px[i+2] * 255 / a); }
      }
      using (Bitmap bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
        BitmapData d = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        Marshal.Copy(px, 0, d.Scan0, px.Length); bmp.UnlockBits(d);
        using (MemoryStream ms = new MemoryStream()) { bmp.Save(ms, ImageFormat.Png); return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray()); }
      }
    } finally { DeleteObject(hb); }
  }
}
'@
$sh = New-Object -ComObject WScript.Shell
$list = Get-Content -Raw -Encoding UTF8 $inp | ConvertFrom-Json
$res = @{}
foreach ($p in $list) {
  try {
    $t = $p; $target = $p
    if ($p -like '*.lnk') {
      $l = $sh.CreateShortcut($p); $target = $l.TargetPath; $ic = ($l.IconLocation -split ',')[0]
      if ($ic -and (Test-Path $ic) -and ($ic -notlike '*.ico')) { $t = $ic } elseif ($l.TargetPath -and (Test-Path $l.TargetPath)) { $t = $l.TargetPath } elseif ($ic -and (Test-Path $ic)) { $t = $ic }
    } elseif ($p -like '*.url') {
      $m = Select-String -Path $p -Pattern '^IconFile=(.+)$' | Select-Object -First 1
      if ($m) { $f = $m.Matches[0].Groups[1].Value.Trim(); if (Test-Path $f) { $t = $f } }
    }
    $img = $null
    try { $img = [JIcon]::Get($t, 256) } catch {}
    if (-not $img) {
      $i = [System.Drawing.Icon]::ExtractAssociatedIcon($t)
      if ($i) { $ms = New-Object System.IO.MemoryStream; $i.ToBitmap().Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $img = 'data:image/png;base64,' + [Convert]::ToBase64String($ms.ToArray()) }
    }
    $res[$p] = @{ t = [string]$target; i = $img }
  } catch {}
}
$res | ConvertTo-Json -Compress | Set-Content -Encoding UTF8 $out
`;

function runIconHelper(paths) {
  return new Promise(resolve => {
    if (!paths.length) return resolve({});
    try {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'starkos-'));
      const ps1 = path.join(dir, 'icones.ps1'), inp = path.join(dir, 'lista.json'), out = path.join(dir, 'icones.json');
      fs.writeFileSync(ps1, '\ufeff' + ICON_PS, 'utf8');
      fs.writeFileSync(inp, JSON.stringify(paths), 'utf8');
      execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps1, inp, out],
        { timeout: 90000, windowsHide: true }, () => {
          let r = {};
          try { r = JSON.parse(fs.readFileSync(out, 'utf8').replace(/^\ufeff/, '')) || {}; } catch (e) { log('ícones: não deu pra ler'); }
          try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
          resolve(r);
        });
    } catch (e) { log('ícones: ' + e); resolve({}); }
  });
}

async function shortcutInfo(paths) {
  const cache = readJson(iconFile(), {});
  const need = [...new Set(paths.filter(p => p && !cache[p]))];
  if (need.length) {
    const got = await runIconHelper(need);
    for (const k in got) cache[k] = got[k] || {};
    writeJson(iconFile(), cache);
  }
  return cache;
}

// ===================== Comunicação com a tela =====================
// Configuracao: a tela salva a cada mexida (fixar, volume, ordem dos tiles...). Em vez de escrever
// o arquivo toda vez, guarda em memoria e grava 500 ms depois da ultima mexida (no maximo 3 s).
// flushCfg() grava na hora: saida, troca de perfil e instalacao de atualizacao chamam ele.
let cfgCache = null, cfgTimer = null, cfgDirtySince = 0;
function cfgRead() {
  const f = cfgFile();
  if (cfgCache && cfgCache.file === f) return cfgCache.data;
  const data = readJson(f, null);
  cfgCache = { file: f, data };
  return data;
}
function flushCfg() {
  clearTimeout(cfgTimer); cfgTimer = null; cfgDirtySince = 0;
  if (cfgCache && cfgCache.dirty) { writeJson(cfgCache.file, cfgCache.data); cfgCache.dirty = false; }
}
function cfgWrite(c) {
  cfgCache = { file: cfgFile(), data: c, dirty: true };
  if (!cfgDirtySince) cfgDirtySince = Date.now();
  clearTimeout(cfgTimer);
  cfgTimer = setTimeout(flushCfg, Math.max(0, Math.min(500, cfgDirtySince + 3000 - Date.now())));
}
ipcMain.handle('config:get', () => cfgRead());
ipcMain.handle('config:set', (e, c) => {
  cfgWrite(c);
  if (c && c.silenciarJogoFundo === false) { sendCmd('gamemute|off'); if (appWin && !appWin.isDestroyed()) appWin.webContents.setAudioMuted(false); }
  return true;
});
let libT = null;
// Abertura cache primeiro: a ultima lista de jogos/apps fica salva no PC. A tela inicial abre com
// ela na hora e a procura de verdade roda em segundo plano; se algo mudou, avisa a tela (lib-changed)
// e ela pede a lista de novo, ja atualizada. Sem cache nenhum (primeira vez), espera a procura.
const scanCacheFile = () => path.join(ud(), 'biblioteca-cache.json');
let scanCache = null, scanPromise = null;
function scanSig(d) {
  try { return [...(d.games || []), ...(d.apps || [])].map(x => [x.id, x.name, x.kind, x.art || '', x.icon ? 1 : 0, (x.launch && x.launch.value) || ''].join(':')).join('|'); } catch (e) { return ''; }
}
function scanCached() {
  if (!scanCache) { const c = readJson(scanCacheFile(), null); if (c && c.data && Array.isArray(c.data.games)) scanCache = c; }
  return scanCache;
}
function scanFresh() {
  if (scanPromise) return scanPromise;
  scanPromise = (async () => {
    try {
      const data = await scanAll();
      const antes = scanCache ? scanSig(scanCache.data) : null;
      scanCache = { at: Date.now(), data };
      try { fs.writeFile(scanCacheFile(), JSON.stringify(scanCache), () => {}); } catch (e) {}
      return { data, changed: antes !== scanSig(data) };
    } finally { scanPromise = null; }
  })();
  return scanPromise;
}
function scanInBackground() {
  if (scanPromise) return;
  scanFresh().then(r => {
    if (r.changed && win && !win.isDestroyed()) { win.webContents.send('lib-changed'); win.webContents.send('scan:done', Object.assign({ cached: false, cachedAt: scanCache.at }, r.data)); }
  }).catch(e => log('procura em segundo plano: ' + e));
}
// apps instalados pela Microsoft Store não criam atalho: confere de vez em quando se apareceu algum novo
let storeSig = null;
setInterval(async () => {
  if (!win || quitting || windowsMode) return;
  if (helperGame && !win.isFocused()) return; // jogando: nao gasta CPU com isso, confere quando voltar pra tela inicial
  // conferência leve (só a lista de nomes): a procura completa só roda se mudou alguma coisa
  const sig = await new Promise(r => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', 'Get-StartApps | ForEach-Object { $_.AppID }'], { windowsHide: true, timeout: 20000, maxBuffer: 5e6 }, (e, so) => r(String(so || '').split(/\r?\n/).filter(x => x.includes('!')).sort().join('|'))));
  if (storeSig !== null && sig && sig !== storeSig) { storeCache = null; libChanged(); }
  if (sig) storeSig = sig;
}, 45000);
// a procura de jogos e apps é pesada: no máximo uma a cada 20 segundos, mesmo que muita coisa mude junto
let libLast = 0, libWait = null;
function libChanged() {
  if (libWait) return;
  const wait = Math.max(1500, 8000 - (Date.now() - libLast)); // coisa nova aparece rápido na tela inicial
  libWait = setTimeout(() => {
    libWait = null; libLast = Date.now();
    if (!scanCached()) { if (win) win.webContents.send('lib-changed'); return; }
    scanFresh().then(r => { if (r.changed && win && !win.isDestroyed()) { win.webContents.send('lib-changed'); win.webContents.send('scan:done', Object.assign({ cached: false, cachedAt: scanCache.at }, r.data)); } })
      .catch(e => log('procura em segundo plano: ' + e));
  }, wait);
}
function watchLib() {
  const env = process.env;
  const dirs = [path.join(env.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs'), path.join(env.APPDATA || '', 'Microsoft\\Windows\\Start Menu\\Programs'), app.getPath('desktop'), path.join(env.PUBLIC || 'C:\\Users\\Public', 'Desktop'), path.join(env.ProgramData || 'C:\\ProgramData', 'Epic\\EpicGamesLauncher\\Data\\Manifests'), 'C:\\XboxGames', 'D:\\XboxGames', path.join(env.APPDATA || '', '.minecraft', 'versions'), pastaJogosStark(), ...steamLibs]; // jogo de emulador organizado aparece na tela inicial sem reiniciar
  for (const d of dirs) {
    try {
      const w = fs.watch(d, { recursive: !/steamapps$/i.test(d) }, (ev, file) => {
        if (/steamapps$/i.test(d) && !/^appmanifest_/i.test(String(file))) return;
        if (/^(desktop\.ini|.*\.tmp)$/i.test(path.basename(String(file || '')))) return;
        if (/(^|[\\/])(backups|saves|bios)([\\/]|$)/i.test(String(file || ''))) return; // backup/save escrevendo não é jogo novo
        if (/cache|\.bak-|capa-frente/i.test(String(file || ''))) return;
        libChanged();
      });
      // pasta sem permissao some/EPERM: sem tratador, o erro do watcher virava
      // "Erro interno do StarkOS" na tela (registro 2026-12-16). So registra.
      w.on('error', e => log('vigiar pasta ' + d + ': ' + e.message));
    } catch (e) {}
  }
}
ipcMain.handle('scan', async (e, opts) => {
  try {
    const c = scanCached();
    if (opts && opts.force) { const r = await scanFresh(); return Object.assign({ cached: false, cachedAt: scanCache.at }, r.data); }
    if (c) {
      if (Date.now() - c.at > 15000) scanInBackground(); // lista salva na hora, procura nova atras
      return Object.assign({ cached: true, cachedAt: c.at }, c.data);
    }
    const r = await scanFresh(); // primeira vez, sem nada salvo: espera a procura
    return Object.assign({ cached: false, cachedAt: scanCache.at }, r.data);
  } catch (e) { log('procura: ' + e); const c = scanCached(); return c ? Object.assign({ cached: true, cachedAt: c.at }, c.data) : { games: [], apps: [], fixed: [] }; }
});
ipcMain.handle('version', () => app.getVersion());

// Arquivos: quando o StarkOS abre no lugar do Windows, o Explorer ainda não está rodando.
// Aí o primeiro clique só ligava a "área de trabalho" escondida e a janela não abria. Agora ele
// liga o Explorer primeiro (escondido atrás do StarkOS), espera ficar pronto e abre a janela de uma vez.
async function openExplorer() {
  const exe = path.join(process.env.windir || 'C:\\Windows', 'explorer.exe');
  if (!(await explorerRunning())) {
    spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 20 && !(await explorerRunning()); i++) await new Promise(r => setTimeout(r, 500));
    await new Promise(r => setTimeout(r, 2500));
    sendCmd('launch|app');
  }
  spawn(exe, ['shell:MyComputerFolder'], { detached: true, stdio: 'ignore' }).unref();
}
// antes de abrir: fecha as partes do programa que ficaram rodando escondidas, sem janela nenhuma
// (senão alguns programas dizem "já está em execução" e não abrem)
function clearGhosts(o) {
  const q = x => "'" + String(x).replace(/'/g, "''") + "'";
  let dir;
  if (o.family) dir = `$p = Get-AppxPackage | Where-Object { $_.PackageFamilyName -eq ${q(o.family)} } | Select-Object -First 1; if (-not $p) { exit }; $d = $p.InstallLocation`;
  else {
    const d = String(o.dir || '');
    if (d.length < 8 || /\\windows(\\|$)/i.test(d) || /\\(steam|microsoft\\edge)(\\|$)/i.test(d)) return Promise.resolve();
    dir = `$d = ${q(d)}`;
  }
  const cmd = `${dir}; $ps = @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($d, 'OrdinalIgnoreCase') }); if ($ps.Count -gt 0 -and -not ($ps | Where-Object { $_.MainWindowHandle -ne 0 })) { $ps | Stop-Process -Force -ErrorAction SilentlyContinue; 'FECHOU ' + $ps.Count }`;
  return new Promise(r => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', cmd], { windowsHide: true, timeout: 15000 }, (e, so) => {
    if (/FECHOU/.test(String(so))) log('fechei partes escondidas que ficaram rodando: ' + String(so).trim());
    r();
  }));
}
// abre um app da Microsoft Store pelo próprio Windows (o jeito que a Microsoft recomenda; funciona sem a área de trabalho)
function activateStoreApp(aumid) {
  const cs = "$t=@'\nusing System; using System.Runtime.InteropServices;\n[ComImport, Guid(\"2e941141-7f97-4756-ba1d-9decde894a3d\"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IStarkAAM { [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string id, [MarshalAs(UnmanagedType.LPWStr)] string args, int opts, out uint pid); }\n[ComImport, Guid(\"45BA127D-10A8-46EA-8AB7-56EA9078943C\")] public class StarkAAM {}\npublic static class StarkAct { public static string Go(string id) { uint p; int hr = ((IStarkAAM)new StarkAAM()).ActivateApplication(id, null, 0, out p); return hr == 0 ? \"OK \" + p : \"ERR \" + hr; } }\n'@; Add-Type -TypeDefinition $t; [StarkAct]::Go([Console]::In.ReadToEnd().Trim())";
  return new Promise(r => {
    const c = execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', cs], { windowsHide: true, timeout: 30000 }, (e, so) => {
      const ok = /^OK/m.test(String(so || ''));
      const pid = +((String(so || '').match(/^OK (\d+)/m) || [])[1] || 0);
      if (pid) for (const t of [800, 2000, 4000, 7000, 11000]) setTimeout(() => { if (!(win && win.isFocused()) && !(overlay && overlay.isVisible())) return; sendCmd('frontpid|' + pid); }, t);
      if (!ok) log('app da Store não abriu (' + aumid + '): ' + String(so || (e && e.message) || '').trim().slice(0, 150));
      r(ok);
    });
    c.stdin.end(aumid);
  });
}
// se o Windows perguntar "Deseja permitir...?" logo depois de abrir, da próxima vez o jogo já abre pela permissão do StarkOS
function watchConsent(item) {
  let n = 0;
  const t = setInterval(() => {
    if (++n > 30) return clearInterval(t);
    exec('tasklist /FI "IMAGENAME eq consent.exe" /NH', { windowsHide: true }, (e, so) => {
      if (!/consent\.exe/i.test(String(so))) return;
      clearInterval(t);
      const f = path.join(ud(), 'jogos-admin.json'), j = readJson(f, {});
      if (!j[item.id]) { j[item.id] = true; writeJson(f, j); log('o Windows pediu permissão pra abrir ' + item.name + ': da próxima vez abre sem perguntar'); }
    });
  }, 2000);
}
// o programa pede permissão de administrador? (está escrito dentro do próprio .exe)
const adminCache = {};
function needsAdmin(exe) {
  if (exe in adminCache) return adminCache[exe];
  let r = false;
  try {
    const fd = fs.openSync(exe, 'r'), size = fs.fstatSync(fd).size, chunk = 4 * 1048576, b = Buffer.alloc(chunk + 64);
    const want = [Buffer.from('requireAdministrator'), Buffer.from('highestAvailable')];
    // o pedido fica no fim do arquivo (nos recursos), então lê de trás pra frente até 64 MB
    for (let end = size, read = 0; end > 0 && read < 64 * 1048576 && !r; end -= chunk, read += chunk) {
      const start = Math.max(0, end - chunk - 64), n = fs.readSync(fd, b, 0, end - start, start);
      const part = b.subarray(0, n);
      if (want.some(w => part.includes(w))) r = true;
    }
    fs.closeSync(fd);
  } catch (e) {}
  adminCache[exe] = r; return r;
}
// informações do controle (bateria, com fio ou sem fio) pra tela do controle
let lastBat = '', batWaiters = [];
ipcMain.handle('pad:info', () => new Promise(r => { batWaiters.push(r); sendCmd('bat|get'); setTimeout(() => { const i = batWaiters.indexOf(r); if (i >= 0) { batWaiters.splice(i, 1); r(lastBat || 'BAT|none'); } }, 2500); }));
let zoomMult = 1.05, fitZoomFn = null;
ipcMain.handle('zoom:set', (e, m) => { zoomMult = Math.max(0.8, Math.min(1.4, +m || 1.05)); if (fitZoomFn) fitZoomFn(); });
// capa larga da Steam pelo nome do jogo (pra jogos de fora da Steam que também existem lá)
ipcMain.handle('art:byName', async (e, name) => {
  const g = { name: String(name || ''), id: 'x' };
  try { await steamArtFor([g]); } catch (er) {}
  return g.art2 || g.art || null;
});
ipcMain.handle('launch', async (e, item) => {
  if (item && item.id) kindById[item.id] = item.kind;
  let qrEntry = null;
  try {
    pendingLaunch = { id: item.id, name: item.name, kind: item.kind, at: Date.now() };
    if (item.kind === 'game' && !(item.launch && item.launch.type === 'webapp')) {
      qrPrunePending();
      if (qrFind(item.id) || openGames.length >= QR_MAX) await qrVerify(); // lista velha nao pode bloquear nem fechar jogo errado
      const jaAberto = qrFind(item.id);
      if (jaAberto) { log('Quick Resume: ' + item.name + ' ja estava aberto, trazendo pra frente'); qrBringFront(jaAberto); return ''; }
      while (openGames.length >= QR_MAX) {
        const antigo = openGames[0];
        if (await qrClose(antigo)) notice('Um jogo foi fechado', antigo.name + ' foi fechado pra abrir espaço pro ' + item.name + '. Dá pra abrir ele de novo quando quiser.');
        else { log('Quick Resume: nao consegui fechar ' + antigo.name + ' com seguranca; abrindo ' + item.name + ' mesmo assim'); break; }
      }
      qrEntry = qrCreate(item); qrSend();
    }
    try { estrelas.launched(item); } catch (e) {}
    if (item.kind === 'game' && jogoPref(item.id).cursor === true && !gameMouse) {
      gameMouse = true; sendCmd('gamemouse|on');
      if (win && !win.isDestroyed()) win.webContents.send('cursor-mode', true);
      log('perfil do jogo: Cursor ligado ao abrir ' + item.name + ' (preferência do jogador)');
    }
    muteBackgroundGames(0); // outro jogo/app abrindo: o de tras silencia (streaming nao)
    sendCmd('launch|' + (item.kind === 'game' ? 'game' : 'app'));
    const l = item.launch || {};
    if (l.type === 'webapp') { openWebApp(l.value); return ''; }
    if (l.type === 'rom') { const r = abrirRomTile(item); if (r) qrLaunchFailed(qrEntry); return r; } // tile de emulador: direto em tela cheia
    if (item.id === 'explorer') { await openExplorer(); return ''; }
    if (l.type === 'aumid') { // app da Microsoft Store: abre direto pelo Windows (sem depender da área de trabalho)
      const aumid = String(l.value).split(String.fromCharCode(92)).pop();
      await clearGhosts({ family: aumid.split('!')[0] });
      if (await activateStoreApp(aumid)) return '';
      // plano B: liga a área de trabalho escondida e abre por ela
      if (!(await explorerRunning())) { spawn(path.join(process.env.windir || 'C:' + String.fromCharCode(92) + 'Windows', 'explorer.exe'), [], { detached: true, stdio: 'ignore' }).unref(); for (let i = 0; i < 20 && !(await explorerRunning()); i++) await new Promise(r => setTimeout(r, 500)); await new Promise(r => setTimeout(r, 2000)); }
      if (await activateStoreApp(aumid)) return '';
      qrLaunchFailed(qrEntry); return 'Não deu pra abrir esse app';
    }
    if (l.type === 'uri') await shell.openExternal(l.value);
    else {
      // programa que pede "Deseja permitir...?": abre pela permissão do StarkOS (aquela tela não aceita o controle)
      const exe = item.target || (/\.exe$/i.test(l.value) ? l.value : '');
      if (exe && !(gameInfo().game && gameInfo().id === item.id)) await clearGhosts({ dir: path.dirname(exe) });
      const askedBefore = readJson(path.join(ud(), 'jogos-admin.json'), {})[item.id];
      if ((askedBefore || (exe && needsAdmin(exe))) && await adminReady()) {
        const q = x => "'" + String(x).replace(/'/g, "''") + "'";
        const id = await adminRun(PS_EXE(), '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand ' + Buffer.from('Start-Process -FilePath ' + q(l.value), 'utf16le').toString('base64'));
        if (id) { log('abrindo como administrador (sem a pergunta do Windows): ' + item.name); return ''; }
      }
      const r = await shell.openPath(l.value); if (r) { qrLaunchFailed(qrEntry); return r; }
      watchConsent(item);
    }
    return '';
  } catch (err) { qrLaunchFailed(qrEntry); return String(err); }
});

ipcMain.handle('power', (e, what) => {
  if (consoleApi) consoleApi.markIntentional(what); // vigia não reabre em saída intencional
  if (what === 'desligar' || what === 'reiniciar') { if (hidApi) hidApi.cloakOffNow(what); sendCmd('poweroff'); setTimeout(() => exec(what === 'desligar' ? 'shutdown /s /t 0' : 'shutdown /r /t 0', { windowsHide: true }), 400); }
  else if (what === 'reiniciar-starkos') {
    if (hidApi) hidApi.cloakOffNow('reiniciar o StarkOS');
    if (consoleApi) consoleApi.markIntentional('reiniciar-starkos');
    flushCfg(); quitting = true;
    showCover({ stage: 'reiniciando', title: 'Reiniciando o StarkOS', info: 'Um instante: já volta para a tela inicial.', warn: 'Não desligue o PC.', percent: -1 });
    waitCoverReady(2500).then(() => { app.relaunch(); app.exit(0); });
  }
  else if (what === 'windows') { if (hidApi) hidApi.cloakOffNow('voltar ao Windows'); windowsMode = true; setMode('windows'); startWindows(); updateCursorWin(); win.minimize(); }
  else if (what === 'sair') { if (hidApi) hidApi.cloakOffNow('fechar o StarkOS'); setMode('windows'); startWindows().then(() => setTimeout(() => app.quit(), 1500)); }
});
// Voltar ao Windows 10 normal: 'uma-vez' só sai agora; 'sempre' também desliga
// o StarkOS como tela inicial ao ligar. O caminho de volta é 'starkos'.
ipcMain.handle('console:windows', async (e, como) => {
  if (consoleApi) consoleApi.markIntentional('windows');
  if (como === 'starkos') { const c = cfgRead() || {}; c.autostart = true; cfgWrite(c); applyAuto(); goStark(); return 'starkos'; }
  if (como === 'sempre') { const c = cfgRead() || {}; c.autostart = false; cfgWrite(c); applyAuto(); }
  if (hidApi) hidApi.cloakOffNow('voltar ao Windows');
  windowsMode = true; setMode('windows'); await startWindows(); updateCursorWin(); if (win) win.minimize();
  log('voltou ao Windows 10 normal (' + (como === 'sempre' ? 'também ao ligar o PC' : 'só desta vez') + ')');
  return 'windows';
});
ipcMain.handle('show', () => goStark());
ipcMain.handle('hidhide:status', () => hidApi ? hidApi.status() : { available: false, ready: false, motivo: 'sem-hidhide', cloakOn: false, emergency: false, devices: 0, helperKind });
ipcMain.handle('hidhide:emergency', async () => hidApi ? hidApi.emergencia() : null);

ipcMain.handle('game:info', () => gameInfo());
// Quick Resume pra tela: lista dos jogos abertos (mesmo nome do evento 'games:open', que avisa quando muda)
ipcMain.handle('games:open', () => qrPublic());
ipcMain.handle('games:resume', async (e, id) => { const g = qrFind(id); if (!g) return false; if (!g.pid) await qrDiscoverPid(g); if (!g.pid) return false; qrBringFront(g); return true; });
ipcMain.handle('games:close', async (e, id) => {
  const g = qrFind(id); if (!g) return false;
  if (helperGame && +helperGame.pid === g.pid) { fecharJogoConfirmado(g, g.pid); helperGame = null; qrRemove(g); sendRunning(); return true; }
  return qrClose(g);
});
ipcMain.handle('game:resume', () => {
  const g = gameInfo();
  if (g.game) { sendCmd('homeprio|off'); if (g.web) { appWin.webContents.setAudioMuted(false); appWin.show(); appWin.focus(); } else { if (helperGame) unmuteGamePid(+helperGame.pid); sendCmd('resume'); } return true; }
  const aberto = [...openGames].reverse().find(x => x.pid); // o jogo da frente fechou, mas o outro continua aberto atras
  if (aberto) { qrBringFront(aberto); return true; }
  return false;
});
ipcMain.handle('game:close', async () => {
  const g = gameInfo();
  if (g.game) {
    if (g.web) appWin.close();
    else { const pidFechar = helperGame && +helperGame.pid; const gf = openGames.find(x => x.pids.includes(pidFechar)); fecharJogoConfirmado(gf, pidFechar); helperGame = null; if (gf) qrRemove(gf); }
    sendRunning(); return true;
  }
  const aberto = [...openGames].reverse().find(x => x.pid);
  return aberto ? qrClose(aberto) : false;
});

// ---------- Permissão de administrador (o jogador autorizou uma vez nos Ajustes) ----------
// Uma tarefa do Windows com permissão de administrador roda os instaladores/desinstaladores
// que o StarkOS pede, sem o aviso "Deseja permitir...". O jogador liga e desliga isso nos Ajustes.
const ADMIN_TASK = 'StarkOS-Admin';
const adminDir = () => path.join(ud(), 'admin');
const ADMIN_PS = `
# 1.40.10: despachante NAO espera cada pedido. Antes ele processava um por
# um com WaitForExit: o ajudante (longa duracao) ocupava a fila e os pedidos
# do HidHide nunca executavam. Agora cada pedido roda em processo proprio.
$dir = $args[0]
function Run-Job($f) {
  $j = Get-Content -Raw -Encoding UTF8 $f | ConvertFrom-Json
  Remove-Item $f -Force -ErrorAction SilentlyContinue
  if ($j.kill) { Stop-Process -Id $j.kill -Force -ErrorAction SilentlyContinue; return }
  if ($j.exe -notin @('winget', 'msiexec.exe') -and -not (Test-Path $j.exe)) {
    Set-Content -Path (Join-Path $dir ($j.id + '.done')) -Value 1; return
  }
  $out = Join-Path $dir ($j.id + '.log')
  try {
    # .NET direto: Start-Process com Redirect devolve ExitCode vazio
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $j.exe; $psi.Arguments = [string]$j.args
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $p = [System.Diagnostics.Process]::Start($psi)
    Set-Content -Path (Join-Path $dir ($j.id + '.pid')) -Value $p.Id
    $tOut = $p.StandardOutput.ReadToEndAsync(); $tErr = $p.StandardError.ReadToEndAsync()
    $p.WaitForExit()
    Set-Content -Path $out -Value $tOut.Result -Encoding UTF8
    Set-Content -Path (Join-Path $dir ($j.id + '.err')) -Value $tErr.Result -Encoding UTF8
    Set-Content -Path (Join-Path $dir ($j.id + '.done')) -Value $p.ExitCode
  } catch { Set-Content -Path (Join-Path $dir ($j.id + '.done')) -Value 1 }
}
if ($args[1]) { Run-Job $args[1]; exit 0 }
foreach ($f in Get-ChildItem -Path $dir -Filter 'job-*.json' -ErrorAction SilentlyContinue) {
  # CreateNoWindow de verdade: Start-Process -WindowStyle Hidden ainda
  # piscava o console azul na tela
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = 'powershell.exe'
  $psi.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $PSCommandPath + '" "' + $dir + '" "' + $f.FullName + '"'
  $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
  [System.Diagnostics.Process]::Start($psi) | Out-Null
}
`;
const adminVbsPath = () => path.join(adminDir(), 'admin.vbs');
const wscriptExe = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe');
const powershellExe = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
// A ação da tarefa NÃO pode ser powershell.exe direto: mesmo com
// -WindowStyle Hidden, o Agendador cria o console e ele pisca azul na tela
// (e o ajudante ainda adotava a janela como jogo). Quem chama é o
// wscript.exe (sem console), que roda o PowerShell com janela 0 (oculta,
// sem criar console visível) e devolve o código de saída dele.
function adminVbsText(ps1) {
  const dq = x => '""' + String(x).replace(/"/g, '') + '""'; // dentro de string VBScript, aspas dobram; caminho do Windows não tem aspas
  const cmd = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ' + dq(ps1) + ' ' + dq(adminDir());
  return [
    "' StarkOS: chama o despachante de administrador sem piscar janela de console",
    'Option Explicit',
    'Dim sh, cmd, rc',
    'Set sh = CreateObject("WScript.Shell")',
    'cmd = "' + cmd + '"',
    'rc = sh.Run(cmd, 0, True)',
    'WScript.Quit rc',
    ''
  ].join('\r\n');
}
function ensureAdminScript() {
  // atualiza o admin.ps1/admin.vbs em instalacoes existentes sem desligar/religar a opcao
  try {
    fs.mkdirSync(adminDir(), { recursive: true });
    const ps1 = path.join(adminDir(), 'admin.ps1');
    const want = '\ufeff' + ADMIN_PS;
    let cur = null; try { cur = fs.readFileSync(ps1, 'utf8'); } catch (e) {}
    if (cur !== want) fs.writeFileSync(ps1, want, 'utf8');
    const vbs = adminVbsPath(), wantVbs = adminVbsText(ps1);
    let curVbs = null; try { curVbs = fs.readFileSync(vbs, 'utf8'); } catch (e) {}
    if (curVbs !== wantVbs) fs.writeFileSync(vbs, wantVbs, 'utf8');
    return ps1;
  } catch (e) { return path.join(adminDir(), 'admin.ps1'); }
}
// script que (re)registra a tarefa já com a ação wscript; usado no ligar a
// opção (com UAC) e na migração automática (pelo job elevado da tarefa atual)
function adminRegisterPs() {
  ensureAdminScript();
  const q = x => "'" + String(x).replace(/'/g, "''") + "'";
  return `$a = New-ScheduledTaskAction -Execute ${q(wscriptExe())} -Argument ${q('//B //Nologo "' + adminVbsPath() + '"')}; $p = New-ScheduledTaskPrincipal -UserId ${q(os.userInfo().username)} -LogonType Interactive -RunLevel Highest; $s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances Queue -ExecutionTimeLimit (New-TimeSpan -Hours 6); Register-ScheduledTask -TaskName '${ADMIN_TASK}' -Action $a -Principal $p -Settings $s -Force`;
}
function adminTaskAction() {
  // { exists, command }: command = executável da ação atual (null se o XML
  // não deu pra ler sem elevação; exists vem da consulta simples)
  return new Promise(res => {
    execFile('schtasks.exe', ['/query', '/tn', ADMIN_TASK, '/xml'], { windowsHide: true, timeout: 8000, input: '' }, async (e, so) => {
      const m = String(so || '').match(/<Command>([^<]+)<\/Command>/i);
      if (!e && m) return res({ exists: true, command: m[1].trim() });
      res({ exists: await adminReady(), command: null });
    });
  });
}
let adminMigracao = null;
// Migração automática, sem religar a opção e sem criar tarefa que não existe:
// tarefa antiga (ação powershell direto) vira ação wscript. Primeiro tenta
// schtasks /change sem elevação; se o Windows recusar (tarefa com RunLevel
// Highest), usa um job elevado da própria tarefa atual — um último flash —
// que re-registra a tarefa. Os outros pedidos de administrador esperam a
// migração (adminRun), então o flash não se repete a cada job.
function migrarTarefaAdmin() {
  if (adminMigracao) return adminMigracao;
  adminMigracao = (async () => {
    if (process.platform !== 'win32') return;
    ensureAdminScript();
    const marker = path.join(adminDir(), 'tarefa-wscript.ok');
    const { exists, command } = await adminTaskAction();
    if (!exists) { try { fs.unlinkSync(marker); } catch (e) {} return; } // opção desligada: não cria nada
    if (command && /wscript(\.exe)?"?$/i.test(command)) { try { fs.writeFileSync(marker, '1'); } catch (e) {} return; }
    if (!command && fs.existsSync(marker)) return; // XML ilegível, mas a migração já foi confirmada antes
    log('admin: migrando a tarefa ' + ADMIN_TASK + ' pra wscript (acabar com a janela azul do PowerShell)');
    const tr = '"' + wscriptExe() + '" //B //Nologo "' + adminVbsPath() + '"';
    const mudou = await new Promise(r => execFile('schtasks.exe', ['/change', '/tn', ADMIN_TASK, '/tr', tr], { windowsHide: true, timeout: 8000, input: '' }, e => r(!e)));
    if (mudou) {
      const v = await adminTaskAction();
      if (!v.command || /wscript/i.test(v.command)) { try { fs.writeFileSync(marker, '1'); } catch (e) {} log('admin: tarefa migrada pra wscript (schtasks /change, sem elevação)'); return; }
    }
    const enc = Buffer.from(adminRegisterPs(), 'utf16le').toString('base64');
    const r = await adminRunWait(powershellExe(), '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand ' + enc, 30000, { direto: true }).catch(() => null);
    if (r && r.ok) { try { fs.writeFileSync(marker, '1'); } catch (e) {} log('admin: tarefa migrada pra wscript (job elevado da tarefa antiga)'); }
    else log('admin: não consegui migrar a tarefa pra wscript agora: ' + ((r && r.err) || 'sem resposta'));
  })().catch(e => { try { log('admin: migração da tarefa falhou: ' + e.message); } catch (er) {} });
  return adminMigracao;
}
function adminReady() { return new Promise(r => exec(`schtasks /query /tn ${ADMIN_TASK}`, { windowsHide: true }, e => r(!e))); }
ipcMain.handle('admin:ready', () => adminReady());
ipcMain.handle('admin:setup', async () => {
  const enc = Buffer.from(adminRegisterPs(), 'utf16le').toString('base64');
  await new Promise(r => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-WindowStyle','Hidden','-EncodedCommand','${enc}'`], { windowsHide: true }, () => r()));
  bringToFront();
  const pronto = await adminReady();
  if (pronto) { try { fs.writeFileSync(path.join(adminDir(), 'tarefa-wscript.ok'), '1'); } catch (e) {} }
  if (pronto) { sendCmd('uacnormal'); if (hidApi) hidApi.ensure(); } // permissão dada: isolamento e tela de permissão clicável tentam de novo na hora
  return pronto;
});
ipcMain.handle('admin:remove', async () => {
  await new Promise(r => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', `Start-Process schtasks -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '/delete','/tn','${ADMIN_TASK}','/f'`], { windowsHide: true }, () => r()));
  try { fs.unlinkSync(path.join(adminDir(), 'tarefa-wscript.ok')); } catch (e) {}
  bringToFront();
  return adminReady();
});
let jobN = 0;
async function adminRun(exe, args, opts) {
  // espera a migração da tarefa (se estiver rolando) pra não piscar a janela
  // azul a cada job; o job da própria migração passa direto (opts.direto)
  if (adminMigracao && !(opts && opts.direto)) await Promise.race([adminMigracao, new Promise(r => setTimeout(r, 25000))]);
  if (!(await adminReady())) return null;
  ensureAdminScript();
  const id = 'j' + Date.now() + '-' + (jobN++);
  fs.writeFileSync(path.join(adminDir(), 'job-' + id + '.json'), JSON.stringify({ id, exe, args }));
  exec(`schtasks /run /tn ${ADMIN_TASK}`, { windowsHide: true });
  return id;
}
// roda como administrador e ESPERA o resultado (saída + código), pra quem
// precisa da resposta: isolamento do controle (HidHideCLI exige admin) e a
// tela de permissão clicável. Sem a tarefa ligada, devolve null.
async function adminRunWait(exe, args, timeout, opts) {
  const id = await adminRun(exe, args, opts);
  if (!id) return null;
  const limite = Date.now() + (timeout || 15000);
  while (Date.now() < limite) {
    const done = adminFile(id, '.done');
    if (done != null) {
      const out = adminFile(id, '.log') || '', err = adminFile(id, '.err') || adminFile(id, '.log.err') || ''; // .log.err = nome antigo, de despachante velho
      for (const ext of ['.done', '.log', '.err', '.log.err', '.pid']) { try { fs.unlinkSync(path.join(adminDir(), id + ext)); } catch (e) {} }
      return { ok: String(done).trim() === '0', out, err: err || (String(done).trim() === '0' ? '' : 'código ' + String(done).trim()) };
    }
    await new Promise(r => setTimeout(r, 120));
  }
  return { ok: false, out: '', err: 'a permissão de administrador demorou demais' };
}
function adminKill(pid) {
  const id = 'k' + Date.now();
  try { fs.writeFileSync(path.join(adminDir(), 'job-' + id + '.json'), JSON.stringify({ id, exe: 'winget', kill: pid })); exec(`schtasks /run /tn ${ADMIN_TASK}`, { windowsHide: true }); } catch (e) {}
}
// Permissões do Windows: o aviso "Deseja permitir..." fica numa tela protegida onde nenhum programa
// consegue clicar. O jogador pode escolher liberar automático (o Windows não pergunta mais).
const UAC_KEY = 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System';
ipcMain.handle('uac:get', async () => (await regQuery(UAC_KEY, 'ConsentPromptBehaviorAdmin')) === '0x0');
ipcMain.handle('uac:set', async (e, free) => {
  if (!(await adminReady())) return 'semadmin';
  const id = await adminRun('C:\\Windows\\System32\\reg.exe', `add "${UAC_KEY}" /v ConsentPromptBehaviorAdmin /t REG_DWORD /d ${free ? 0 : 5} /f`);
  for (let i = 0; i < 30 && id; i++) { await new Promise(r => setTimeout(r, 500)); if (adminFile(id, '.done') != null) break; }
  return 'ok';
});
function adminFile(id, ext) { try { return fs.readFileSync(path.join(adminDir(), id + ext), 'utf8'); } catch (e) { return null; } }

// ---------- Limpeza do PC: só arquivos temporários e restos que o Windows e os programas não usam mais ----------
const CLEAN_PS = String.raw`
param($mode, $part, $recycle)
$ErrorActionPreference = 'SilentlyContinue'
$old = (Get-Date).AddHours(-2)
function SizeOf($paths, $filter) { $t = 0; foreach ($p in $paths) { if (Test-Path $p) { $t += (Get-ChildItem -LiteralPath $p -Recurse -Force -File -Filter $filter -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum } }; [double]$t }
function Wipe($paths, $filter, $onlyOld) {
  foreach ($p in $paths) {
    if (-not (Test-Path $p)) { continue }
    Get-ChildItem -LiteralPath $p -Recurse -Force -File -Filter $filter -ErrorAction SilentlyContinue | Where-Object { -not $onlyOld -or $_.LastWriteTime -lt $old } | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue }
    Get-ChildItem -LiteralPath $p -Recurse -Force -Directory -ErrorAction SilentlyContinue | Sort-Object { $_.FullName.Length } -Descending | ForEach-Object { if (-not (Get-ChildItem -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue)) { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue } }
  }
}
$la = $env:LOCALAPPDATA; $win = $env:windir
if (-not $la -or -not $win -or -not $env:TEMP -or $env:TEMP.Length -lt 6) { Write-Output 'FREED 0'; exit 0 } # nunca limpa sem saber exatamente onde
$edgeOn = [bool](Get-Process msedge -ErrorAction SilentlyContinue); $chromeOn = [bool](Get-Process chrome -ErrorAction SilentlyContinue)
function BrowserCache($root) { $o = @(); foreach ($prof in (Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue)) { foreach ($c in 'Cache', 'Code Cache', 'GPUCache', 'Service Worker\CacheStorage') { $o += (Join-Path $prof.FullName $c) } }; $o }
$user = @(
  @{ k = 'temp'; name = 'Arquivos temporários'; p = @($env:TEMP); f = '*'; old = $true },
  @{ k = 'crash'; name = 'Relatórios de erro e travamentos'; p = @("$la\CrashDumps", "$la\Microsoft\Windows\WER"); f = '*'; old = $false },
  @{ k = 'thumbs'; name = 'Miniaturas antigas de fotos e vídeos'; p = @("$la\Microsoft\Windows\Explorer"); f = 'thumbcache_*.db'; old = $false }
)
if (-not $edgeOn) { $user += @{ k = 'edge'; name = 'Cache do navegador Edge'; p = (BrowserCache "$la\Microsoft\Edge\User Data"); f = '*'; old = $false } }
if (-not $chromeOn) { $user += @{ k = 'chrome'; name = 'Cache do Google Chrome'; p = (BrowserCache "$la\Google\Chrome\User Data"); f = '*'; old = $false } }
$adm = @(
  @{ k = 'wintemp'; name = 'Arquivos temporários do Windows'; p = @("$win\Temp"); f = '*'; old = $true },
  @{ k = 'wu'; name = 'Restos de atualizações do Windows'; p = @("$win\SoftwareDistribution\Download"); f = '*'; old = $true },
  @{ k = 'do'; name = 'Cache de entrega de atualizações'; p = @("$win\ServiceProfiles\NetworkService\AppData\Local\Microsoft\Windows\DeliveryOptimization\Cache"); f = '*'; old = $false },
  @{ k = 'werall'; name = 'Relatórios de erro do Windows'; p = @("$env:ProgramData\Microsoft\Windows\WER\ReportArchive", "$env:ProgramData\Microsoft\Windows\WER\ReportQueue", "$win\Minidump"); f = '*'; old = $false }
)
function Bin() { $t = 0; try { $sh = New-Object -ComObject Shell.Application; foreach ($i in $sh.Namespace(10).Items()) { $t += $i.Size } } catch {}; [double]$t }
if ($mode -eq 'scan') {
  $list = @()
  foreach ($c in ($user + $adm)) { $list += [pscustomobject]@{ k = $c.k; name = $c.name; bytes = (SizeOf $c.p $c.f) } }
  $list += [pscustomobject]@{ k = 'lixeira'; name = 'Lixeira'; bytes = (Bin) }
  [Console]::OutputEncoding = [Text.Encoding]::UTF8
  Write-Output (ConvertTo-Json @{ list = $list } -Depth 4 -Compress)
  exit 0
}
$set = if ($part -eq 'admin') { $adm } else { $user }
$before = 0; foreach ($c in $set) { $before += (SizeOf $c.p $c.f) }
if ($part -eq 'admin') {
  Stop-Service wuauserv -Force -ErrorAction SilentlyContinue
  try { Delete-DeliveryOptimizationCache -Force -ErrorAction SilentlyContinue } catch {}
}
foreach ($c in $set) { Wipe $c.p $c.f $c.old }
if ($part -eq 'admin') { Start-Service wuauserv -ErrorAction SilentlyContinue }
$after = 0; foreach ($c in $set) { $after += (SizeOf $c.p $c.f) }
$freed = [math]::Max(0, $before - $after)
if ($part -ne 'admin' -and $recycle -eq '1') { $b = Bin; Clear-RecycleBin -Force -ErrorAction SilentlyContinue; $freed += [math]::Max(0, $b - (Bin)) }
Write-Output ('FREED ' + [long]$freed)
exit 0
`;
function cleanPs1() {
  fs.mkdirSync(adminDir(), { recursive: true });
  const f = path.join(adminDir(), 'limpeza.ps1');
  fs.writeFileSync(f, '﻿' + CLEAN_PS, 'utf8');
  return f;
}
const PS_EXE = () => path.join(process.env.SystemRoot || 'C:' + String.fromCharCode(92) + 'Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
ipcMain.handle('clean:scan', () => new Promise(r => {
  execFile(PS_EXE(), ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', cleanPs1(), 'scan', 'x', '0'], { windowsHide: true, timeout: 240000, maxBuffer: 5e6 }, (e, so, se) => {
    try { const t = String(so || ''); r(JSON.parse(t.slice(t.indexOf('{')))); } catch (er) { log('limpeza: não deu pra procurar: ' + String(e && e.message || '').slice(0, 200) + ' ' + String(se || '').slice(0, 300)); r(null); }
  });
}));
ipcMain.handle('clean:run', async (e, recycle) => {
  const ps1 = cleanPs1();
  const freedOf = t => +((String(t || '').match(/FREED (\d+)/) || [])[1] || 0);
  const local = new Promise(r => execFile(PS_EXE(), ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', ps1, 'clean', 'user', recycle ? '1' : '0'], { windowsHide: true, timeout: 600000 }, (er, so) => r(freedOf(so))));
  let admin = 0, hasAdmin = await adminReady();
  if (hasAdmin) {
    const id = await adminRun(PS_EXE(), `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${ps1}" clean admin 0`);
    for (let i = 0; i < 600 && id; i++) { await new Promise(r => setTimeout(r, 1000)); if (adminFile(id, '.done') != null) break; }
    admin = id ? freedOf(adminFile(id, '.log')) : 0;
  }
  const freed = (await local) + admin;
  log('limpeza: liberou ' + Math.round(freed / 1048576) + ' MB');
  return { freed, admin: hasAdmin };
});
// ---------- Entrar sem senha ao ligar o PC (o Windows entra sozinho e abre o StarkOS) ----------
// A senha fica guardada no cofre protegido do Windows (o mesmo que o próprio Windows usa), nunca em texto aberto.
const AUTOLOGON_PS = String.raw`
param($mode, $user, $domain, $encFile)
$ErrorActionPreference = 'Continue'
$src = @'
using System; using System.Runtime.InteropServices;
public class StarkLsa {
  [StructLayout(LayoutKind.Sequential)] public struct US { public ushort Length; public ushort MaximumLength; public IntPtr Buffer; }
  [StructLayout(LayoutKind.Sequential)] public struct OA { public int Length; public IntPtr RootDirectory; public IntPtr ObjectName; public int Attributes; public IntPtr SecurityDescriptor; public IntPtr SecurityQualityOfService; }
  [DllImport("advapi32.dll")] static extern uint LsaOpenPolicy(IntPtr sys, ref OA oa, uint access, out IntPtr h);
  [DllImport("advapi32.dll")] static extern uint LsaStorePrivateData(IntPtr h, ref US key, IntPtr data);
  [DllImport("advapi32.dll")] static extern uint LsaClose(IntPtr h);
  [DllImport("advapi32.dll")] static extern uint LsaNtStatusToWinError(uint s);
  static US Str(string s) { US u = new US(); u.Buffer = Marshal.StringToHGlobalUni(s); u.Length = (ushort)(s.Length * 2); u.MaximumLength = (ushort)(s.Length * 2 + 2); return u; }
  public static uint Set(string pw) {
    OA oa = new OA(); oa.Length = Marshal.SizeOf(typeof(OA)); IntPtr h;
    uint r = LsaOpenPolicy(IntPtr.Zero, ref oa, 0x00000020, out h);
    if (r != 0) return LsaNtStatusToWinError(r);
    US key = Str("DefaultPassword"); IntPtr data = IntPtr.Zero;
    if (pw != null) { US d = Str(pw); data = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(US))); Marshal.StructureToPtr(d, data, false); }
    r = LsaStorePrivateData(h, ref key, data);
    LsaClose(h);
    return LsaNtStatusToWinError(r);
  }
}
'@
Add-Type -TypeDefinition $src
$wl = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
if ($mode -eq 'on') {
  Add-Type -AssemblyName System.Security
  $enc = [Convert]::FromBase64String((Get-Content -Raw $encFile).Trim())
  Remove-Item $encFile -Force
  $pw = [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($enc, $null, 'CurrentUser'))
  $r = [StarkLsa]::Set($pw)
  if ($r -ne 0) { exit 2 }
  Remove-ItemProperty -Path $wl -Name DefaultPassword -ErrorAction SilentlyContinue
  Set-ItemProperty -Path $wl -Name AutoAdminLogon -Value '1' -Type String
  Set-ItemProperty -Path $wl -Name DefaultUserName -Value $user -Type String
  Set-ItemProperty -Path $wl -Name DefaultDomainName -Value $domain -Type String
  Set-ItemProperty -Path $wl -Name LastUsedUsername -Value $user -Type String
  Remove-ItemProperty -Path $wl -Name AltDefaultUserName -ErrorAction SilentlyContinue
  Remove-ItemProperty -Path $wl -Name AltDefaultDomainName -ErrorAction SilentlyContinue
  Remove-ItemProperty -Path $wl -Name AutoLogonCount -ErrorAction SilentlyContinue
  $pl = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\PasswordLess\Device'
  if (-not (Test-Path $pl)) { New-Item -Path $pl -Force | Out-Null }
  Set-ItemProperty -Path $pl -Name DevicePasswordLessBuildVersion -Value 0 -Type DWord
  powercfg /SETACVALUEINDEX SCHEME_CURRENT SUB_NONE CONSOLELOCK 0
  powercfg /SETDCVALUEINDEX SCHEME_CURRENT SUB_NONE CONSOLELOCK 0
  powercfg /SETACTIVE SCHEME_CURRENT
  exit 0
} elseif ($mode -eq 'fix') {
  # só troca o nome usado pra entrar (o e-mail criava uma segunda conta na tela de entrada)
  Set-ItemProperty -Path $wl -Name DefaultUserName -Value $user -Type String
  Set-ItemProperty -Path $wl -Name DefaultDomainName -Value $domain -Type String
  Set-ItemProperty -Path $wl -Name LastUsedUsername -Value $user -Type String
  Remove-ItemProperty -Path $wl -Name AltDefaultUserName -ErrorAction SilentlyContinue
  Remove-ItemProperty -Path $wl -Name AltDefaultDomainName -ErrorAction SilentlyContinue
  exit 0
} else {
  [StarkLsa]::Set($null) | Out-Null
  Set-ItemProperty -Path $wl -Name AutoAdminLogon -Value '0' -Type String
  powercfg /SETACVALUEINDEX SCHEME_CURRENT SUB_NONE CONSOLELOCK 1
  powercfg /SETDCVALUEINDEX SCHEME_CURRENT SUB_NONE CONSOLELOCK 1
  powercfg /SETACTIVE SCHEME_CURRENT
  exit 0
}
`;
const WINLOGON_LM = 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon';
ipcMain.handle('autologon:get', async () => (await regQuery(WINLOGON_LM, 'AutoAdminLogon')) === '1');
// nome usado pra entrar: conta da Microsoft = o e-mail; conta local = o nome do usuário
function loginName() {
  return new Promise(r => exec('reg query "HKCU\\Software\\Microsoft\\IdentityCRL\\UserExtendedProperties"', { windowsHide: true }, (e, so) => {
    const m = !e && String(so).match(/UserExtendedProperties\\([^\\\r\n]+@[^\\\r\n]+)/i);
    r(m ? { user: m[1].trim(), domain: 'MicrosoftAccount', ms: true } : { user: os.userInfo().username, domain: os.hostname(), ms: false });
  }));
}
ipcMain.handle('autologon:who', () => loginName());
function protect(pw) {
  return new Promise(r => {
    const c = execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', "Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($b, $null, 'CurrentUser'))"], { windowsHide: true, timeout: 30000 }, (e, so) => r(e ? null : String(so).trim()));
    c.stdin.end(Buffer.from(String(pw), 'utf8').toString('base64'));
  });
}
// confere a senha antes de guardar (senha errada criava um "segundo usuário" na tela de entrada do Windows)
function checkLogin(users, pw) {
  return new Promise(r => {
    const ps = "$t=@'\nusing System; using System.Runtime.InteropServices;\npublic class StarkLogon { [DllImport(\"advapi32.dll\", SetLastError=true, CharSet=CharSet.Unicode)] public static extern bool LogonUser(string u, string d, string p, int t, int pr, out IntPtr h); [DllImport(\"kernel32.dll\")] public static extern bool CloseHandle(IntPtr h); }\n'@; Add-Type -TypeDefinition $t; $in=[Console]::In.ReadToEnd().Trim().Split(' '); $pw=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($in[0])); for($i=1;$i -lt $in.Length;$i++){ $u=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($in[$i])); $p=$u.Split('|'); $h=[IntPtr]::Zero; $d=$null; if($p[1]){$d=$p[1]}; if([StarkLogon]::LogonUser($p[0],$d,$pw,2,0,[ref]$h)){ [StarkLogon]::CloseHandle($h) | Out-Null; Write-Output ('OK '+($i-1)); exit 0 } }; Write-Output 'NO'";
    const c = execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps], { windowsHide: true, timeout: 40000 }, (e, so) => { const m = String(so || '').match(/OK (\d+)/); r(m ? +m[1] : -1); });
    const b = x => Buffer.from(String(x), 'utf8').toString('base64');
    c.stdin.end([b(pw), ...users.map(u => b(u.user + '|' + (u.domain || '')))].join(' '));
  });
}
// conserta quem ligou "Entrar sem senha" numa versão antiga (que guardava o e-mail)
async function autologonFix() {
  try {
    if ((await regQuery(WINLOGON_LM, 'AutoAdminLogon')) !== '1') return;
    const u = (await regQuery(WINLOGON_LM, 'DefaultUserName')) || '';
    const d = (await regQuery(WINLOGON_LM, 'DefaultDomainName')) || '';
    const me = os.userInfo().username, host = os.hostname();
    if (u.toLowerCase() === me.toLowerCase() && d.toLowerCase() === host.toLowerCase()) return;
    if (!(await adminReady())) return;
    fs.mkdirSync(adminDir(), { recursive: true });
    const ps1 = path.join(adminDir(), 'autologon.ps1');
    fs.writeFileSync(ps1, '\ufeff' + AUTOLOGON_PS, 'utf8');
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    await adminRun(exe, `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${ps1}" fix "${me}" "${host}" "-"`);
    log('entrar sem senha: nome de entrada trocado de ' + u + ' para o nome do PC');
  } catch (e) {}
}
ipcMain.handle('autologon:set', async (e, on, pw) => {
  if (!(await adminReady())) return 'semadmin';
  fs.mkdirSync(adminDir(), { recursive: true });
  const ps1 = path.join(adminDir(), 'autologon.ps1');
  fs.writeFileSync(ps1, '\ufeff' + AUTOLOGON_PS, 'utf8');
  const ms = await loginName();
  // o jeito mais certo: o nome da conta no próprio PC (funciona também com conta da Microsoft)
  const tries = [{ user: os.userInfo().username, domain: os.hostname() }, ...(ms.ms ? [{ user: ms.user, domain: '' }] : [])];
  let who = tries[0];
  if (on) {
    const ok = await checkLogin(tries.map(t => ({ user: t.user, domain: t.domain === os.hostname() ? '.' : '' })), pw);
    if (ok < 0) return 'senhaerrada';
    // a senha é a mesma nas duas formas; o Windows só entra sozinho pelo nome da conta no PC
    // (pelo e-mail ele cria uma segunda conta "João Victor" na tela de entrada e a senha não passa)
    who = tries[0];
    log('entrar sem senha: senha conferida pela conta ' + (ok === 0 ? 'do PC' : 'da Microsoft') + ', entrando pelo nome do PC');
  }
  let encFile = path.join(adminDir(), 'al-' + Date.now() + '.txt');
  if (on) { const enc = await protect(pw); if (!enc) return 'erro'; fs.writeFileSync(encFile, enc); }
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const id = await adminRun(exe, `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${ps1}" ${on ? 'on' : 'off'} "${who.user}" "${who.domain}" "${encFile}"`);
  let done = null;
  for (let i = 0; i < 60 && id; i++) { await new Promise(r => setTimeout(r, 500)); done = adminFile(id, '.done'); if (done != null) break; }
  try { fs.unlinkSync(encFile); } catch (er) {}
  const now = (await regQuery(WINLOGON, 'AutoAdminLogon')) === '1';
  return now === !!on ? 'ok' : 'erro';
});

// ---------- Internet e Bluetooth (pra tela de Ajustes) ----------
function runPs(cmd, timeout) {
  // vai codificado: aspas e quebras de linha chegam inteiras no PowerShell
  const enc = Buffer.from('[Console]::OutputEncoding=[Text.Encoding]::UTF8; ' + cmd, 'utf16le').toString('base64');
  return new Promise(r => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-EncodedCommand', enc], { windowsHide: true, timeout: timeout || 20000, maxBuffer: 5e6 }, (e, so) => r(String(so || ''))));
}
function runNetsh(args) {
  return new Promise(r => execFile('netsh', args, { windowsHide: true, timeout: 15000, encoding: 'latin1' }, (e, so) => r(String(so || ''))));
}
ipcMain.handle('net:info', async () => {
  let adapters = [];
  try {
    const j = JSON.parse(await runPs("Get-NetAdapter -Physical | Where-Object Status -eq 'Up' | ForEach-Object { $ip = (Get-NetIPAddress -InterfaceIndex $_.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Select-Object -First 1).IPAddress; [pscustomobject]@{ name=$_.Name; desc=$_.InterfaceDescription; speed=$_.LinkSpeed; wifi=($_.PhysicalMediaType -match '802.11' -or $_.InterfaceDescription -match 'Wi-?Fi|Wireless|802.11'); ip=$ip } } | ConvertTo-Json -Compress") || '[]');
    adapters = Array.isArray(j) ? j : [j];
  } catch (e) {}
  let wifiAdapter = null;
  try { const w = JSON.parse(await runPs("Get-NetAdapter -Physical | Where-Object { $_.PhysicalMediaType -match '802.11' -or $_.InterfaceDescription -match 'Wi-?Fi|Wireless|802.11' } | Select-Object -First 1 Name, Status | ConvertTo-Json -Compress") || 'null'); if (w && w.Name) wifiAdapter = w; } catch (e) {}
  // pede pro Windows procurar as redes agora (senão ele mostra a lista antiga)
  if (wifiAdapter) {
    await runPs("$c=@'\nusing System; using System.Runtime.InteropServices;\npublic static class StarkWlan { [DllImport(\"wlanapi.dll\")] static extern int WlanOpenHandle(uint v, IntPtr r, out uint nv, out IntPtr h); [DllImport(\"wlanapi.dll\")] static extern int WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr l); [DllImport(\"wlanapi.dll\")] static extern int WlanScan(IntPtr h, ref Guid g, IntPtr s, IntPtr i, IntPtr r); [DllImport(\"wlanapi.dll\")] static extern int WlanCloseHandle(IntPtr h, IntPtr r); [DllImport(\"wlanapi.dll\")] static extern void WlanFreeMemory(IntPtr p);\n public static void Scan() { uint nv; IntPtr h; if (WlanOpenHandle(2, IntPtr.Zero, out nv, out h) != 0) return; IntPtr l; if (WlanEnumInterfaces(h, IntPtr.Zero, out l) == 0) { int n = Marshal.ReadInt32(l); for (int i = 0; i < n; i++) { IntPtr it = new IntPtr(l.ToInt64() + 8 + i * 532); Guid g = (Guid)Marshal.PtrToStructure(it, typeof(Guid)); WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero); } WlanFreeMemory(l); } WlanCloseHandle(h, IntPtr.Zero); } }\n'@; Add-Type -TypeDefinition $c; [StarkWlan]::Scan(); Start-Sleep -Seconds 4", 30000);
  }
  const nets = [], seen = new Set();
  const out = await runNetsh(['wlan', 'show', 'networks', 'mode=bssid']);
  let cur = null;
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^SSID \d+\s*:\s*(.*)$/);
    if (m) { cur = { ssid: m[1].trim(), signal: 0, open: false }; if (cur.ssid && !seen.has(cur.ssid)) { seen.add(cur.ssid); nets.push(cur); } else cur = null; continue; }
    if (!cur) continue;
    const sg = line.match(/(\d+)%/); if (sg && /Sinal|Signal/i.test(line)) cur.signal = Math.max(cur.signal, +sg[1]);
    if (/Autentica|Authentication/i.test(line)) cur.open = /Aberta|Open/i.test(line);
  }
  const ifs = await runNetsh(['wlan', 'show', 'interfaces']);
  const now = (ifs.match(/^\s*SSID\s*:\s*(.+)$/m) || [])[1];
  nets.sort((a, b) => b.signal - a.signal);
  return { adapters, nets, wifiNow: now ? now.trim() : null, hasWifi: !!wifiAdapter || (/SSID|Nome|Name/i.test(ifs) && !/não há|There is no/i.test(ifs)), wifiOff: !!(wifiAdapter && /Disabled|Desativ/i.test(wifiAdapter.Status)) };
});
ipcMain.handle('net:connect', async (e, ssid, pw) => {
  const profiles = await runNetsh(['wlan', 'show', 'profiles']);
  const has = profiles.split(/\r?\n/).some(l => /:\s*(.+)$/.test(l) && l.split(':').slice(1).join(':').trim() === ssid);
  if (!has) {
    const x = s2 => String(s2).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const sec = pw ? `<authEncryption><authentication>WPA2PSK</authentication><encryption>AES</encryption><useOneX>false</useOneX></authEncryption><sharedKey><keyType>passPhrase</keyType><protected>false</protected><keyMaterial>${x(pw)}</keyMaterial></sharedKey>` : `<authEncryption><authentication>open</authentication><encryption>none</encryption><useOneX>false</useOneX></authEncryption>`;
    const xml = `<?xml version="1.0"?><WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1"><name>${x(ssid)}</name><SSIDConfig><SSID><name>${x(ssid)}</name></SSID></SSIDConfig><connectionType>ESS</connectionType><connectionMode>auto</connectionMode><MSM><security>${sec}</security></MSM></WLANProfile>`;
    const f = path.join(os.tmpdir(), 'starkos-wifi.xml');
    fs.writeFileSync(f, xml, 'utf8');
    await runNetsh(['wlan', 'add', 'profile', 'filename=' + f, 'user=current']);
    try { fs.unlinkSync(f); } catch (er) {}
  }
  await runNetsh(['wlan', 'connect', 'name=' + ssid, 'ssid=' + ssid]);
  for (let i = 0; i < 12; i++) {
    await new Promise(r => setTimeout(r, 1000));
    const ifs = await runNetsh(['wlan', 'show', 'interfaces']);
    const now = (ifs.match(/^\s*SSID\s*:\s*(.+)$/m) || [])[1];
    if (now && now.trim() === ssid) return 'ok';
  }
  return 'erro';
});
ipcMain.handle('net:needsPw', async (e, ssid) => {
  const profiles = await runNetsh(['wlan', 'show', 'profiles']);
  return !profiles.split(/\r?\n/).some(l => l.includes(':') && l.split(':').slice(1).join(':').trim() === ssid);
});
ipcMain.handle('bt:list', async () => {
  try {
    const j = JSON.parse(await runPs("Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -and $_.FriendlyName -notmatch 'Enumerator|Adapter|Radio|Microsoft|Generic|RFCOMM|Transport|Bluetooth Device \\(|Intel|Realtek|Qualcomm|Broadcom|MediaTek|Avrcp|Service' } | Select-Object FriendlyName, Status | ConvertTo-Json -Compress") || '[]');
    const l = (Array.isArray(j) ? j : [j]).filter(d => d && d.FriendlyName);
    const seen = new Set();
    return l.filter(d => !seen.has(d.FriendlyName) && seen.add(d.FriendlyName)).map(d => ({ name: d.FriendlyName, on: d.Status === 'OK' }));
  } catch (e) { return []; }
});
ipcMain.handle('bt:has', async () => {
  try { const n = (await runPs("@(Get-PnpDevice -Class Bluetooth -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match 'Adapter|Radio|Wireless Bluetooth|Bluetooth\\s*(5|4|USB)|Intel|Realtek|Qualcomm|Broadcom|MediaTek' -and $_.Status -eq 'OK' }).Count")).trim(); return +n > 0; } catch (e) { return null; }
});
// aviso quando um aparelho Bluetooth conecta ou desconecta
const BT_WATCH_PS = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$parent = [int]$args[0]; $old = $null
$skip = 'Enumerator|Adapter|Radio|Microsoft|Generic|RFCOMM|Transport|Bluetooth Device \(|Intel|Realtek|Qualcomm|Broadcom|MediaTek|Avrcp|Service|Wireless Bluetooth'
while ($true) {
  if (-not (Get-Process -Id $parent)) { exit }
  $now = @(Get-CimInstance Win32_PnPEntity -Filter "PNPClass='Bluetooth'" | Where-Object { $_.Name -and $_.Status -eq 'OK' -and $_.Name -notmatch $skip } | ForEach-Object { $_.Name } | Sort-Object -Unique)
  if ($old -ne $null) {
    foreach ($n in $now) { if ($old -notcontains $n) { Write-Output ('BTON|' + $n) } }
    foreach ($n in $old) { if ($now -notcontains $n) { Write-Output ('BTOFF|' + $n) } }
  }
  $old = $now
  Start-Sleep -Seconds 4
}
`;
function startBtWatch() {
  try {
    const f = path.join(ud(), 'bluetooth.ps1'); fs.writeFileSync(f, '\ufeff' + BT_WATCH_PS, 'utf8');
    const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f, String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let buf = '';
    p.stdout.on('data', d => {
      buf += d.toString(); let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (line.startsWith('BTON|')) { notice('Bluetooth', line.slice(5) + ' conectado'); log('bluetooth conectou: ' + line.slice(5)); }
        else if (line.startsWith('BTOFF|')) notice('Bluetooth', line.slice(6) + ' desconectado');
      }
    });
    p.on('exit', () => { if (!quitting) setTimeout(startBtWatch, 60000); });
  } catch (e) {}
}
ipcMain.handle('bt:add', () => {
  const exe = path.join(process.env.windir || 'C:\\Windows', 'System32', 'DevicePairingWizard.exe');
  if (fs.existsSync(exe)) spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();
  else { sendCmd('launch|app'); shell.openExternal('ms-settings:bluetooth'); }
});
ipcMain.handle('bt:settings', () => { sendCmd('launch|app'); shell.openExternal('ms-settings:bluetooth'); });
ipcMain.handle('net:settings', () => { sendCmd('launch|app'); shell.openExternal('ms-settings:network'); });

// ---------- Desinstalar (os saves ficam: eles ficam em Documentos/AppData, não na pasta do jogo) ----------
let regCache = null;
async function uninstallEntries() {
  if (regCache && Date.now() - regCache.t < 60000) return regCache.v;
  const v = await uninstallEntriesRaw(); regCache = { t: Date.now(), v }; return v;
}
function uninstallEntriesRaw() {
  return new Promise(res => {
    const ps = "$k='HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'; Get-ItemProperty $k -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -and $_.UninstallString } | Select-Object DisplayName,UninstallString,InstallLocation,DisplayIcon | ConvertTo-Json -Compress";
    execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; ' + ps], { windowsHide: true, maxBuffer: 20e6, timeout: 30000 }, (e, so) => {
      try { const j = JSON.parse(so); res(Array.isArray(j) ? j : [j]); } catch (er) { res([]); }
    });
  });
}
const normN = n => String(n || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
ipcMain.handle('uninstall', async (e, item) => {
  try {
    if (item.wingetId && await adminReady()) { await adminRun('winget', `uninstall --id ${item.wingetId} -e --silent --accept-source-agreements --disable-interactivity`); return 'silencioso'; }
    if (item.id === 'mcjava') return 'mcjava'; // Minecraft Java fica na pasta .minecraft (o launcher não registra desinstalador)
    if (item.id.startsWith('steam:')) {
      sendCmd('launch|app'); await shell.openExternal('steam://uninstall/' + item.id.slice(6));
      // a pergunta da Steam aparece por cima: passa o foco pra ela (aí o controle vira mouse lá)
      for (const t of [1200, 2500, 4500]) setTimeout(() => sendCmd('frontproc|steam'), t);
      return 'steam';
    }
    if (item.id.startsWith('uwp:')) { // app da Microsoft Store
      const fam = item.id.slice(4).replace(/'/g, '');
      execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', `Get-AppxPackage | Where-Object { $_.PackageFamilyName -like '${fam}*' } | Remove-AppxPackage`], { windowsHide: true, timeout: 120000 }, () => {});
      return 'silencioso';
    }
    if (item.id.startsWith('epic:') && item.installLocation) {
      const q = s2 => "'" + String(s2).replace(/'/g, "''") + "'";
      const cmd = `Remove-Item -LiteralPath ${q(item.installLocation)} -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item -LiteralPath ${q(item.manifest)} -Force -ErrorAction SilentlyContinue`;
      const enc = Buffer.from(cmd, 'utf16le').toString('base64');
      spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', `Start-Process powershell -Verb RunAs -WindowStyle Hidden -ArgumentList '-NoProfile','-EncodedCommand','${enc}'`], { windowsHide: true, detached: true, stdio: 'ignore' }).unref();
      return 'epic';
    }
    const list = await uninstallEntries();
    const n = normN(item.name), tgt = String(item.target || '').toLowerCase();
    // pasta de um registro: onde ele foi instalado, ou a pasta do desinstalador / do ícone
    const exeDir = v => { const m = String(v || '').match(/^"?([a-z]:[^"]+?\.exe)/i); return m ? path.dirname(m[1]).toLowerCase() : ''; };
    const inDir = d => d && d.length > 6 && tgt && tgt.startsWith(d.replace(/\\$/, '') + '\\');
    let hit = list.find(x => normN(x.DisplayName) === n)
      || list.find(x => inDir(String(x.InstallLocation || '').toLowerCase()))
      || list.find(x => { const d = normN(x.DisplayName); return n.length >= 5 && d.length >= 5 && (d.startsWith(n) || n.startsWith(d)); })
      || list.find(x => inDir(exeDir(x.DisplayIcon)) || inDir(exeDir(x.UninstallString)));
    if (!hit) {
      // sem desinstalador registrado: procura a pasta do jogo/app (pelo atalho ou pelo nome, em todos os discos e launchers)
      const dir = (!item.viaLauncher && installFolder(item.target)) || findFolder(item.name);
      if (dir) { offeredDirs.add(dir); return 'pasta|' + dir; }
      // jogos do app Xbox / Microsoft Store com outro nome no Windows
      const fam = await appxByName(item.name);
      if (fam) { execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', `Get-AppxPackage | Where-Object { $_.PackageFamilyName -eq '${fam.replace(/'/g, '')}' } | Remove-AppxPackage`], { windowsHide: true, timeout: 300000 }, () => {}); return 'silencioso'; }
      return 'nada';
    }
    if (await adminReady()) {
      let q = hit.QuietUninstallString ? String(hit.QuietUninstallString).trim() : '';
      if (!q) {
        const u = String(hit.UninstallString).trim();
        if (/msiexec/i.test(u)) q = u.replace(/\/I\s*\{/i, '/X{') + ' /qn /norestart';
        else if (/unins\d*\.exe/i.test(u)) q = u + ' /VERYSILENT /SUPPRESSMSGBOXES /NORESTART';
        else q = u + ' /S';
      }
      const m = q.match(/^"([^"]+)"\s*(.*)$/) || q.match(/^(\S+\.exe)\s*(.*)$/i) || [null, q, ''];
      await adminRun(/msiexec/i.test(m[1]) ? 'msiexec.exe' : m[1], m[2] || ' ');
      return 'silencioso';
    }
    let cmd = String(hit.UninstallString).trim();
    if (/msiexec/i.test(cmd)) cmd = cmd.replace(/\/I\s*\{/i, '/X{');
    else if (!cmd.startsWith('"')) { const m = cmd.match(/^(.+?\.exe)(.*)$/i); if (m) cmd = '"' + m[1] + '"' + m[2]; }
    windowsMode = true; setMode('windows'); // deixa o desinstalador aparecer
    exec('start "" ' + cmd, { windowsHide: false });
    return 'ok';
  } catch (er) { log('desinstalar: ' + er); return 'erro'; }
});
ipcMain.handle('uninstall:done', () => goStark());
// Minecraft Java: apaga o jogo da pasta .minecraft; os mundos (saves) só são apagados se o jogador pedir
ipcMain.handle('uninstall:mcjava', async (e, keepWorlds) => {
  const mc = path.join(process.env.APPDATA || '', '.minecraft');
  if (!process.env.APPDATA || !fs.existsSync(mc)) return 'nada';
  const q = x => "'" + String(x).replace(/'/g, "''") + "'";
  const low = mc.toLowerCase() + path.sep;
  const del = keepWorlds ? ['versions', 'libraries', 'assets', 'runtime', 'bin', 'natives', 'logs', 'crash-reports', 'webcache2', 'launcher_log.txt'].map(x => path.join(mc, x)) : [mc];
  const cmd = `Get-Process javaw, java -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.ToLower().StartsWith(${q(low)}) } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 1; ` + del.map(d => `Remove-Item -LiteralPath ${q(d)} -Recurse -Force -ErrorAction SilentlyContinue`).join('; ');
  await new Promise(r => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(cmd, 'utf16le').toString('base64')], { windowsHide: true, timeout: 300000 }, () => r()));
  const left = fs.existsSync(path.join(mc, 'versions'));
  log('desinstalar Minecraft Java (' + (keepWorlds ? 'guardando mundos' : 'tudo') + '): ' + (left ? 'sobrou algo' : 'ok'));
  libChanged && libChanged();
  return left ? 'parcial' : 'ok';
});
// pasta que dá pra apagar com segurança (nunca pastas do Windows, nem pastas gerais como Arquivos de Programas)
const offeredDirs = new Set();
function installFolder(target) {
  try {
    if (!target || !/\.exe$/i.test(target) || !fs.existsSync(target)) return null;
    let dir = path.dirname(target);
    if (/^(bin|bin64|binaries|win64|win32|x64|x86|launcher|game|client)$/i.test(path.basename(dir))) dir = path.dirname(dir);
    return safeDir(dir);
  } catch (e) { return null; }
}
// procura a pasta de um jogo/app pelo nome em todos os discos, nas pastas de programas e nas pastas dos launchers
function findFolder(name) {
  const n = normN(name); if (n.length < 3) return null;
  const env = process.env, roots = [];
  for (const L of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const r = L + ':' + path.sep; if (!fs.existsSync(r)) continue;
    roots.push([r, 1]);
    for (const sub of ['Games', 'Jogos', 'XboxGames', 'Program Files', 'Program Files (x86)', 'Riot Games', 'Epic Games', 'GOG Games', 'EA Games', 'SteamLibrary']) roots.push([path.join(r, sub), 2]);
    for (const sub of ['Program Files/Epic Games', 'Program Files (x86)/GOG Galaxy/Games', 'Program Files/EA Games', 'Program Files (x86)/Ubisoft/Ubisoft Game Launcher/games', 'Program Files/Riot Games']) roots.push([path.join(r, sub), 1]);
  }
  for (const x of [path.join(env.LOCALAPPDATA || '', 'Programs'), env.LOCALAPPDATA, env.APPDATA]) if (x) roots.push([x, 1]);
  const match = f => { const d = normN(f); return d === n || (n.length >= 5 && d.length >= 5 && (d.startsWith(n) || n.startsWith(d))); };
  const hasExe = (dir, depth) => { try { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (e.isFile() && /\.exe$/i.test(e.name)) return true; if (e.isDirectory() && depth > 0 && hasExe(path.join(dir, e.name), depth - 1)) return true; } } catch (er) {} return false; };
  const look = (dir, depth) => {
    let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (er) { return null; }
    for (const e of ents) if (e.isDirectory() && match(e.name)) { const full = path.join(dir, e.name), ok = safeDir(full); if (ok && hasExe(full, 2)) return ok; }
    if (depth > 1) for (const e of ents) if (e.isDirectory() && !/^(windows|\$|system volume|programdata|users)/i.test(e.name)) { const r = look(path.join(dir, e.name), depth - 1); if (r) return r; }
    return null;
  };
  for (const [r, d] of roots) { const hit = look(r, d); if (hit) return hit; }
  return null;
}
function appxByName(name) {
  const n = normN(name); if (n.length < 4) return Promise.resolve(null);
  return new Promise(res => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', 'Get-AppxPackage | Where-Object { -not $_.IsFramework -and -not $_.NonRemovable -and $_.SignatureKind -ne \'System\' } | ForEach-Object { $_.Name + \'|\' + $_.PackageFamilyName }'], { windowsHide: true, timeout: 30000 }, (e, so) => {
    for (const l of String(so || '').split(/\r?\n/)) { const [nm, fam] = l.trim().split('|'); if (!fam) continue; const d = normN(nm.split('.').pop()); if (d && (d === n || (d.length >= 6 && (d.includes(n) || n.includes(d))))) return res(fam); }
    res(null);
  }));
}
function safeDir(dir) {
  try {
    if (!dir || !fs.existsSync(dir)) return null;
    const low = dir.toLowerCase().replace(/\\+$/, ''), env = process.env, home = os.homedir().toLowerCase();
    const bad = [env.windir, env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramData, env.APPDATA, env.LOCALAPPDATA, path.join(env.LOCALAPPDATA || '', 'Programs'), home,
      path.join(home, 'desktop'), path.join(home, 'documents'), path.join(home, 'downloads'), env.PUBLIC, path.dirname(process.execPath), app.getPath('userData')]
      .filter(Boolean).map(x => String(x).toLowerCase().replace(/\\+$/, ''));
    if (low.split('\\').length < 3) return null; // C:\pasta é curto demais
    if (bad.some(b => low === b || b.startsWith(low + '\\'))) return null;
    if (env.windir && low.startsWith(env.windir.toLowerCase())) return null;
    return dir;
  } catch (e) { return null; }
}
ipcMain.handle('uninstall:folder', async (e, item, dir) => {
  if (!(offeredDirs.has(dir) && safeDir(dir) === dir) && dir !== installFolder(item.target)) return 'erro';
  const low = dir.toLowerCase() + '\\';
  // fecha o que estiver rodando de dentro da pasta
  const q = x => "'" + String(x).replace(/'/g, "''") + "'";
  const cmd = `Get-Process | Where-Object { $_.Path -and $_.Path.ToLower().StartsWith(${q(low)}) } | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 1; Remove-Item -LiteralPath ${q(dir)} -Recurse -Force -ErrorAction SilentlyContinue`;
  const enc = Buffer.from(cmd, 'utf16le').toString('base64');
  if (await adminReady()) {
    const id = await adminRun(path.join(process.env.SystemRoot || 'C:' + String.fromCharCode(92) + 'Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), '-NoProfile -WindowStyle Hidden -EncodedCommand ' + enc);
    for (let i = 0; i < 300 && id; i++) { await new Promise(r => setTimeout(r, 1000)); if (adminFile(id, '.done') != null) break; }
  } else await new Promise(r => execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-EncodedCommand', enc], { windowsHide: true, timeout: 300000 }, () => r()));
  // apaga os atalhos que apontavam pra pasta (assim ele sai da lista)
  const cache = readJson(iconFile(), {});
  for (const f in cache) { const t = String((cache[f] || {}).t || '').toLowerCase(); if (t.startsWith(low) && /\.(lnk|url)$/i.test(f)) { try { fs.unlinkSync(f); } catch (er) {} } }
  if (item.iconPath && /\.lnk$/i.test(item.iconPath)) { try { fs.unlinkSync(item.iconPath); } catch (er) {} }
  const left = fs.existsSync(dir);
  log('desinstalar (apagar pasta) ' + item.name + ': ' + (left ? 'sobrou algo' : 'ok'));
  return left ? 'parcial' : 'ok';
});

const WINLOGON = 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon';
function getAuto() { const c = cfgRead() || {}; return c.autostart !== false; }
// Sim: o StarkOS abre no lugar da área de trabalho do Windows (o Windows só carrega se o jogador pedir)
// Não: o Windows abre normal
function applyAuto() {
  if (!app.isPackaged) return;
  try { app.setLoginItemSettings({ openAtLogin: false }); } catch (e) {}
  if (getAuto()) exec(`reg add "${WINLOGON}" /v Shell /t REG_SZ /d "\"${process.execPath}\"" /f`, { windowsHide: true });
  else exec(`reg delete "${WINLOGON}" /v Shell /f`, { windowsHide: true });
}
ipcMain.handle('autostart:get', () => getAuto());
ipcMain.handle('autostart:set', (e, on) => { const c = cfgRead() || {}; c.autostart = !!on; cfgWrite(c); applyAuto(); return !!on; });
function explorerRunning() { return new Promise(r => exec('tasklist /FI "IMAGENAME eq explorer.exe" /NH', { windowsHide: true }, (e, so) => r(/explorer\.exe/i.test(String(so))))); }
// carrega a área de trabalho do Windows só quando o jogador pede
async function startWindows() {
  if (await explorerRunning()) return;
  exec(`reg add "${WINLOGON}" /v Shell /t REG_SZ /d explorer.exe /f`, { windowsHide: true }, () => {
    spawn(path.join(process.env.windir || 'C:\\Windows', 'explorer.exe'), [], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(applyAuto, 8000);
  });
}

// Papel de parede: escolher foto ou vídeo
ipcMain.handle('wallpaper:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Escolher papel de parede do StarkOS',
    properties: ['openFile'],
    filters: [{ name: 'Fotos e vídeos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'mp4', 'webm', 'mov', 'mkv'] }]
  });
  bringToFront();
  if (r.canceled || !r.filePaths[0]) return null;
  const src = r.filePaths[0], ext = path.extname(src).toLowerCase();
  const dir = path.join(ud(), 'fundo');
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  fs.mkdirSync(dir, { recursive: true });
  const dst = path.join(dir, 'fundo' + ext);
  fs.copyFileSync(src, dst);
  estrelas.event('wallpaper');
  return { url: pathToFileURL(dst).href + '?v=' + Date.now(), video: /\.(mp4|webm|mov|mkv)$/.test(ext) };
});
ipcMain.handle('wallpaper:clear', () => { try { fs.rmSync(path.join(ud(), 'fundo'), { recursive: true, force: true }); } catch (e) {} return true; });


// ===================== Apps de TV (YouTube) e páginas dentro do StarkOS =====================
const TV_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Cobalt/25.lts.30.1034943-gold (unlike Gecko) v8/8.8.278.17-jit gles Starboard/15, Google_ATV_ARM_2023/RQ1A (Google, Chromecast, Wireless) uk.co.starkos';
const WEBAPPS = {
  youtube: { name: 'YouTube', url: 'https://www.youtube.com/tv', ua: TV_UA, keys: true },
  steamstore: { name: 'Loja da Steam', url: 'https://store.steampowered.com/' },
  xcloud: { name: 'Xbox Cloud Gaming', url: 'https://www.xbox.com/pt-BR/play', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0' },
  gfn: { name: 'GeForce NOW', url: 'https://play.geforcenow.com/', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
  luna: { name: 'Amazon Luna', url: 'https://luna.amazon.com/', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
  twitch: { name: 'Twitch', url: 'https://www.twitch.tv/' },
  plutotv: { name: 'Pluto TV', url: 'https://pluto.tv/br/live-tv' },
  ytmusic: { name: 'YouTube Music', url: 'https://music.youtube.com/' },
  kick: { name: 'Kick', url: 'https://kick.com/' },
  steamedit: { name: 'Foto de perfil da Steam', url: 'https://steamcommunity.com/my/edit/avatar' },
  web: { name: 'Navegador', url: 'about:blank' }
};
function openWebApp(key, url) {
  const def = WEBAPPS[key]; if (!def) return;
  if (appWin && !appWin.isDestroyed()) {
    if (appWin.__key === key && !url) { appWin.show(); appWin.focus(); lastActive = 'web'; return; }
    appWin.destroy(); appWin = null;
  }
  appWin = new BrowserWindow({
    fullscreen: true, frame: false, backgroundColor: '#000000', show: true,
    webPreferences: { preload: path.join(__dirname, 'webapp-preload.js'), partition: partition(), backgroundThrottling: false }
  });
  appWin.__key = key; appWin.__name = def.name; appWin.__keys = !!def.keys;
  appWin.setMenu(null);
  if (def.ua) appWin.webContents.setUserAgent(def.ua);
  appWin.webContents.setWindowOpenHandler(({ url: u }) => { appWin.loadURL(u); return { action: 'deny' }; });
  appWin.loadURL(url || def.url);
  appWin.on('focus', () => { lastActive = 'web'; appWin.webContents.setAudioMuted(false); muteBackgroundGames(0, true); }); // entrar num app NÃO liga o Cursor: só o menu do meio liga
  appWin.on('closed', () => { appWin = null; sendRunning(); goStark(); if (key === 'steamedit') setTimeout(() => estrelas.refreshProfile(), 1500); });
  lastActive = 'web';
  sendRunning();
}
ipcMain.on('webapp:key', (e, k) => {
  if (!appWin || appWin.isDestroyed() || !appWin.__keys) return;
  appWin.webContents.sendInputEvent({ type: 'keyDown', keyCode: k });
  appWin.webContents.sendInputEvent({ type: 'keyUp', keyCode: k });
});
ipcMain.handle('webapp:open', (e, key, url) => openWebApp(key, url));

// ===================== Jogo ao vivo no fundo =====================
let snapLogged = false;
app.commandLine.appendSwitch('enable-features', 'WebRtcAllowWgcWindowCapturer,WebRtcAllowWgcScreenCapturer');
// a placa de vídeo desenha a interface (animações mais lisas, sem tirar nenhum efeito)
// a tela do StarkOS é sempre desenhada inteira: sem isso, quando uma janelinha (ex.: aviso da AMD) cobre o StarkOS,
// o pedaço coberto ficava preto até mexer na tela
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
ipcMain.handle('live:snap', (e, on) => { log('fundo ao vivo: fotos ' + (on ? 'ligadas' : 'desligadas')); sendCmd('snap|' + (on ? 'on' : 'off')); });
let liveSourceCache = { hwnd: null, id: null, t: 0 };
ipcMain.handle('live:source', async () => {
  try {
    const g = gameInfo();
    if (!g.game) return null;
    if (g.web) return appWin.getMediaSourceId();
    const hwnd = helperGame && helperGame.hwnd; // captura antes do await: o jogo pode fechar no meio
    if (!hwnd) return null;
    if (liveSourceCache.hwnd === hwnd && Date.now() - liveSourceCache.t < 5000) return liveSourceCache.id; // no máximo 1 getSources/5s por janela
    const { desktopCapturer } = require('electron');
    const src = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } });
    const hit = src.find(x => x.id.startsWith('window:' + hwnd + ':'));
    if (!hit) log('fundo ao vivo: janela do jogo não encontrada (' + hwnd + ')');
    liveSourceCache = { hwnd, id: hit ? hit.id : null, t: Date.now() };
    return hit ? hit.id : null;
  } catch (e) { log('ao vivo: ' + e); return null; }
});

// ===================== Stark Store: catálogo =====================
const { net } = require('electron');
const webCache = new Map();
async function getJson(url, ttl) {
  const c = webCache.get(url);
  if (c && Date.now() - c.t < (ttl || 600000)) return c.v;
  const r = await net.fetch(url, { headers: { 'Accept-Language': 'pt-BR,pt;q=0.9' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const v = await r.json();
  webCache.set(url, { t: Date.now(), v });
  return v;
}
const STEAM = 'https://store.steampowered.com';
const CDN = id => 'https://cdn.cloudflare.steamstatic.com/steam/apps/' + id + '/';
const FREE_FALLBACK = [730, 570, 1172470, 230410, 578080, 2767030, 1085660, 440, 236390, 2073850, 1203220, 2357570];
const APPS = [
  ['Discord', 'Discord.Discord', 'discord.com'], ['Spotify', 'Spotify.Spotify', 'spotify.com'], ['Google Chrome', 'Google.Chrome', 'google.com/chrome'],
  ['Mozilla Firefox', 'Mozilla.Firefox', 'mozilla.org'], ['Brave', 'Brave.Brave', 'brave.com'], ['Opera GX', 'Opera.OperaGX', 'opera.com'],
  ['VLC', 'VideoLAN.VLC', 'videolan.org'], ['OBS Studio', 'OBSProject.OBSStudio', 'obsproject.com'], ['Telegram', 'Telegram.TelegramDesktop', 'telegram.org'],
  ['Zoom', 'Zoom.Zoom', 'zoom.us'], ['Steam', 'Valve.Steam', 'steampowered.com'], ['Epic Games', 'EpicGames.EpicGamesLauncher', 'epicgames.com'],
  ['EA app', 'ElectronicArts.EADesktop', 'ea.com'], ['Ubisoft Connect', 'Ubisoft.Connect', 'ubisoft.com'], ['GOG Galaxy', 'GOG.Galaxy', 'gog.com'],
  ['Battle.net', 'Blizzard.BattleNet', 'battle.net'], ['Roblox', 'Roblox.Roblox', 'roblox.com'],
  ['Parsec', 'Parsec.Parsec', 'parsec.app'], ['Kodi', 'XBMCFoundation.Kodi', 'kodi.tv'], ['Stremio', 'Stremio.Stremio', 'stremio.com'],
  ['7-Zip', '7zip.7zip', '7-zip.org'], ['WinRAR', 'RARLab.WinRAR', 'win-rar.com'], ['Audacity', 'Audacity.Audacity', 'audacityteam.org'],
  ['HandBrake', 'HandBrake.HandBrake', 'handbrake.fr'], ['Blender', 'BlenderFoundation.Blender', 'blender.org'], ['Krita', 'KDE.Krita', 'krita.org'],
  ['LibreOffice', 'TheDocumentFoundation.LibreOffice', 'libreoffice.org'], ['Notepad++', 'Notepad++.Notepad++', 'notepad-plus-plus.org'],
  ['Visual Studio Code', 'Microsoft.VisualStudioCode', 'code.visualstudio.com'], ['AnyDesk', 'AnyDeskSoftwareGmbH.AnyDesk', 'anydesk.com'],
  ['TeamViewer', 'TeamViewer.TeamViewer', 'teamviewer.com'], ['Malwarebytes', 'Malwarebytes.Malwarebytes', 'malwarebytes.com'],
  ['qBittorrent', 'qBittorrent.qBittorrent', 'qbittorrent.org'], ['Microsoft Teams', 'Microsoft.Teams', 'teams.microsoft.com']
];
// apps da Microsoft Store (filmes, séries, música, redes sociais...). "?" = o código é achado pelo nome na hora de instalar
const STORE_APPS = [
  ['Minecraft Launcher', '?Minecraft Launcher', 'minecraft.net'], ['Netflix', '9WZDNCRFJ3TJ', 'netflix.com'], ['Prime Video', '9P6RC76MSMMJ', 'primevideo.com'], ['Disney+', '?Disney+', 'disneyplus.com'],
  ['Max', '?Max: Stream HBO, TV, & Movies', 'max.com'], ['Crunchyroll', '?Crunchyroll', 'crunchyroll.com'], ['Apple TV', '?Apple TV', 'tv.apple.com'],
  ['Apple Music', '?Apple Music', 'music.apple.com'], ['Paramount+', '?Paramount+', 'paramountplus.com'], ['Globoplay', '?Globoplay', 'globoplay.globo.com'],
  ['Spotify', '9NCBCSZSJRSB', 'spotify.com'], ['Deezer', '?Deezer', 'deezer.com'], ['Amazon Music', '?Amazon Music', 'music.amazon.com'],
  ['WhatsApp', '9NKSQGP7F2NH', 'whatsapp.com'], ['Instagram', '?Instagram', 'instagram.com'], ['TikTok', '?TikTok', 'tiktok.com'],
  ['Messenger', '?Messenger', 'messenger.com'], ['Xbox', '?Xbox', 'xbox.com'], ['Pluto TV', '?Pluto TV', 'pluto.tv'],
  ['Plex', '?Plex', 'plex.tv'], ['Twitch', '?Twitch', 'twitch.tv'], ['iCloud', '?iCloud', 'icloud.com'], ['Canva', '?Canva', 'canva.com'],
  ['CapCut', '?CapCut', 'capcut.com'], ['ChatGPT', '?ChatGPT', 'chatgpt.com'], ['Claude', '?Claude', 'claude.ai']
];
// apps que funcionam direto com controle de videogame
const APPS_PAD = [
  ['Steam', 'Valve.Steam', 'steampowered.com'], ['Kodi', 'XBMCFoundation.Kodi', 'kodi.tv'], ['Plex HTPC', 'Plex.PlexHTPC', 'plex.tv'],
  ['Moonlight', 'MoonlightGameStreamingProject.Moonlight', 'moonlight-stream.org'], ['Playnite', 'Playnite.Playnite', 'playnite.link'],
  ['RetroArch', 'Libretro.RetroArch', 'retroarch.com'], ['Stremio', 'Stremio.Stremio', 'stremio.com']
];
function steamItem(id, name, price, img) { return { id: String(id), name, price, img: img || CDN(id) + 'header.jpg' }; }
function brl(c) { return c == null ? '' : c === 0 ? 'Grátis' : 'R$ ' + (c / 100).toFixed(2).replace('.', ','); }
async function webIcon(url) {
  const f = path.join(ud(), 'icones-web.json'); const cache = readJson(f, {});
  if (cache[url]) return cache[url];
  try {
    const r = await net.fetch(url); if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    const d = 'data:' + (r.headers.get('content-type') || 'image/png') + ';base64,' + b.toString('base64');
    cache[url] = d; writeJson(f, cache); return d;
  } catch (e) { return null; }
}
ipcMain.handle('web:icon', (e, url) => webIcon(url));
// músicas dos trailers oficiais de um jogo da Steam
async function trailerMusic(appid) {
  try {
    const j = await getJson(`${STEAM}/api/appdetails?appids=${appid}&cc=br&l=portuguese&filters=movies`, 86400000);
    const mv = (j[appid] && j[appid].success && j[appid].data.movies) || [];
    return mv.map(m => (m.mp4 && (m.mp4['480'] || m.mp4.max)) || (m.webm && (m.webm['480'] || m.webm.max))).filter(Boolean);
  } catch (er) { return []; }
}
ipcMain.handle('music:steam', (e, appid) => trailerMusic(appid));
// jogo de fora da Steam: procura o mesmo jogo na loja da Steam
ipcMain.handle('music:find', async (e, name) => {
  try {
    const n = x => String(x).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
    const j = await getJson(`${STEAM}/api/storesearch/?term=${encodeURIComponent(name)}&l=portuguese&cc=br`, 86400000);
    const hit = (j.items || []).find(x => n(x.name) === n(name)) || (j.items || []).find(x => n(x.name).startsWith(n(name)) && n(name).length >= 5);
    return hit ? trailerMusic(hit.id) : [];
  } catch (er) { return []; }
});

// Cache em disco da vitrine: a loja abre instantanea com o ultimo conteudo
// bom e atualiza em segundo plano; sem internet, mostra o cache em vez de erro.
function lojaCacheLer() { try { return JSON.parse(fs.readFileSync(path.join(ud(), 'loja-cache.json'), 'utf8')); } catch (e) { return {}; } }
async function lojaComCache(chave, buscar) {
  const cache = lojaCacheLer(); const item = cache[chave];
  const fresco = item && Date.now() - item.t < 30 * 60000;
  if (fresco) {
    if (Date.now() - item.t > 5 * 60000) buscar().then(v => { if (v) { const c = lojaCacheLer(); c[chave] = { t: Date.now(), v }; try { fs.writeFileSync(path.join(ud(), 'loja-cache.json'), JSON.stringify(c)); } catch (e) {} } }).catch(() => {});
    return item.v;
  }
  try {
    const v = await buscar();
    if (v) { cache[chave] = { t: Date.now(), v }; try { fs.writeFileSync(path.join(ud(), 'loja-cache.json'), JSON.stringify(cache)); } catch (e) {} }
    return v || (item && item.v) || null;
  } catch (e) { return (item && item.v) || null; }
}
const semTags = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// "Roda bem no seu PC?" estimativa honesta a partir dos requisitos minimos
// da Steam x PC do Joao (i5-6500, RX 580 2048SP, 16 GB). Sem dado = null.
function rodaNoPc(reqMin) {
  const t = semTags(reqMin).toLowerCase(); if (!t) return null;
  const ram = t.match(/(\d+)\s*gb[^.]{0,20}(ram|mem)/) || t.match(/mem[^:]*:\s*(\d+)\s*gb/);
  const ramGb = ram ? +ram[1] : null;
  const pesada = /(rtx\s*(30|40|50)|rx\s*(6[5-9]|7[0-9])|gtx\s*10[89]0|gtx\s*16[6-9]0|arc\s*a[57])/.test(t);
  const leve = /(gtx\s*(7[5-9]0|8[5-9]0|9[5-9]0|10[3-6]0)|rx\s*(4[6-9]0|5[5-8]0)|gt\s*1030|hd\s*(4|5|6)[0-9]0|uhd|iris|vega)/.test(t);
  if (ramGb && ramGb > 16) return { nivel: 'pesado', texto: 'Pede mais de 16 GB de RAM — pode pesar no seu PC' };
  if (pesada) return { nivel: 'pesado', texto: 'Requisitos acima da sua RX 580 — pode pesar, talvez no baixo' };
  if (leve || (ramGb && ramGb <= 8)) return { nivel: 'bem', texto: 'Roda bem no seu PC (i5 + RX 580 + 16 GB)' };
  if (ramGb && ramGb <= 16) return { nivel: 'ok', texto: 'Deve rodar no seu PC, talvez ajustando a qualidade' };
  return null;
}
const LOJAS_CS = { 1: 'Steam', 2: 'GamersGate', 3: 'Green Man Gaming', 7: 'GOG', 8: 'EA app', 11: 'Humble Store', 13: 'Ubisoft Store', 15: 'Fanatical', 23: 'GameBillet', 24: 'Voidu', 25: 'Epic Games', 27: 'Gamesplanet', 29: '2Game', 30: 'IndieGala', 31: 'Battle.net', 33: 'DLGamer', 35: 'DreamGame' };
async function compararPrecos(appid) {
  try {
    const [deals, jogo] = await Promise.all([
      getJson(`https://www.cheapshark.com/api/1.0/deals?steamAppID=${appid}&limit=12`, 3600000).catch(() => []),
      getJson(`https://www.cheapshark.com/api/1.0/games?steamAppID=${appid}`, 86400000).catch(() => [])
    ]);
    const ofertas = (Array.isArray(deals) ? deals : []).filter(d => d.dealID && d.salePrice != null)
      .map(d => ({ loja: LOJAS_CS[d.storeID] || 'Outra loja', precoUsd: +d.salePrice, normalUsd: +d.normalPrice || null, desconto: Math.round(+d.savings || 0), url: 'https://www.cheapshark.com/redirect?dealID=' + d.dealID }))
      .sort((a, b) => a.precoUsd - b.precoUsd).slice(0, 6);
    const menor = Array.isArray(jogo) && jogo[0] && jogo[0].cheapestPriceEver ? +jogo[0].cheapestPriceEver.price : null;
    return ofertas.length || menor != null ? { ofertas, menorUsd: menor } : null;
  } catch (e) { return null; }
}
async function epicGratis() {
  const j = await getJson('https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=pt-BR&country=BR&allowCountries=BR', 3600000);
  const els = (j && j.data && j.data.Catalog && j.data.Catalog.searchStore && j.data.Catalog.searchStore.elements) || [];
  const out = [];
  for (const el of els) {
    const promos = el.promotions || {};
    const atuais = (promos.promotionalOffers || []).flatMap(p => p.promotionalOffers || []);
    const futuras = (promos.upcomingPromotionalOffers || []).flatMap(p => p.promotionalOffers || []);
    const gratisAgora = atuais.some(p => p.discountSetting && p.discountSetting.discountPercentage === 0)
      || (el.price && el.price.totalPrice && el.price.totalPrice.discountPrice === 0 && atuais.length);
    const img = (el.keyImages || []).find(k => /OfferImageWide|DieselStoreFrontWide/.test(k.type)) || (el.keyImages || [])[0];
    const slug = el.productSlug || (el.catalogNs && el.catalogNs.mappings && el.catalogNs.mappings[0] && el.catalogNs.mappings[0].pageSlug) || '';
    if (gratisAgora) out.push({ name: el.title, img: img && img.url, fim: atuais[0] && atuais[0].endDate, url: slug ? 'https://store.epicgames.com/pt-BR/p/' + slug : 'https://store.epicgames.com/pt-BR/free-games', agora: true });
    else if (futuras.length && futuras[0].discountSetting && futuras[0].discountSetting.discountPercentage === 0)
      out.push({ name: el.title, img: img && img.url, inicio: futuras[0].startDate, fim: futuras[0].endDate, url: slug ? 'https://store.epicgames.com/pt-BR/p/' + slug : 'https://store.epicgames.com/pt-BR/free-games', agora: false });
  }
  return out.slice(0, 6);
}
ipcMain.handle('store:get', async (e, what, arg) => {
  try {
    if (what === 'featured') return lojaComCache('featured', async () => {
      const j = await getJson(`${STEAM}/api/featuredcategories?cc=br&l=portuguese`);
      const pick = k => ((j[k] && j[k].items) || []).filter(x => x.id).map(x => Object.assign(steamItem(x.id, x.name, x.final_price, x.header_image || x.large_capsule_image), { discount: x.discount_percent || 0, old: x.discounted ? brl(x.original_price) : '' }));
      const uniq = a => a.filter((x, i) => a.findIndex(y => y.id === x.id) === i);
      return { top: uniq(pick('top_sellers')), deals: uniq(pick('specials')), news: uniq(pick('new_releases')), soon: uniq(pick('coming_soon')) };
    });
    if (what === 'epicfree') return lojaComCache('epicfree', epicGratis);
    if (what === 'free') {
      try {
        const j = await getJson(`${STEAM}/search/results/?json=1&filter=topsellers&maxprice=free&category1=998&cc=br&l=portuguese&count=30`);
        const items = (j.items || []).map(x => { const m = String(x.logo || '').match(/apps\/(\d+)\//); return m ? steamItem(m[1], x.name, 0) : null; }).filter(Boolean);
        if (items.length) return items;
      } catch (er) {}
      const out = [];
      for (const id of FREE_FALLBACK) { try { const d = (await getJson(`${STEAM}/api/appdetails?appids=${id}&cc=br&l=portuguese&filters=basic`))[id]; if (d && d.success) out.push(steamItem(id, d.data.name, 0)); } catch (er) {} }
      return out;
    }
    if (what === 'search' || what === 'browse') {
      const o = typeof arg === 'object' ? arg : { term: arg, start: 0 };
      const q = `${STEAM}/search/results/?infinite=1&json=1&count=50&start=${o.start || 0}&category1=998&cc=br&l=portuguese`
        + (o.term ? '&term=' + encodeURIComponent(o.term) : '&filter=' + (o.soon ? 'comingsoon' : 'topsellers'))
        + (o.free ? '&maxprice=free' : '') + (o.deals ? '&specials=1' : '')
        + (o.maxprice ? '&maxprice=' + encodeURIComponent(o.maxprice) : '')
        + (o.tags ? '&tags=' + encodeURIComponent(o.tags) : '')
        + (o.cat2 ? '&category2=' + encodeURIComponent(o.cat2) : '')
        + (o.sort ? '&sort_by=' + encodeURIComponent(o.sort) : '')
        + (o.lang ? '&supportedlang=' + encodeURIComponent(o.lang) : '');
      const j = await getJson(q, 300000);
      const html = String(j.results_html || ''), out = [];
      const re = /data-ds-appid="(\d+)"[\s\S]*?<span class="title">([^<]*)<\/span>([\s\S]*?)<\/a>/g;
      let m;
      while ((m = re.exec(html))) {
        const block = m[3];
        const fin = (block.match(/discount_final_price[^>]*>([^<]+)</) || [])[1];
        const orig = (block.match(/discount_original_price[^>]*>([^<]+)</) || [])[1];
        const pct = (block.match(/discount_pct[^>]*>-?(\d+)%/) || [])[1];
        const free = !fin && /(gr[aá]tis|free|gratuito)/i.test(block);
        const it = steamItem(m[1], m[2].replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'), free ? 0 : null);
        it.price = free ? 0 : (fin ? fin.trim() : '');
        if (pct && orig) { it.discount = +pct; it.old = orig.trim(); }
        out.push(it);
      }
      return { items: out, total: j.total_count || out.length };
    }
    if (what === 'app') {
      const [j, rev, precos] = await Promise.all([
        getJson(`${STEAM}/api/appdetails?appids=${arg}&cc=br&l=portuguese`),
        getJson(`${STEAM}/appreviews/${arg}?json=1&language=all&purchase_type=all&num_per_page=0`, 86400000).catch(() => null),
        compararPrecos(arg)
      ]);
      const d = j[arg] && j[arg].success ? j[arg].data : null;
      if (!d) return null;
      const sum = rev && rev.query_summary;
      const notaTxt = { 'Overwhelmingly Positive': 'Extremamente positivas', 'Very Positive': 'Muito positivas', 'Positive': 'Positivas', 'Mostly Positive': 'Geralmente positivas', 'Mixed': 'Mistas', 'Mostly Negative': 'Geralmente negativas', 'Negative': 'Negativas', 'Very Negative': 'Muito negativas', 'Overwhelmingly Negative': 'Extremamente negativas' };
      const dlcIds = (d.dlc || []).slice(0, 8);
      const dlcs = (await Promise.all(dlcIds.map(async id => {
        try { const x = (await getJson(`${STEAM}/api/appdetails?appids=${id}&cc=br&l=portuguese&filters=basic,price_overview`, 86400000))[id];
          return x && x.success ? { id: String(id), name: x.data.name, price: x.data.is_free ? 'Grátis' : (x.data.price_overview ? x.data.price_overview.final_formatted : '') } : null;
        } catch (e) { return null; }
      }))).filter(Boolean);
      const edicoes = ((d.package_groups && d.package_groups[0] && d.package_groups[0].subs) || [])
        .map(x => ({ name: semTags(x.option_text).replace(/\s*-\s*R\$.*$/, ''), price: x.price_in_cents_with_discount != null ? brl(x.price_in_cents_with_discount) : '' }))
        .filter((x, i, a) => x.name && a.findIndex(y => y.name === x.name) === i).slice(0, 5);
      const reqMin = d.pc_requirements && d.pc_requirements.minimum;
      const tam = semTags(reqMin).match(/(\d+[.,]?\d*)\s*(GB|MB)[^.]{0,30}(espa|armazen|disco|storage)/i) || semTags(reqMin).match(/(espa|armazen|storage)[^:]*:\s*(\d+[.,]?\d*)\s*(GB|MB)/i);
      return {
        id: String(arg), name: d.name, free: !!d.is_free, price: d.is_free ? 'Grátis' : (d.price_overview ? d.price_overview.final_formatted : 'Indisponível'),
        old: d.price_overview && d.price_overview.discount_percent ? d.price_overview.initial_formatted : '', discount: d.price_overview ? d.price_overview.discount_percent : 0,
        desc: semTags(d.short_description), sobre: semTags(d.about_the_game).slice(0, 1200),
        header: d.header_image, hero: CDN(arg) + 'library_hero.jpg', bg: d.background_raw || d.background,
        shots: (d.screenshots || []).slice(0, 12).map(x => ({ thumb: x.path_thumbnail, full: x.path_full || x.path_thumbnail })),
        trailers: (d.movies || []).slice(0, 6).map(m => ({ name: m.name, thumb: m.thumbnail, url: (m.mp4 && (m.mp4.max || m.mp4['480'])) || (m.webm && (m.webm.max || m.webm['480'])) })).filter(m => m.url),
        genres: (d.genres || []).map(x => x.description).join(' · '), genreIds: (d.genres || []).map(x => x.id),
        dev: (d.developers || []).join(', '), pub: (d.publishers || []).join(', '),
        date: d.release_date ? d.release_date.date : '', soon: !!(d.release_date && d.release_date.coming_soon),
        idade: +d.required_age || 0, controle: (() => { const cats = (d.categories || []).map(c => c.id); return d.controller_support === 'full' || cats.includes(28) ? 'full' : d.controller_support === 'partial' || cats.includes(18) ? 'partial' : (d.categories && d.categories.length) ? 'none' : 'unknown'; })(),
        recursos: (d.categories || []).map(c => c.description).slice(0, 10),
        idiomas: semTags(d.supported_languages), portugues: /portugu/i.test(semTags(d.supported_languages)),
        conquistas: d.achievements ? d.achievements.total : 0,
        nota: sum && sum.total_reviews ? { pct: Math.round(100 * sum.total_positive / sum.total_reviews), total: sum.total_reviews, texto: notaTxt[sum.review_score_desc] || sum.review_score_desc } : null,
        metacritic: d.metacritic ? d.metacritic.score : null,
        tamanho: tam ? (tam[2] && /gb|mb/i.test(tam[2]) ? tam[1].replace('.', ',') + ' ' + tam[2].toUpperCase() : tam[2].replace('.', ',') + ' ' + String(tam[3]).toUpperCase()) : '',
        roda: rodaNoPc(reqMin), reqMin: semTags(reqMin).slice(0, 600),
        dlcs, edicoes, demo: d.demos && d.demos[0] ? String(d.demos[0].appid) : null, precos
      };
    }
    if (what === 'apps') {
      const ico = dom => `https://www.google.com/s2/favicons?domain=${dom}&sz=256`;
      const base = [...APPS_PAD.map(a => [...a, true]), ...APPS.filter(a => !APPS_PAD.some(p => p[1] === a[1]))].map(([name, id, dom, pad]) => ({ id, name, pad: !!pad, src: 'winget', icon: ico(dom) }));
      const store = STORE_APPS.filter(a => !base.some(b => b.name === a[0])).map(([name, id, dom]) => ({ id: id.startsWith('?') ? 'msq:' + id.slice(1) : id, name, pad: false, src: 'msstore', icon: ico(dom) }));
      // os mais famosos (filmes e séries) primeiro
      return [...store.slice(0, 10), ...base, ...store.slice(10)];
    }
    if (what === 'img') {
      const j = await getJson(`${STEAM}/api/appdetails?appids=${arg}&cc=br&l=portuguese&filters=basic`);
      return j[arg] && j[arg].success ? j[arg].data.header_image : null;
    }
    if (what === 'appsearch') return await wingetSearch(arg);
    if (what === 'othergames') return await otherGames(String(arg || ''));
    if (what === 'ctrl') { // suporte a controle dos jogos da Steam (o que a própria Steam informa)
      const out = {};
      await Promise.all((arg || []).slice(0, 24).map(async id => {
        try {
          const j = await getJson(`${STEAM}/api/appdetails?appids=${id}&cc=br&l=portuguese`, 7 * 86400000);
          const d = j[id] && j[id].success && j[id].data; if (!d) return;
          const cats = (d.categories || []).map(c => c.id);
          out[id] = d.controller_support === 'full' || cats.includes(28) ? 'sim' : d.controller_support === 'partial' || cats.includes(18) ? 'parcial' : cats.length ? 'nao' : '?';
        } catch (e) {}
      }));
      return out;
    }
  } catch (er) { log('loja: ' + er.message); return null; }
});

// procura em todo o catálogo do instalador do Windows e na Microsoft Store
async function wingetSearch(term) {
  const [a, b] = await Promise.all([wingetSearch1(term, 'winget'), wingetSearch1(term, 'msstore')]);
  const out = [], seen = new Set();
  for (const x of [...b.slice(0, 15), ...a]) { const k = x.name.toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push(x); }
  return out.slice(0, 50);
}
// jogos de fora da Steam: os famosos de outras plataformas, jogos de navegador e outras lojas (GOG, Epic, EA, Ubisoft...)
const OTHER_GAMES = [
  ['Fortnite', 'web', 'https://store.epicgames.com/pt-BR/p/fortnite', 'fortnite.com', 'Epic Games', 'sim'],
  ['Rocket League', 'web', 'https://store.epicgames.com/pt-BR/p/rocket-league', 'rocketleague.com', 'Epic Games', 'sim'],
  ['Fall Guys', 'web', 'https://store.epicgames.com/pt-BR/p/fall-guys', 'fallguys.com', 'Epic Games', 'sim'],
  ['Genshin Impact', 'web', 'https://genshin.hoyoverse.com/pt/', 'hoyoverse.com', 'HoYoverse', 'sim'],
  ['Honkai: Star Rail', 'web', 'https://hsr.hoyoverse.com/pt-pt/', 'hoyoverse.com', 'HoYoverse', 'sim'],
  ['Zenless Zone Zero', 'web', 'https://zenless.hoyoverse.com/pt-pt/', 'hoyoverse.com', 'HoYoverse', 'sim'],
  ['Valorant', 'web', 'https://playvalorant.com/pt-br/download/', 'playvalorant.com', 'Riot Games', 'nao'],
  ['League of Legends', 'web', 'https://www.leagueoflegends.com/pt-br/', 'leagueoflegends.com', 'Riot Games', 'nao'],
  ['Minecraft', 'store', 'msq:Minecraft Launcher', 'minecraft.net', 'Microsoft Store', 'parcial'],
  ['Roblox', 'winget', 'Roblox.Roblox', 'roblox.com', 'Roblox', 'sim'],
  ['World of Warcraft', 'winget', 'Blizzard.BattleNet', 'worldofwarcraft.blizzard.com', 'Battle.net', 'parcial'],
  ['Overwatch 2', 'winget', 'Blizzard.BattleNet', 'overwatch.blizzard.com', 'Battle.net', 'sim'],
  ['League of Legends: Wild Rift', 'web', 'https://wildrift.leagueoflegends.com/pt-br/', 'leagueoflegends.com', 'Riot Games', 'nao'],
  ['Krunker', 'play', 'https://krunker.io/', 'krunker.io', 'Navegador', 'nao'],
  ['Slither.io', 'play', 'https://slither.io/', 'slither.io', 'Navegador', 'nao'],
  ['Agar.io', 'play', 'https://agar.io/', 'agar.io', 'Navegador', 'nao'],
  ['Shell Shockers', 'play', 'https://shellshock.io/', 'shellshock.io', 'Navegador', 'nao'],
  ['Smash Karts', 'play', 'https://smashkarts.io/', 'smashkarts.io', 'Navegador', 'nao'],
  ['1v1.LOL', 'play', 'https://1v1.lol/', '1v1.lol', 'Navegador', 'nao'],
  ['Subway Surfers', 'play', 'https://poki.com/br/g/subway-surfers', 'poki.com', 'Navegador', 'nao'],
  ['Poki (jogos grátis)', 'play', 'https://poki.com/br', 'poki.com', 'Navegador', 'nao'],
  ['CrazyGames (jogos grátis)', 'play', 'https://www.crazygames.com/', 'crazygames.com', 'Navegador', 'nao']
];
async function otherGames(term) {
  const n = x => String(x).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  const t = n(term); if (!t) return [];
  const ico = dom => `https://www.google.com/s2/favicons?domain=${dom}&sz=256`;
  const out = OTHER_GAMES.filter(g => n(g[0]).includes(t) || t.includes(n(g[0]))).map(([name, how, value, dom, store, ctrl]) => ({ name, how, value, img: ico(dom), store, ctrl }));
  try {
    // outras lojas de PC (GOG, Epic, EA, Ubisoft, Humble...): os que não estão na Steam
    const j = await getJson(`https://www.cheapshark.com/api/1.0/games?title=${encodeURIComponent(term)}&limit=20`, 3600000);
    for (const g of (Array.isArray(j) ? j : [])) {
      if (g.steamAppID || !g.external || !g.cheapestDealID) continue;
      if (out.some(o => n(o.name) === n(g.external))) continue;
      out.push({ name: g.external, how: 'web', value: 'https://www.cheapshark.com/redirect?dealID=' + g.cheapestDealID, img: g.thumb, store: 'Outra loja', price: g.cheapest, ctrl: '?' });
    }
  } catch (e) {}
  // sempre dá pra procurar também nas lojas e sites de jogos
  out.push({ name: 'Procurar "' + term + '" na Epic Games', how: 'web', value: 'https://store.epicgames.com/pt-BR/browse?q=' + encodeURIComponent(term), img: ico('epicgames.com'), store: 'Epic Games', more: true, ctrl: '' });
  out.push({ name: 'Procurar "' + term + '" nos jogos de navegador', how: 'play', value: 'https://www.crazygames.com/search?q=' + encodeURIComponent(term), img: ico('crazygames.com'), store: 'Navegador', more: true, ctrl: '' });
  return out.slice(0, 24);
}
function wingetSearch1(term, source) {
  return new Promise(res => {
    execFile('winget', ['search', term, '--source', source, '--accept-source-agreements', '--disable-interactivity'], { windowsHide: true, timeout: 40000, maxBuffer: 5e6 }, (e, so) => {
      try {
        const lines = String(so || '').split(/\r?\n/).map(l => l.replace(/^.*\r/, ''));
        const hi = lines.findIndex(l => /\bId\b/.test(l) && /(Version|Vers)/.test(l));
        if (hi < 0) return res([]);
        const head = lines[hi], idCol = head.search(/\bId\b/), verCol = head.search(/\b(Version|Vers)/);
        const out = [];
        for (const l of lines.slice(hi + 2)) {
          if (!l.trim()) continue;
          const name = l.slice(0, idCol).trim(), id = l.slice(idCol, verCol).trim().split(/\s+/)[0];
          if (name && id && (source === 'msstore' ? /^[0-9A-Z]{12}$/.test(id) : /\./.test(id))) out.push({ id, name, src: source, icon: null });
        }
        res(out.slice(0, 40));
      } catch (er) { res([]); }
    });
  });
}

// ===================== Downloads =====================
const downloads = new Map();
const pub = d => { const o = Object.assign({}, d); delete o.proc; delete o.base; delete o.file; delete o.senha; delete o.romFile; delete o._chk; delete o.cancelado; return o; };
function dlSend() { const list = [...downloads.values()].map(pub); win && win.webContents.send('downloads', list); }
// guarda os downloads em andamento e os pacotes já descompactados (pra aba
// Concluídos e o botão Abrir jogo continuarem lá ao reabrir o StarkOS)
function dlSave() {
  const todos = [...downloads.values()];
  const pacotes = todos.filter(d => d.kind === 'arc' && d.state === 'concluido')
    .sort((a, b) => (b.finished || 0) - (a.finished || 0)).slice(0, 20);
  const andamento = todos.filter(d => d.state !== 'concluido' && d.kind !== 'web' && d.kind !== 'ms' && d.kind !== 'upd' && d.kind !== 'arc');
  writeJson(path.join(ud(), 'downloads.json'), [...andamento, ...pacotes].map(pub));
}
// a tela inicial achou um app novo: se ele estava na lista de downloads (instalador que não avisou que terminou), conclui
ipcMain.handle('dl:seen', (e, names) => {
  const n = x => String(x || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  for (const d of [...downloads.values()]) {
    if (d.kind !== 'app' && d.kind !== 'web' && d.kind !== 'ms') continue;
    if (d.state === 'concluido' || d.state === 'pausado' || d.state === 'erro') continue;
    const dn = n(String(d.name).replace(/\.(exe|msi|zip)$/i, '').replace(/(setup|installer|instalador|install)/gi, ''));
    if (dn.length < 3) continue;
    if (names.some(x => { const a = n(x); return a === dn || (a.length >= 4 && (a.includes(dn) || dn.includes(a))); })) {
      if (d.proc) { try { d.proc.kill(); } catch (er) {} }
      if (d.adminPid) adminKill(d.adminPid); // o instalador já terminou e só ficou esperando o app que ele abriu
      if (wingetBusy === d) { wingetBusy = null; setTimeout(runQueue, 500); }
      dlDone(d);
    }
  }
});
function dlDone(d) {
  if (d.doneOnce) return; d.doneOnce = true;
  libChanged();
  storeCache = null; regCache = null; // instalou algo novo: a próxima procura olha tudo de novo
  d.state = 'concluido'; d.percent = 100; d.finished = Date.now();
  notice('Download concluído', d.name + (d.total ? ' · ' + fmtBytes(d.total) : '') + ' — já está na tela inicial', d.img);
  estrelas.event('store');
  win && win.webContents.send('dl-done', pub(d));
  downloads.delete(d.id); // some da lista na hora
  dlSave(); dlSend();
}

// Jogos da Steam: a Steam baixa, o StarkOS acompanha
function readManifest(appid) {
  for (const lib of steamLibs) {
    try {
      const t = fs.readFileSync(path.join(lib, `appmanifest_${appid}.acf`), 'utf8');
      const num = k => Number((t.match(new RegExp('"' + k + '"\\s+"(\\d+)"')) || [])[1] || 0);
      return { flags: num('StateFlags'), total: num('BytesToDownload'), done: num('BytesDownloaded'), stTotal: num('BytesToStage'), stDone: num('BytesStaged') };
    } catch (e) {}
  }
  return null;
}
ipcMain.handle('dl:steam', async (e, g) => {
  if (!steamLibs.length) await steamGames();
  const id = 'steam:' + g.id;
  if (!downloads.has(id)) downloads.set(id, { id, kind: 'steam', appid: g.id, name: g.name, img: g.img, state: 'aguardando', percent: 0, done: 0, total: 0, speed: 0, started: Date.now() });
  sendCmd('launch|app'); // a janelinha da Steam pode aparecer
  await shell.openExternal('steam://install/' + g.id);
  dlSave(); dlSend(); return true;
});
// tamanho da pasta que a Steam está baixando (a Steam só atualiza o arquivo dela de vez em quando)
async function dirSize(p) {
  let t = 0;
  let items; try { items = await fs.promises.readdir(p, { withFileTypes: true }); } catch (e) { return 0; }
  for (const it of items) {
    const f = path.join(p, it.name);
    if (it.isDirectory()) t += await dirSize(f);
    else { try { t += (await fs.promises.stat(f)).size; } catch (e) {} }
  }
  return t;
}
let netBase = null;
function netBytes() { return new Promise(r => exec('netstat -e', { windowsHide: true, timeout: 4000 }, (e, so) => { const m = String(so).match(/(\d[\d.,]*)\s+(\d[\d.,]*)\s*\r?\n/); r(m ? Number(m[1].replace(/[.,]/g, '')) : null); })); }
function steamLog(appid) {
  try {
    const root = path.dirname(steamLibs[0] || '');
    const f = path.join(root, 'logs', 'content_log.txt');
    const st = fs.statSync(f), len = Math.min(st.size, 200000), fd = fs.openSync(f, 'r'), b = Buffer.alloc(len);
    fs.readSync(fd, b, 0, len, st.size - len); fs.closeSync(fd);
    const lines = b.toString('utf8').split(/\r?\n/).filter(l => l.includes('AppID ' + appid + ' '));
    let last = null, paused = false;
    for (const l of lines) {
      const m = l.match(/download (\d+)\/(\d+)/);
      if (m) last = { done: +m[1], total: +m[2], line: l };
      if (/Suspended|canceled/i.test(l)) paused = true;
      if (/Running Update|Update Running|update started|Downloading,/i.test(l)) paused = false;
    }
    return last ? Object.assign(last, { paused }) : null;
  } catch (e) { return null; }
}
// downloads começados na própria Steam também aparecem aqui
const ACTIVE = 256 | 1024 | 1048576 | 2097152 | 4194304;
let steamScanT = 0;
function findSteamDownloads() {
  if (Date.now() - steamScanT < 5000) return false; steamScanT = Date.now();
  let added = false;
  for (const lib of steamLibs) {
    let files; try { files = fs.readdirSync(lib); } catch (e) { continue; }
    for (const f of files) {
      const m = f.match(/^appmanifest_(\d+)\.acf$/); if (!m) continue;
      const appid = m[1], id = 'steam:' + appid;
      if (downloads.has(id) || appid === '228980') continue;
      try {
        const t = fs.readFileSync(path.join(lib, f), 'utf8');
        const flags = Number((t.match(/"StateFlags"\s+"(\d+)"/) || [])[1] || 0);
        const name = (t.match(/"name"\s+"([^"]+)"/) || [])[1] || ('Jogo ' + appid);
        if (/(redistributable|steamworks|steam linux runtime|proton)/i.test(name)) continue;
        if ((flags & ACTIVE) || !(flags & 4)) {
          downloads.set(id, { id, kind: 'steam', appid, name, img: CDN(appid) + 'header.jpg', state: 'baixando', percent: 0, done: 0, total: 0, speed: 0, started: Date.now(), auto: true });
          added = true; log('download da Steam encontrado: ' + name);
        }
      } catch (e) {}
    }
  }
  return added;
}
let steamBusy = false, lastSteamFind = 0;
setInterval(async () => {
  if (steamBusy) return; steamBusy = true;
  let changed = false;
  try {
  if (!steamLibs.length) await steamGames();
  // procurar download novo da Steam le todos os manifestos: sem download ativo, a cada 15 s basta (com download, segue a cada 2,5 s)
  const temSteamDl = [...downloads.values()].some(d => d.kind === 'steam' && d.state !== 'concluido');
  if (temSteamDl || Date.now() - lastSteamFind > 15000) { lastSteamFind = Date.now(); if (findSteamDownloads()) { changed = true; dlSave(); } }
  for (const d of downloads.values()) {
    if (d.kind !== 'steam' || d.state === 'concluido') continue;
    const m = readManifest(d.appid);
    if (!m) { if (d.state === 'aguardando' && Date.now() - d.started > 20 * 60000) { downloads.delete(d.id); changed = true; } continue; }
    const now = Date.now();
    const lg = steamLog(d.appid), nb = await netBytes();
    const total = m.total || (lg && lg.total) || 0;
    // nunca volta pra trás (depois de reiniciar, o arquivo da Steam ainda mostra um número velho)
    const base = Math.max(m.done, lg ? lg.done : 0, (total && d.total === total) ? (d.done || 0) : 0);
    if (!d.base || base > d.base.done || (lg && lg.line !== d.base.line)) d.base = { done: base, net: nb, line: lg && lg.line };
    let done = base;
    // números da Steam: 4 instalado, 2 precisa atualizar, 256 atualizando, 512 pausado, 1024 começou, 1048576 baixando
    const paused = (m.flags & 512) ? true : (m.flags & (256 | 1048576)) ? false : !!(lg && lg.paused);
    if (paused) d.state = 'pausado';
    else { if (nb != null && d.base.net != null) done = Math.min(total || Infinity, d.base.done + Math.max(0, nb - d.base.net)); if (d.state === 'pausado') d.state = 'baixando'; }
    if (now - (d.logT || 0) > 60000) { d.logT = now; log(`steam ${d.appid}: flags ${m.flags} manifest ${m.done}/${m.total} log ${lg ? lg.done + '/' + lg.total : '-'} mostrando ${Math.round(done)}`); }
    if (d.lastT) d.speed = Math.max(0, (done - d.done) / ((now - d.lastT) / 1000));
    d.lastT = now; d.done = done; d.total = total;
    d.percent = total ? Math.min(100, Math.floor(done / total * 100)) : 0;
    if ((m.flags & 4) && !(m.flags & (2 | 256 | 512 | 1024 | 1048576 | 2097152 | 4194304))) { dlDone(d); continue; }
    if (d.state !== 'pausado') d.state = (m.flags & (256 | 1024 | 1048576)) || total ? 'baixando' : 'aguardando';
    changed = true;
    if (d.state !== 'pausado' && now - (d.saveT || 0) > 15000) { d.saveT = now; dlSave(); }
  }
  } catch (e) {}
  steamBusy = false;
  if (changed) dlSend();
  steamKeepAlive();
}, 2500);

// enquanto a Steam tem jogo pra baixar: ela fica aberta (escondida), ninguém fecha ela e o PC não dorme sozinho
let keepSteamOn = null, sleepBlock = null, steamStartT = 0;
function steamExe() {
  const root = path.dirname(steamLibs[0] || '');
  const c = [root && path.join(root, 'steam.exe'), path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam', 'steam.exe')];
  return c.find(f => { try { return f && fs.existsSync(f); } catch (e) { return false; } });
}
async function steamWarm() {
  try {
    if (!steamLibs.length) await steamGames();
    const exe = steamExe(); if (!exe) return;
    exec('tasklist /FI "IMAGENAME eq steam.exe" /NH', { windowsHide: true }, (e, so) => {
      if (/steam\.exe/i.test(String(so))) return;
      steamStartT = Date.now();
      try { spawn(exe, ['-silent'], { detached: true, stdio: 'ignore' }).unref(); log('Steam aberta escondida pra os jogos abrirem mais rápido'); } catch (er) {}
    });
  } catch (e) {}
}
function steamKeepAlive() {
  const busy = [...downloads.values()].some(d => d.kind === 'steam' && d.state !== 'concluido');
  const anyDl = busy || [...downloads.values()].some(d => d.kind === 'app' && (d.state === 'baixando' || d.state === 'instalando' || d.state === 'na fila'));
  if (busy !== keepSteamOn) { keepSteamOn = busy; sendCmd('keepsteam|' + (busy ? 'on' : 'off')); }
  try {
    const { powerSaveBlocker } = require('electron');
    if (anyDl && sleepBlock == null) sleepBlock = powerSaveBlocker.start('prevent-app-suspension');
    else if (!anyDl && sleepBlock != null) { powerSaveBlocker.stop(sleepBlock); sleepBlock = null; }
  } catch (e) {}
  if (!busy || Date.now() - steamStartT < 60000) return;
  steamStartT = Date.now();
  exec('tasklist /FI "IMAGENAME eq steam.exe" /NH', { windowsHide: true }, (e, so) => {
    if (/steam\.exe/i.test(String(so))) return;
    const exe = steamExe(); if (!exe) return;
    log('a Steam estava fechada com download pendente: abrindo escondida pra continuar');
    try { spawn(exe, ['-silent'], { detached: true, stdio: 'ignore' }).unref(); } catch (er) {}
  });
}

// Apps: o instalador oficial do Windows (winget) baixa e instala
let wingetBusy = null;
ipcMain.handle('dl:app', (e, a) => {
  const id = 'app:' + a.id;
  const d = downloads.get(id);
  if (d && d.state !== 'erro' && d.state !== 'concluido') return true;
  downloads.set(id, { id, kind: 'app', pkg: a.id, wingetId: a.id, src: a.src || (/^(msq:|[0-9A-Z]{12}$)/.test(a.id) ? 'msstore' : 'winget'), name: a.name, img: a.icon, state: 'na fila', percent: 0, done: 0, total: 0, speed: 0, started: Date.now() });
  dlSave(); dlSend(); runQueue(); return true;
});
const toBytes = (n, u) => parseFloat(String(n).replace(',', '.')) * ({ KB: 1024, MB: 1048576, GB: 1073741824 }[u.toUpperCase()] || 1);
function runQueue() {
  if (wingetBusy) return;
  const d = [...downloads.values()].find(x => x.kind === 'app' && x.state === 'na fila');
  if (!d) return;
  wingetBusy = d; d.state = 'baixando'; d.percent = 0; dlSend();
  if (d.src === 'msstore') {
    // apps da Microsoft Store: instalam na conta do usuário (o modo administrador não é aceito pela Store)
    (async () => {
      let pkg = d.pkg;
      if (pkg.startsWith('msq:')) {
        const want = pkg.slice(4), n = x => x.toLowerCase().replace(/[^a-z0-9+]/g, '');
        const r = await wingetSearch1(want, 'msstore');
        const hit = r.find(x => n(x.name) === n(want)) || r.find(x => n(x.name).startsWith(n(want))) || r[0];
        if (!hit) { d.state = 'erro'; d.msg = 'Não achei esse app na Microsoft Store'; wingetBusy = null; dlSave(); dlSend(); runQueue(); return; }
        pkg = hit.id;
      }
      d.storeId = pkg;
      runLocalWinget(d, ['install', '--id', pkg, '-e', '--source', 'msstore', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity']);
    })();
    return;
  }
  const wargs = ['install', '--id', d.pkg, '-e', '--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'];
  adminReady().then(ok => ok ? runAdminWinget(d, wargs) : runLocalWinget(d, wargs));
}
async function runAdminWinget(d, wargs) {
  const id = await adminRun('winget', wargs.join(' '));
  d.job = id; d.state = 'baixando'; dlSend();
  let seen = 0;
  const t = setInterval(() => {
    const out = adminFile(id, '.log') || '';
    if (out.length > seen) { parseWinget(d, out.slice(seen)); seen = out.length; dlSend(); }
    const pid = adminFile(id, '.pid'); if (pid) d.adminPid = +pid;
    let dn = adminFile(id, '.done'); if (dn != null && !String(dn).trim()) dn = null; // o arquivo ainda está sendo escrito (antes dava "código NaN")
    if (dn != null && !downloads.has(d.id)) { clearInterval(t); if (wingetBusy === d) wingetBusy = null; runQueue(); return; }
    if (dn != null) {
      clearInterval(t); wingetBusy = null;
      const code = parseInt(dn);
      if (d.stopped === 'pause') { d.state = 'pausado'; d.stopped = null; }
      else if (d.stopped === 'cancel') downloads.delete(d.id);
      else if (code === 0 || code === -1978335189) dlDone(d);
      else if (!d.localTry) { d.localTry = true; d.state = 'baixando'; d.percent = 0; wingetBusy = d; dlSend(); runLocalWinget(d, wargs); return; } // alguns apps (ex.: Spotify) não aceitam instalar como administrador: tenta do jeito normal
      else { d.state = 'erro'; d.msg = 'A instalação não terminou (código ' + code + ')';  problem('A instalação de ' + d.name + ' deu erro', d.msg); }
      dlSave(); dlSend(); runQueue();
    }
  }, 1000);
}
function parseWinget(d, chunk) {
  for (const line of String(chunk).split(/[\r\n]+/)) {
    const m = line.match(/([\d.,]+)\s*(KB|MB|GB)\s*\/\s*([\d.,]+)\s*(KB|MB|GB)/i);
    if (m) {
      const done = toBytes(m[1], m[2]), total = toBytes(m[3], m[4]), now = Date.now();
      if (d.lastT && now > d.lastT) d.speed = Math.max(0, (done - d.done) / ((now - d.lastT) / 1000));
      d.lastT = now; d.done = done; d.total = total; d.percent = total ? Math.floor(done / total * 100) : 0; d.state = 'baixando';
    } else if (/(instal|starting package)/i.test(line) && !/instalad|installed/i.test(line)) { d.state = 'instalando'; d.percent = 100; }
  }
}
function runLocalWinget(d, wargs) {
  let p;
  try { p = spawn('winget', wargs, { windowsHide: true }); }
  catch (er) { d.state = 'erro'; d.msg = 'O instalador do Windows não foi encontrado'; wingetBusy = null; dlSend(); return; }
  d.proc = p;
  const onData = chunk => {
    for (const line of String(chunk).split(/[\r\n]+/)) {
      const m = line.match(/([\d.,]+)\s*(KB|MB|GB)\s*\/\s*([\d.,]+)\s*(KB|MB|GB)/i);
      if (m) {
        const done = toBytes(m[1], m[2]), total = toBytes(m[3], m[4]), now = Date.now();
        if (d.lastT && now > d.lastT) d.speed = Math.max(0, (done - d.done) / ((now - d.lastT) / 1000));
        d.lastT = now; d.done = done; d.total = total; d.percent = total ? Math.floor(done / total * 100) : 0; d.state = 'baixando';
      } else if (/(instal|starting package)/i.test(line) && !/instalad|installed/i.test(line)) { d.state = 'instalando'; d.percent = 100; }
    }
    dlSend();
  };
  p.stdout.on('data', onData); p.stderr.on('data', onData);
  p.on('error', () => { d.state = 'erro'; d.msg = 'O instalador do Windows (winget) não está neste PC'; });
  p.on('exit', code => {
    if (wingetBusy === d) wingetBusy = null; d.proc = null;
    if (!downloads.has(d.id)) { dlSave(); dlSend(); runQueue(); return; } // já foi cancelado
    if (d.stopped === 'pause') { d.state = 'pausado'; d.stopped = null; }
    else if (d.stopped === 'cancel') downloads.delete(d.id);
    else if (code === 0 || code === -1978335189) dlDone(d); // -1978335189 = já estava instalado
    else { d.state = 'erro'; d.msg = d.msg || 'A instalação não terminou (código ' + code + ')';  problem('A instalação de ' + d.name + ' deu erro', d.msg); }
    dlSave(); dlSend(); runQueue();
  });
}
ipcMain.handle('dl:pause', (e, id) => {
  if (id === 'upd') return 'upd';
  const d = downloads.get(id); if (!d || d.kind === 'arc') return;
  if (d.kind === 'steam') { shell.openExternal('steam://open/downloads'); return 'steam'; }
  if (d.proc) { d.stopped = 'pause'; exec('taskkill /PID ' + d.proc.pid + ' /T /F', { windowsHide: true }); }
  else if (d.job && d.adminPid) { d.stopped = 'pause'; adminKill(d.adminPid); }
  else if (d.state === 'na fila') { d.state = 'pausado'; dlSend(); }
  return 'ok';
});
ipcMain.handle('dl:resume', (e, id) => { if (id === 'upd') return updDownload(); const d = downloads.get(id);
  if (d && d.kind === 'arc') { if (d.state === 'erro' || d.state === 'compactado') extractArchive(d); return 'ok'; } if (d && d.kind === 'steam') { shell.openExternal('steam://open/downloads'); return 'steam'; } if (d && (d.state === 'pausado' || d.state === 'erro')) { d.state = 'na fila'; d.msg = ''; dlSend(); runQueue(); } });
ipcMain.handle('dl:cancel', (e, id) => {
  if (id === 'upd') { downloads.delete('upd'); dlSend(); return; }
  const d = downloads.get(id); if (!d) return;
  if (d.kind === 'steam') { if (d.state !== 'aguardando') shell.openExternal('steam://uninstall/' + d.appid); downloads.delete(id); }
  else {
    // cancelar sempre tira da lista na hora (e tenta parar a instalação, se ela ainda estiver rodando)
    d.stopped = 'cancel';
    if (d.proc) exec('taskkill /PID ' + d.proc.pid + ' /T /F', { windowsHide: true });
    if (d.job && d.adminPid) adminKill(d.adminPid);
    downloads.delete(id);
    if (wingetBusy === d) { wingetBusy = null; setTimeout(runQueue, 1500); }
  }
  dlSave(); dlSend();
});
// ===================== Downloads de fora do StarkOS (navegador e Microsoft Store / app Xbox) =====================
const extHidden = new Set();
let extHiddenLoaded = false;
function extHiddenLoad() { if (extHiddenLoaded) return; extHiddenLoaded = true; for (const id of readJson(path.join(ud(), 'downloads-ocultos.json'), [])) extHidden.add(id); }
function extHiddenSave() { writeJson(path.join(ud(), 'downloads-ocultos.json'), [...extHidden].slice(-200)); }
function extSet(id, o) {
  extHiddenLoad();
  if (extHidden.has(id)) return;
  const d = downloads.get(id) || { id, started: Date.now(), done: 0, speed: 0 };
  const now = Date.now();
  if (o.done != null && d.lastT && now > d.lastT) d.speed = Math.max(0, (o.done - d.done) / ((now - d.lastT) / 1000));
  Object.assign(d, o); d.lastT = now;
  downloads.set(id, d);
}
// navegador (Edge, Chrome, Firefox, Opera, Brave): o arquivo que ainda está baixando tem um final especial
const PART = /\.(crdownload|part|partial|download|opdownload)$/i;
const webSeen = new Map();
setInterval(() => {
  let changed = false;
  try {
    const dir = app.getPath('downloads');
    const files = fs.readdirSync(dir).filter(f => PART.test(f));
    const live = new Set();
    for (const f of files) {
      let st; try { st = fs.statSync(path.join(dir, f)); } catch (e) { continue; }
      const id = 'web:' + f; live.add(id);
      const name = f.replace(PART, '').replace(/^(Não confirmado|Unconfirmed) \d+$/i, 'Arquivo do navegador');
      extSet(id, { kind: 'web', name, src: 'Navegador', img: '', state: 'baixando', done: st.size, total: 0, percent: 0, final: path.join(dir, f.replace(PART, '')) });
      webSeen.set(id, true); changed = true;
    }
    for (const id of [...webSeen.keys()]) if (!live.has(id)) {
      webSeen.delete(id); const d = downloads.get(id);
      if (!d) continue;
      // o navegador terminou e renomeou o arquivo? (senão o download foi cancelado)
      const base = path.basename(d.final || '');
      const fin = (fs.readdirSync(dir).map(f => path.join(dir, f)).filter(f => { try { return !PART.test(f) && fs.statSync(f).mtimeMs > Date.now() - 15000; } catch (e) { return false; } })[0]) || (d.final && fs.existsSync(d.final) ? d.final : null);
      if (fin) { d.name = path.basename(fin); d.state = 'concluido'; d.percent = 100; d.finished = Date.now(); try { d.total = fs.statSync(fin).size; d.done = d.total; } catch (e) {} notice('Download concluído', d.name + (d.total ? ' · ' + fmtBytes(d.total) : '') + ' · pasta Downloads' + (ARC_EXT.test(d.name) ? ' — aba Downloads > Descompactar' : '')); }
      else downloads.delete(id);
      changed = true;
    }
  } catch (e) {}
  if (changed) dlSend();
}, 4000); // downloads do navegador: conferir a pasta a cada 4 s basta
// Microsoft Store / app Xbox (os launchers que instalam pela Store também aparecem aqui)
const STORE_DL_PS = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[Windows.ApplicationModel.Store.Preview.InstallControl.AppInstallManager, Windows.ApplicationModel.Store.Preview, ContentType = WindowsRuntime] | Out-Null
$m = New-Object Windows.ApplicationModel.Store.Preview.InstallControl.AppInstallManager
if (-not $m) { exit 1 }
$parent = [int]$args[0]
while ($true) {
  if (-not (Get-Process -Id $parent -ErrorAction SilentlyContinue)) { exit 0 }
  $out = @()
  foreach ($i in $m.AppInstallItems) {
    $st = $i.GetCurrentStatus()
    $out += [pscustomobject]@{ id = [string]$i.ProductId; fam = [string]$i.PackageFamilyName; pct = [double]$st.PercentComplete; state = [string]$st.InstallState; done = [double]$st.BytesDownloaded; total = [double]$st.DownloadSizeInBytes }
  }
  Write-Output ('DL ' + (ConvertTo-Json @($out) -Compress))
  Start-Sleep -Seconds 2
}
`;
let storeDlProc = null, storeDlFails = 0, msSeen = new Set();
function startStoreDl() {
  if (quitting || storeDlFails > 3) return;
  try {
    const f = path.join(ud(), 'downloads-store.ps1'); fs.writeFileSync(f, '﻿' + STORE_DL_PS, 'utf8');
    storeDlProc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f, String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let buf = '';
    storeDlProc.stdout.on('data', ch => {
      buf += ch.toString(); let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('DL ')) continue;
        let list = []; try { list = JSON.parse(line.slice(3)); if (!Array.isArray(list)) list = [list]; } catch (e) { continue; }
        const now = new Set();
        for (const x of list) {
          if (!x || !x.id) continue;
          // se foi o próprio StarkOS que mandou instalar, já aparece lá (não repete)
          if ([...downloads.values()].some(d => d.kind === 'app' && (d.storeId === x.id || d.pkg === x.id) && d.state !== 'concluido')) continue;
          const famFull = String(x.fam || '');
          // peças internas do Windows/Store se atualizando sozinhas não são download do João
          if (/^(Microsoft\.(StorePurchaseApp|WindowsStore|DesktopAppInstaller|Services\.Store\.Engagement|VCLibs|NET\.|UI\.Xaml|WindowsAppRuntime)|MicrosoftCorporationII\.WinAppRuntime)/i.test(famFull)) continue;
          const stRaw = String(x.state || '');
          // ReadyToDownload = só na fila da Store (contém "Download", mas nada está baixando)
          const st = /Completed/i.test(stRaw) ? 'concluido' : /Paused/i.test(stRaw) ? 'pausado' : /Error|Canceled/i.test(stRaw) ? 'erro' : /Install|Restoring/i.test(stRaw) ? 'instalando' : /ReadyToDownload|Pending|Queued/i.test(stRaw) ? 'na fila' : /Download/i.test(stRaw) ? 'baixando' : 'na fila';
          // fantasma: sem nenhum byte real (a Store usa total=1 como placeholder) não vira download ativo;
          // quando o download de verdade começar (tamanho/progresso real), ele aparece
          const semBytes = !(x.done > 0) && !(x.total > 1024) && !(x.pct > 0);
          if (semBytes && (st === 'na fila' || st === 'baixando')) { const p0 = downloads.get('ms:' + x.id); if (p0 && p0.state !== 'concluido') downloads.delete('ms:' + x.id); continue; }
          const id = 'ms:' + x.id; now.add(id);
          const known = STORE_APPS.find(a => a[1] === x.id);
          const fam = famFull.split('_')[0].split('.').pop().replace(/UWP$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2');
          const prev = downloads.get(id);
          if (st === 'concluido' && prev && prev.state !== 'concluido') { storeCache = null; libChanged(); }
          if (st === 'concluido' && prev && prev.state !== 'concluido') notice('Download concluído', (prev.name || fam) + ((x.total || prev.total) ? ' · ' + fmtBytes(x.total || prev.total) : '') + ' — já está na tela inicial');
          if (st === 'concluido' && !prev) continue;
          extSet(id, { kind: 'ms', name: (known && known[0]) || fam || 'App da Microsoft Store', src: 'Microsoft Store', img: '', state: st, done: x.done || 0, total: x.total || 0, percent: Math.round(x.pct || 0), msg: st === 'erro' ? 'A Microsoft Store não conseguiu terminar' : '' });
        }
        for (const id of msSeen) if (!now.has(id)) { const d = downloads.get(id); if (d && d.state !== 'concluido') { d.state = 'concluido'; d.percent = 100; } }
        msSeen = now; dlSend();
      }
    });
    storeDlProc.on('exit', code => { storeDlProc = null; if (code === 1) storeDlFails = 99; else storeDlFails++; if (!quitting) setTimeout(startStoreDl, 30000); });
  } catch (e) { log('downloads da Store: ' + e); }
}
// o jogo funciona com controle? (Steam informa; os outros vêm da lista do StarkOS)
const ctrlCache = {};
ipcMain.handle('ctrl:for', async (e, id, name, art) => {
  const k = id + '|' + name; if (k in ctrlCache) return ctrlCache[k];
  let r = null;
  try {
    const sid = (String(id).match(/^steam:(\d+)/) || [])[1] || (String(art || '').match(/steam\/apps\/(\d+)\//) || [])[1];
    if (sid) {
      const j = await getJson(`${STEAM}/api/appdetails?appids=${sid}&cc=br&l=portuguese`, 7 * 86400000);
      const d = j[sid] && j[sid].success && j[sid].data;
      if (d) { const cats = (d.categories || []).map(c => c.id); r = d.controller_support === 'full' || cats.includes(28) ? 'sim' : d.controller_support === 'partial' || cats.includes(18) ? 'parcial' : 'nao'; }
    }
    if (!r) { const n = x => String(x).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''); const g = OTHER_GAMES.find(x => n(x[0]) === n(name) || (n(name).startsWith(n(x[0])) && n(x[0]).length >= 5)); if (g) r = g[5]; }
  } catch (er) {}
  ctrlCache[k] = r; return r;
});
// relatório de problemas: o registro do StarkOS + informações do PC (sem senhas e sem nada pessoal)
ipcMain.handle('report:save', () => makeReport('pedido pelo usuário', app.getPath('downloads')));
async function makeReport(reason, folder) {
  try {
    let reg = ''; try { reg = fs.readFileSync(path.join(app.getPath('userData'), 'registro.txt'), 'utf8'); } catch (e) {}
    reg = reg.split(/\r?\n/).slice(-3000).join('\n');
    // tira qualquer coisa que pareça e-mail ou senha
    reg = reg.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '(e-mail)').replace(/(senha|password|pw)\s*[:=]\s*\S+/gi, '$1: (escondido)');
    const g = gameInfo();
    const info = [
      'StarkOS ' + app.getVersion() + ' · relatório de ' + new Date().toLocaleString('pt-BR'),
      'Motivo: ' + reason,
      'Últimos problemas percebidos: ' + (readJson(path.join(ud(), 'problemas.json'), []).slice(-10).map(x => x.when + ' ' + x.what).join(' | ') || 'nenhum'),
      'Windows: ' + os.release() + ' · ' + os.arch() + ' · memória ' + Math.round(os.totalmem() / 1073741824) + ' GB · processador ' + ((os.cpus()[0] || {}).model || '?'),
      'Tela: ' + (() => { try { const d = require('electron').screen.getPrimaryDisplay(); return d.size.width + 'x' + d.size.height + ' zoom ' + d.scaleFactor; } catch (e) { return '?'; } })(),
      'Permissão de administrador: ' + ((await adminReady()) ? 'sim' : 'não') + ' · ajudante: ' + (helperPid ? 'administrador' : helper ? 'normal' : 'parado') + ' (' + (helperKind || '?') + ') · isolamento do controle: ' + (hidApi ? JSON.stringify(hidApi.status()) : 'desligado'),
      'Jogo aberto: ' + (g.game ? (g.title || g.id) : 'nenhum'),
      'Downloads: ' + [...downloads.values()].map(d => d.name + ' (' + d.kind + ', ' + d.state + ', ' + (d.percent || 0) + '%)').join('; '),
      '', '----- registro -----', reg
    ].join('\n');
    const name = 'StarkOS-relatorio-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.txt';
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, name), info, 'utf8');
    log('relatório salvo: ' + name);
    return { name };
  } catch (e) { log('relatório: ' + e); return null; }
}
// ===== Envio automático dos relatórios pro GitHub (lista de problemas do projeto StarkOS) =====
// a chave fica só neste PC, guardada pelo Windows (nunca vai pro código do StarkOS)
const GH_REPO = 'InJohnmusX/starkos';
function ghKeyFile() { return path.join(ud(), 'github-chave.bin'); }
function ghKey() { try { const { safeStorage } = require('electron'); return safeStorage.decryptString(fs.readFileSync(ghKeyFile())); } catch (e) { return null; } }
async function ghCheck(key) {
  try { const r = await net.fetch('https://api.github.com/repos/' + GH_REPO + '/issues?per_page=1', { headers: { Authorization: 'Bearer ' + key, 'User-Agent': 'StarkOS', Accept: 'application/vnd.github+json' } }); return r.ok; } catch (e) { return false; }
}
let ghSentToday = { day: '', n: 0 };
async function ghSend(title, body) {
  const key = ghKey(); if (!key) return false;
  const day = new Date().toDateString(); if (ghSentToday.day !== day) ghSentToday = { day, n: 0 };
  if (ghSentToday.n >= 20) return false; // no máximo 20 por dia
  try {
    const r = await net.fetch('https://api.github.com/repos/' + GH_REPO + '/issues', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'User-Agent': 'StarkOS', Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '[Relatório automático] ' + String(title).slice(0, 180), body: '```\n' + String(body).replace(/```/g, "'''").slice(-60000) + '\n```' }) });
    if (r.ok) { ghSentToday.n++; log('relatório enviado pro GitHub'); return true; }
    log('GitHub recusou o relatório: ' + r.status);
  } catch (e) { log('relatório não foi pro GitHub: ' + e); }
  return false;
}
ipcMain.handle('gh:get', () => !!ghKey());
ipcMain.handle('gh:set', async (e, key) => {
  if (!key) { try { fs.unlinkSync(ghKeyFile()); } catch (er) {} return 'off'; }
  key = String(key).trim();
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(key)) return 'formato';
  if (!(await ghCheck(key))) return 'recusada';
  try { const { safeStorage } = require('electron'); fs.writeFileSync(ghKeyFile(), safeStorage.encryptString(key)); } catch (er) { return 'erro'; }
  // manda um teste de verdade: se a chave só tiver "Read-only", aqui ela falha e o StarkOS avisa
  const ok = await ghSend('Teste: StarkOS conectado', 'StarkOS ' + app.getVersion() + ' conectado. A partir de agora os relatórios chegam aqui sozinhos.');
  if (!ok) { try { fs.unlinkSync(ghKeyFile()); } catch (er) {} return 'semescrita'; }
  return 'ok';
});
ipcMain.handle('gh:clip', () => { try { return require('electron').clipboard.readText().trim(); } catch (e) { return ''; } });
ipcMain.handle('gh:sendNow', async () => {
  const folder = path.join(app.getPath('downloads'), 'StarkOS-relatorios');
  const r = await makeReport('enviado pelo usuário', folder); if (!r) return false;
  return ghSend('Relatório enviado pelo João', fs.readFileSync(path.join(folder, r.name), 'utf8'));
});
// ===== Perceber problemas sozinho: salva o relatório e avisa na tela =====
const lastProblem = {}; let lastProblemNotice = 0;
async function problem(what, detail) {
  try {
    const sig = String(what).slice(0, 80), now = Date.now();
    log('PROBLEMA: ' + what + (detail ? ' · ' + String(detail).slice(0, 500) : ''));
    if (quitting || (lastProblem[sig] && now - lastProblem[sig] < 10 * 60000)) return; // o mesmo problema só uma vez a cada 10 min
    const f = path.join(ud(), 'problemas.json'), list = readJson(f, []);
    // o mesmo problema de ontem não vira aviso + relatório de novo a cada
    // abertura/atualização (24 h por assinatura; erro NOVO continua avisando)
    if (list.some(p => p.what === sig && now - (p.ts || 0) < 24 * 3600000)) { lastProblem[sig] = now; return; }
    lastProblem[sig] = now;
    list.push({ when: new Date().toLocaleString('pt-BR'), ts: now, what: sig }); writeJson(f, list.slice(-30));
    const folder = path.join(app.getPath('downloads'), 'StarkOS-relatorios');
    const r = await makeReport(what, folder);
    // guarda só os 10 relatórios mais novos
    try { fs.readdirSync(folder).filter(x => x.startsWith('StarkOS-relatorio')).sort().reverse().slice(10).forEach(x => fs.unlinkSync(path.join(folder, x))); } catch (e) {}
    let sent = false;
    if (r) { try { sent = await ghSend(what, fs.readFileSync(path.join(folder, r.name), 'utf8')); } catch (e) {} }
    if (r && now - lastProblemNotice > 2 * 60000) { lastProblemNotice = now; notice('Algo deu errado', sent ? what + '. O relatório já foi enviado sozinho: é só me falar "deu problema".' : what + '. O relatório já foi salvo em Downloads > StarkOS-relatorios.'); }
  } catch (e) {}
}
ipcMain.handle('problem', (e, what, detail) => problem(String(what || 'Erro na tela do StarkOS'), detail));
ipcMain.handle('report:openDl', async () => {
  const exe = path.join(process.env.windir || 'C:' + String.fromCharCode(92) + 'Windows', 'explorer.exe');
  if (!(await explorerRunning())) { spawn(exe, [], { detached: true, stdio: 'ignore' }).unref(); for (let i = 0; i < 20 && !(await explorerRunning()); i++) await new Promise(r => setTimeout(r, 500)); await new Promise(r => setTimeout(r, 2000)); }
  sendCmd('launch|app'); spawn(exe, [app.getPath('downloads')], { detached: true, stdio: 'ignore' }).unref();
});
ipcMain.handle('dl:hide', (e, id) => { extHiddenLoad(); extHidden.add(id); extHiddenSave(); downloads.delete(id); dlSend(); });
ipcMain.handle('dl:clear', () => { extHiddenLoad(); for (const [k, d] of downloads) if (d.state === 'concluido' || ((d.kind === 'ms' || d.kind === 'web') && !d.done && !(d.total > 1024))) { if (d.kind === 'ms' || d.kind === 'web' || d.kind === 'arc') extHidden.add(k); downloads.delete(k); } extHiddenSave(); dlSave(); dlSend(); });
ipcMain.handle('dl:list', () => { scanArchives(); return [...downloads.values()].map(pub); });
// ===================== Descompactar na aba Downloads =====================
// Arquivo compactado que o jogador baixou (zip/rar/7z...) aparece na aba
// Downloads com botão "Descompactar": o StarkOS usa o 7-Zip do PC, mostra o
// progresso e deixa o resultado numa pasta ao lado, sem apagar o original.
// Segurança: lista o conteúdo antes e recusa caminho que sai da pasta
// (../, absoluto), total absurdo (zip bomb) e nunca sobrescreve pasta que
// já existe. Arquivo com senha pede a senha na tela do StarkOS (teclado do
// controle): ela vive só na memória desta tentativa — nunca em config,
// registro, log ou downloads.json — e some depois do uso.
const ARC_EXT = /\.(zip|rar|7z|tar|tgz|gz|bz2|xz|cab|zst)$/i;
const ARC_JOGO = /\.(iso|cue|bin|chd|cso|xci|nsp|wbfs|gcm|rvz|wbfs|nes|smc|sfc|gba|gb|gbc|nds|n64|z64|v64|pbp)$/i;
function acha7z() {
  const cand = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], 'C:\\Program Files'].filter(Boolean)
    .map(b => path.join(b, '7-Zip', '7z.exe'));
  for (const c of cand) { try { if (fs.existsSync(c)) return c; } catch (e) {} }
  return null;
}
function scanArchives() {
  if (process.platform !== 'win32') return;
  extHiddenLoad();
  let mudou = false;
  try {
    const dir = app.getPath('downloads');
    const arquivos = fs.readdirSync(dir)
      .filter(f => ARC_EXT.test(f) && !PART.test(f))
      .map(f => { try { const st = fs.statSync(path.join(dir, f)); return st.isFile() ? { f, st } : null; } catch (e) { return null; } })
      .filter(Boolean).sort((a, b) => b.st.mtimeMs - a.st.mtimeMs).slice(0, 30);
    const vivos = new Set();
    for (const { f, st } of arquivos) {
      if (Date.now() - st.mtimeMs < 3000) continue; // ainda pode estar baixando/gravando
      const id = 'arc:' + f + ':' + st.size + ':' + Math.round(st.mtimeMs);
      vivos.add(id);
      if (extHidden.has(id)) continue;
      const existente = downloads.get(id);
      if (existente) {
        // item preso em "compactado" mas o jogo ja foi descompactado/movido
        // (ex.: downloads.json vazio ou limpo): vira concluido/Abrir jogo,
        // nunca pede pra descompactar de novo
        if (existente.state === 'compactado' && Date.now() - (existente._chk || 0) > 60000) {
          existente._chk = Date.now();
          if (adotarJaDescompactado(existente, dir)) { mudou = true; dlSave(); }
        }
        continue;
      }
      const item = { id, kind: 'arc', name: f, src: 'Pasta Downloads', img: '', state: 'compactado', percent: 0, done: st.size, total: st.size, speed: 0, started: st.mtimeMs, file: path.join(dir, f), _chk: Date.now() };
      downloads.set(id, item);
      if (adotarJaDescompactado(item, dir)) dlSave();
      mudou = true;
    }
    for (const [id, d] of [...downloads]) {
      if (d.kind === 'arc' && d.state === 'compactado' && !vivos.has(id)) { downloads.delete(id); mudou = true; }
    }
  } catch (e) {}
  if (mudou) dlSend();
}

// Arquivo compactado cujo jogo JA foi descompactado (pasta ao lado em
// Downloads ou ROM ja na pasta do sistema em Documentos\Jogos StarkOS)
// nao pede "Descompactar" de novo: o item nasce concluido, com Abrir jogo.
// Re-descompactar so como opcao secundaria explicita na tela.
function adotarJaDescompactado(d, dirDownloads) {
  try {
    const base = d.name.replace(/(\.tar)?\.[^.]+$/i, '');
    for (let n = 1; n <= 5; n++) {
      const dest = path.join(dirDownloads, n === 1 ? base : base + ' (' + n + ')');
      if (!fs.existsSync(dest) || !fs.statSync(dest).isDirectory()) continue;
      const pacote = detectarJogoPacote(dest, d.name);
      if (pacote && !pacote.tipo) {
        d.state = 'concluido'; d.percent = 100; d.dest = dest; d.finished = d.finished || Date.now();
        d.jogo = { plataforma: pacote.plataforma, sistema: pacote.sistema, emulador: pacote.emulador, nome: pacote.nome, tamanho: pacote.tamanho, outros: pacote.outros };
        if (pacote.capa) d.img = pacote.capa;
        d.msg = 'Jogo pronto em ' + caminhoBonito(dest) + ' — já estava descompactado, não precisa descompactar de novo. Aperte Abrir jogo pra jogar no ' + pacote.emulador + '. O arquivo compactado original continua em Downloads.';
        log('ja descompactado (pasta ao lado): ' + d.name + ' -> ' + dest);
        return true;
      }
      if (pacote && pacote.tipo) {
        d.state = 'concluido'; d.percent = 100; d.dest = dest; d.finished = d.finished || Date.now();
        d.jogo = { tipo: pacote.tipo, plataforma: pacote.plataforma, sistema: pacote.sistema, emulador: '', nome: pacote.nome, tamanho: pacote.tamanho, patchNome: pacote.patchNome, serial: pacote.serial, outros: pacote.outros };
        if (pacote.capa) d.img = pacote.capa;
        d.msg = pacote.tipo === 'patch'
          ? 'É um patch, falta a ISO original: já estava descompactado em ' + caminhoBonito(dest) + ', não precisa descompactar de novo.'
          : 'É a pasta do disco, falta a imagem: já estava descompactado em ' + caminhoBonito(dest) + ', não precisa descompactar de novo.';
        log('ja descompactado (' + pacote.tipo + '): ' + d.name + ' -> ' + dest);
        return true;
      }
    }
    // jogo ja movido pra pasta do sistema (fluxo automatico/manual):
    // casa pelo nome do compactado com a ROM que ja esta la
    const achado = localizarJogoMovido(d);
    if (achado) {
      d.state = 'concluido'; d.percent = 100; d.finished = d.finished || Date.now();
      adotarJogoMovido(d, achado);
      d.msg = 'Jogo pronto em ' + caminhoBonito(achado.dest) + ' — já estava descompactado, não precisa descompactar de novo. Aperte Abrir jogo pra jogar no ' + achado.jogo.emulador + '. O arquivo compactado original continua em Downloads.';
      return true;
    }
  } catch (e) { log('ja descompactado? ' + d.name + ': ' + e); }
  return false;
}
setInterval(scanArchives, 15000);
let arcBusy = false;
function arcErro(d, msg) { d.state = 'erro'; d.msg = msg; d.percent = 0; log('descompactar ' + d.name + ': ' + msg); dlSend(); }
function arcPedeSenha(d, errada) {
  d.state = 'senha'; d.percent = 0; d.senhaErro = !!errada; d.senhaPedido = Date.now();
  d.msg = errada ? 'Senha errada: tente de novo (o arquivo continua em Downloads)' : 'Este arquivo tem senha: digite no teclado do StarkOS pra descompactar';
  log('descompactar ' + d.name + (errada ? ': senha errada, pedindo de novo' : ': arquivo com senha, pedindo na tela'));
  dlSend();
}
// ---- Jogo dentro do pacote descompactado: detectar plataforma, achar o
// emulador e abrir direto em tela cheia ("Abrir jogo" na aba Downloads).
// Tudo continua junto na pasta do pacote (mod, capas, saves, .cue/.bin):
// nada é movido, separado ou apagado, e executável/mod do pacote NUNCA roda
// — só o emulador conhecido, sem shell, com a ROM validada dentro da pasta.
const fmtBytes = b => !b ? '' : b >= 1073741824 ? (b / 1073741824).toFixed(1).replace('.', ',') + ' GB' : b >= 1048576 ? Math.round(b / 1048576) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const dentroDe = (filho, pai) => {
  const rel = path.relative(path.resolve(pai), path.resolve(filho));
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
};
const EMU_EXE = { // emulador -> nomes de .exe aceitos (whitelist)
  'PCSX2': ['pcsx2-qt.exe', 'pcsx2.exe'],
  'PPSSPP': ['ppssppwindows64.exe', 'ppssppwindows.exe'],
  'Dolphin': ['dolphin.exe'],
  'mGBA': ['mgba.exe'],
  'RetroArch': ['retroarch.exe']
};
const pastaJogosStark = () => path.join(app.getPath('documents'), 'Jogos StarkOS');
const pastaBiosStark = () => path.join(pastaJogosStark(), 'BIOS');
// caminho como o jogador conhece (mensagem nunca mente sobre onde o jogo está)
function caminhoBonito(p) {
  const r = path.resolve(p);
  const dl = app.getPath('downloads'), docs = app.getPath('documents');
  if (dentroDe(r, dl)) return 'Downloads\\' + path.relative(dl, r);
  if (dentroDe(r, docs)) return 'Documentos\\' + path.relative(docs, r);
  return r;
}
const normNomeJogo = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
// lista arquivos de uma pasta sem seguir link simbólico e sem sair dela
function listarPacote(raiz, max) {
  const out = [], pilha = [{ dir: raiz, d: 0 }];
  while (pilha.length && out.length < (max || 20000)) {
    const { dir, d } = pilha.pop();
    let itens; try { itens = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { continue; }
    for (const it of itens) {
      if (it.isSymbolicLink()) continue;
      const p = path.join(dir, it.name);
      if (it.isDirectory()) { if (d < 6) pilha.push({ dir: p, d: d + 1 }); continue; }
      if (!it.isFile()) continue;
      try { out.push({ p, nome: it.name, rel: path.relative(raiz, p), size: fs.statSync(p).size }); } catch (e) {}
    }
  }
  return out;
}
// ISO pode ser PS2, PSP ou GameCube/Wii: desambigua pelo conteúdo (magic do
// disco GC/Wii e marcadores ISO9660 no começo), depois nome/pasta, depois
// tamanho (UMD do PSP tem no máximo ~1,8 GB; disco GC/Wii tem tamanho fixo).
function farejaIso(file, size, dica) {
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(Math.min(size, 8 * 1048576));
    fs.readSync(fd, buf, 0, buf.length, 0); fs.closeSync(fd);
    const magic = (off, bytes) => bytes.every((b, i) => buf[off + i] === b);
    if (magic(0x1c, [0xc2, 0x33, 0x9f, 0x3d]) || magic(0x18, [0x5d, 0x1c, 0x9e, 0xa3])) return 'gcwii';
    const txt = buf.toString('latin1').toUpperCase();
    if (txt.includes('PSP_GAME') || txt.includes('UMD_DATA.BIN') || txt.includes('PSP GAME')) return 'psp';
    if (txt.includes('SYSTEM.CNF') && /(SLUS|SCUS|SLES|SCES|SLPS|SCPS|SLPM|SCAJ|SLKA)[_ ]?\d/.test(txt)) return 'ps2';
    if (txt.includes('SYSTEM.CNF')) return 'ps2';
  } catch (e) {}
  if (/\bpsp\b|playstation portable/i.test(dica)) return 'psp';
  if (/\bps2\b|playstation ?2/i.test(dica)) return 'ps2';
  if (/gamecube|game cube|\bwii\b|\bgc\b/i.test(dica)) return 'gcwii';
  if (size === 1459978240 || size === 4699979776 || size === 8511160320) return 'gcwii';
  return size > 2 * 1073741824 ? 'ps2' : 'psp'; // sem marcador: UMD não passa de ~1,8 GB
}
const PLATAFORMA = {
  ps2: { sistema: 'PlayStation 2', emulador: 'PCSX2' },
  psp: { sistema: 'PSP', emulador: 'PPSSPP' },
  gcwii: { sistema: 'GameCube/Wii', emulador: 'Dolphin' },
  gba: { sistema: 'Game Boy Advance', emulador: 'mGBA' },
  gb: { sistema: 'Game Boy', emulador: 'mGBA' },
  retro: { sistema: 'Retrô', emulador: 'RetroArch' }
};
// acha o jogo principal do pacote + capa; devolve null se não parece jogo
// Capa de pacote em scan aberto (frente+verso lado a lado, imagem bem larga):
// o tile mostra SO a capa da frente. Recorta a metade frontal (direita, o
// padrao de scan de caixa) pra capa-frente.jpg ao lado, uma vez, sem apagar
// nem alterar o original. Se ja existe capa-frente, usa ela.
function capaSoFrente(capaPath) {
  try {
    const dir = path.dirname(capaPath);
    const frente = path.join(dir, 'capa-frente.jpg');
    if (/capa-frente\./i.test(path.basename(capaPath))) return pathToFileURL(capaPath).href;
    if (fs.existsSync(frente)) return pathToFileURL(frente).href;
    const img = nativeImage.createFromPath(capaPath);
    if (img.isEmpty()) return pathToFileURL(capaPath).href;
    const { width, height } = img.getSize();
    if (!width || !height || width / height < 1.25) return pathToFileURL(capaPath).href; // capa normal, nao mexe
    const metade = Math.floor(width / 2);
    const recorte = img.crop({ x: width - metade, y: 0, width: metade, height });
    fs.writeFileSync(frente, recorte.toJPEG(90));
    log('capa frente+verso recortada pra capa-frente.jpg (' + width + 'x' + height + ' -> so a frente)');
    return pathToFileURL(frente).href;
  } catch (e) { return pathToFileURL(capaPath).href; }
}
function detectarJogoPacote(dest, nomePacote) {
  const arquivos = listarPacote(dest);
  if (!arquivos.length) return null;
  const temCue = new Set(arquivos.filter(a => /\.cue$/i.test(a.nome)).map(a => a.p.replace(/\.cue$/i, '').toLowerCase()));
  const candidatos = [];
  for (const a of arquivos) {
    const ext = path.extname(a.nome).toLowerCase().slice(1);
    const dica = nomePacote + ' ' + a.rel;
    let plat = null, pontos = 0;
    if (ext === 'cso' || ext === 'pbp') { plat = 'psp'; pontos = 100; }
    else if (['wbfs', 'rvz', 'gcm', 'gcz', 'wad'].includes(ext)) { plat = 'gcwii'; pontos = 100; }
    else if (ext === 'gba') { plat = 'gba'; pontos = 100; }
    else if (ext === 'gb' || ext === 'gbc') { plat = 'gb'; pontos = 100; }
    else if (['nes', 'fds', 'smc', 'sfc', 'nds', 'n64', 'z64', 'v64', 'md', 'gen', 'smd', 'gg', 'sms', 'pce'].includes(ext)) { plat = 'retro'; pontos = 100; }
    else if (ext === 'chd') { plat = /\bpsp\b/i.test(dica) ? 'psp' : 'ps2'; pontos = 90; }
    else if (ext === 'iso' || ext === 'img') { plat = farejaIso(a.p, a.size, dica); pontos = 90; }
    else if (ext === 'cue') { plat = /\bps2\b|playstation ?2|(SLUS|SCUS|SLES|SCES|SLPS|SCPS)[_ ]?\d/i.test(dica) ? 'ps2' : 'retro'; pontos = 80; }
    else if (ext === 'bin' && a.size > 10 * 1048576 && !temCue.has(a.p.replace(/\.bin$/i, '').toLowerCase())) {
      // .bin solto grande com serial de PS2 no nome é imagem de PS2, não retrô
      if (/(SLUS|SCUS|SLES|SCES|SLPS|SCPS)[_ ]?\d/i.test(dica) || (/\bps2\b|playstation ?2/i.test(dica) && a.size > 300 * 1048576)) { plat = 'ps2'; pontos = 70; }
      else { plat = 'retro'; pontos = 40; }
    }
    if (plat) candidatos.push({ ...a, plat, pontos });
  }
  if (!candidatos.length) {
    // Pasta com os arquivos soltos do disco (SYSTEM.CNF + executável com
    // serial tipo SCUS_973.99) NÃO é imagem: o PCSX2 não abre pasta solta.
    // Explica que falta a ISO/CHD em vez de "jogo não conhecido".
    const temCnf = arquivos.some(a => /^system\.cnf$/i.test(a.nome));
    const serial = arquivos.find(a => /^(SLUS|SCUS|SLES|SCES|SLPS|SCPS|SLPM|SCAJ|SLKA)[_. ]?\d{3}[_. ]?\d{2}/i.test(a.nome));
    if (temCnf && serial) {
      const capasD = arquivos.filter(a => /\.(jpe?g|png|webp)$/i.test(a.nome) && a.size >= 15000 && a.size <= 12 * 1048576).sort((x, y) => y.size - x.size);
      return {
        tipo: 'pasta-disco', plataforma: 'ps2', sistema: 'PlayStation 2 (pasta do disco)', emulador: '',
        nome: path.basename(dest).replace(/[._]+/g, ' ').trim() || serial.nome, serial: serial.nome,
        tamanho: arquivos.reduce((t, a) => t + a.size, 0),
        capa: capasD.length ? pathToFileURL(capasD[0].p).href : '',
        outros: arquivos.length - 1, varios: 1
      };
    }
    // Pacote só com .xdelta é PATCH (ex.: tradução), não o jogo: sem a ISO
    // original ele não abre em emulador nenhum. Devolve tipo 'patch' pra
    // tela explicar isso em vez de fingir que é jogo ou não mostrar nada.
    // O StarkOS não executa DeltaPatcher/exe do pacote nem baixa ISO.
    const patches = arquivos.filter(a => /\.xdelta$/i.test(a.nome)).sort((x, y) => y.size - x.size);
    if (!patches.length) return null;
    const capasP = arquivos.filter(a => /\.(jpe?g|png|webp)$/i.test(a.nome) && a.size >= 15000 && a.size <= 12 * 1048576)
      .sort((x, y) => y.size - x.size);
    return {
      tipo: 'patch', plataforma: 'patch', sistema: 'Patch — falta a ISO original', emulador: '',
      nome: path.basename(patches[0].nome, path.extname(patches[0].nome)).replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim() || patches[0].nome,
      patchNome: patches[0].nome, tamanho: patches[0].size,
      capa: capasP.length ? pathToFileURL(capasP[0].p).href : '',
      outros: arquivos.length - 1, varios: patches.length
    };
  }
  candidatos.sort((x, y) => y.pontos - x.pontos || y.size - x.size);
  const rom = candidatos[0];
  // capa/foto do pacote: nome de capa ganha; senão a maior imagem razoável
  const capas = arquivos.filter(a => /\.(jpe?g|png|webp)$/i.test(a.nome) && a.size >= 15000 && a.size <= 12 * 1048576)
    .map(a => ({ ...a, nota: (/capa-frente/i.test(a.nome) ? 2e12 : /cover|capa|box|front|poster|artwork|thumb/i.test(a.nome) ? 1e12 : 0) + Math.min(a.size, 4 * 1048576) }))
    .sort((x, y) => y.nota - x.nota);
  const info = PLATAFORMA[rom.plat];
  return {
    plataforma: rom.plat, sistema: info.sistema, emulador: info.emulador,
    nome: nomeJogoEmu(path.basename(rom.nome, path.extname(rom.nome)).replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim()) || rom.nome,
    romFile: rom.p, romNome: rom.nome, tamanho: rom.size,
    capa: capas.length ? capaSoFrente(capas[0].p) : '',
    outros: arquivos.length - 1, // mod/capas/saves/.cue/.bin: ficam juntos na pasta
    varios: candidatos.length
  };
}
// Fluxo automático (pedido do João): descompactou um jogo reconhecido, o
// pacote INTEIRO vai sozinho pra pasta da plataforma em
// Documentos\Jogos StarkOS e ele só aperta "Abrir jogo". Patch, pasta do
// disco, executável suspeito e desconhecido NUNCA são movidos como jogo.
// O compactado original fica em Downloads (nunca apagado sem ele pedir).
const PASTA_PLATAFORMA = { ps2: 'PS2', psp: 'PSP', gcwii: 'GameCube-Wii', gba: 'GBA', gb: 'GBA', retro: 'Retro' };
function moverPacoteJogo(dest, pacote) {
  const sub = PASTA_PLATAFORMA[pacote && pacote.plataforma];
  if (!sub || (pacote && pacote.tipo)) return { dest, moveu: false };
  const origem = path.resolve(dest);
  const pastaPlat = path.join(pastaJogosStark(), sub);
  if (dentroDe(origem, pastaPlat)) return { dest: origem, moveu: false, jaEstava: true }; // já está na pasta certa
  if (!dentroDe(origem, app.getPath('downloads')) && !dentroDe(origem, pastaJogosStark())) {
    throw new Error('origem fora de Downloads/Jogos StarkOS');
  }
  fs.mkdirSync(pastaPlat, { recursive: true });
  const base = path.basename(origem) || 'jogo';
  let alvo = path.join(pastaPlat, base), n = 2;
  while (fs.existsSync(alvo)) alvo = path.join(pastaPlat, base + ' (' + (n++) + ')'); // nunca sobrescreve
  try {
    fs.renameSync(origem, alvo); // mesmo disco: instantâneo, sem duplicar GBs
  } catch (e) {
    // disco diferente ou rename recusado: copia, confere e só então apaga a origem
    const antes = listarPacote(origem);
    const totalAntes = antes.reduce((t, a) => t + a.size, 0);
    fs.cpSync(origem, alvo, { recursive: true, errorOnExist: true });
    const depois = listarPacote(alvo);
    const totalDepois = depois.reduce((t, a) => t + a.size, 0);
    if (depois.length !== antes.length || totalDepois !== totalAntes) {
      try { fs.rmSync(alvo, { recursive: true, force: true }); } catch (e2) {}
      throw new Error('cópia não conferiu (' + depois.length + '/' + antes.length + ' arquivos)');
    }
    fs.rmSync(origem, { recursive: true, force: true });
  }
  return { dest: alvo, moveu: true };
}
// procura o emulador onde eles ficam (AppData\Local\Emuladores) e, como
// reserva, nas pastas de programas; só .exe da whitelist, sem seguir link
function acharEmulador(nome) {
  const exes = EMU_EXE[nome] || [];
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const raizes = [
    { dir: path.join(local, 'Emuladores'), prof: 3 },
    { dir: local, prof: 2 },
    { dir: process.env.ProgramFiles || 'C:\\Program Files', prof: 2 },
    { dir: process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', prof: 2 }
  ];
  for (const { dir, prof } of raizes) {
    if (!fs.existsSync(dir)) continue;
    const pilha = [{ dir, d: 0 }]; let vistos = 0;
    while (pilha.length && vistos < 20000) {
      const cur = pilha.pop();
      let itens; try { itens = fs.readdirSync(cur.dir, { withFileTypes: true }); } catch (e) { continue; }
      for (const it of itens) {
        vistos++;
        if (it.isSymbolicLink()) continue;
        if (it.isFile() && exes.includes(it.name.toLowerCase())) return path.join(cur.dir, it.name);
        if (it.isDirectory() && cur.d < prof && !/^(node_modules|\.git|cache|temp|tmp)$/i.test(it.name)) pilha.push({ dir: path.join(cur.dir, it.name), d: cur.d + 1 });
      }
    }
  }
  return null;
}
// BIOS do PS2: a do João fica em Documentos\Jogos StarkOS\BIOS (nunca
// baixamos BIOS). Também aceita a que já estiver na pasta do próprio PCSX2.
function temBiosPs2(emuExe) {
  const valida = dir => {
    try {
      return fs.readdirSync(dir).some(f => {
        if (!/\.(bin|rom|nvm)$/i.test(f) && !/bios/i.test(f)) return false;
        try { const st = fs.statSync(path.join(dir, f)); return st.isFile() && st.size >= 512 * 1024; } catch (e) { return false; }
      });
    } catch (e) { return false; }
  };
  if (valida(pastaBiosStark())) return true;
  if (emuExe && valida(path.join(path.dirname(emuExe), 'bios'))) return true;
  if (valida(path.join(app.getPath('documents'), 'PCSX2', 'bios'))) return true;
  return false;
}
const RETRO_CORES = {
  nes: 'fceumm_libretro.dll', fds: 'fceumm_libretro.dll', smc: 'snes9x_libretro.dll', sfc: 'snes9x_libretro.dll',
  gb: 'mgba_libretro.dll', gbc: 'mgba_libretro.dll', gba: 'mgba_libretro.dll', nds: 'melonds_libretro.dll',
  n64: 'mupen64plus_next_libretro.dll', z64: 'mupen64plus_next_libretro.dll', v64: 'mupen64plus_next_libretro.dll',
  md: 'genesis_plus_gx_libretro.dll', gen: 'genesis_plus_gx_libretro.dll', smd: 'genesis_plus_gx_libretro.dll',
  gg: 'genesis_plus_gx_libretro.dll', sms: 'genesis_plus_gx_libretro.dll', pce: 'mednafen_pce_fast_libretro.dll',
  cue: 'pcsx_rearmed_libretro.dll', bin: 'pcsx_rearmed_libretro.dll'
};

// O jogador pode transferir o jogo descompactado pra pasta do sistema
// (Documentos\Jogos StarkOS\PS2 etc.) — o caminho gravado em downloads.json
// fica velho e o "Abrir jogo" dizia que não achou nada na pasta antiga.
// Antes de desistir, procura a ROM de verdade nos lugares conhecidos,
// casando pelo tamanho exato gravado e/ou pelo nome; achando, atualiza o
// caminho gravado e a mensagem passa a mostrar onde o jogo está de verdade.
const EXT_ROM = /\.(iso|img|chd|cso|pbp|wbfs|rvz|gcm|gcz|wad|gba|gb|gbc|nes|fds|smc|sfc|nds|n64|z64|v64|md|gen|smd|gg|sms|pce|cue|bin)$/i;
function localizarJogoMovido(d) {
  const esperado = d.jogo || {};
  const nomeEsp = normNomeJogo(esperado.nome || String(d.name || '').replace(/\.[a-z0-9]+$/i, ''));
  const tamEsp = +esperado.tamanho || 0;
  const raizes = ['PS2', 'PSP', 'GameCube-Wii', 'GBA', 'Retro'].map(x => path.join(pastaJogosStark(), x));
  raizes.push(pastaJogosStark(), app.getPath('downloads'));
  let melhor = null;
  for (const raiz of raizes) {
    if (!fs.existsSync(raiz)) continue;
    // na raiz de Jogos StarkOS não desce em Backups/Saves/BIOS (não é jogo)
    const arquivos = listarPacote(raiz, 4000).filter(a =>
      EXT_ROM.test(a.nome) && !/\\(Backups|Saves|BIOS)\\/i.test(a.p));
    for (const a of arquivos) {
      const nomeArq = normNomeJogo(path.basename(a.nome, path.extname(a.nome)));
      let nota = 0;
      if (tamEsp && a.size === tamEsp) nota += 100;
      if (nomeEsp && nomeArq === nomeEsp) nota += 80;
      else if (nomeEsp && nomeArq && (nomeArq.includes(nomeEsp) || nomeEsp.includes(nomeArq))) nota += Math.min(nomeEsp.length, nomeArq.length) >= 12 ? 80 : 50;
      if (nota >= 80 && (!melhor || nota > melhor.nota)) melhor = { ...a, nota };
    }
    if (melhor && melhor.nota >= 180) break; // tamanho + nome: é ele
  }
  if (!melhor) return null;
  const destNovo = path.dirname(melhor.p);
  const jogo = detectarJogoPacote(destNovo, d.name);
  if (!jogo || jogo.tipo || !jogo.romFile) return null;
  return { dest: destNovo, jogo };
}
function adotarJogoMovido(d, achado) {
  d.dest = achado.dest;
  d.jogo = { plataforma: achado.jogo.plataforma, sistema: achado.jogo.sistema, emulador: achado.jogo.emulador, nome: achado.jogo.nome, tamanho: achado.jogo.tamanho, outros: achado.jogo.outros };
  if (achado.jogo.capa) d.img = achado.jogo.capa;
  d.msg = 'Pronto! Jogo de ' + achado.jogo.sistema + ' (' + fmtBytes(achado.jogo.tamanho) + ') em ' + caminhoBonito(achado.dest) + '. Aperte Abrir jogo pra jogar no ' + achado.jogo.emulador + '.';
  log('jogo transferido localizado: ' + achado.jogo.nome + ' agora em ' + achado.dest);
  dlSave(); dlSend();
}
// argumentos de tela cheia de cada emulador (Downloads e tile da home usam os mesmos)

// Perfil padrao do PC do Joao (i5-6500 + RX 580 2048SP + 16 GB, 1080p):
// desempenho sem travar + tela cheia 16:9 sem bordas pretas, aplicado nas
// configs dos 5 emuladores antes de abrir qualquer jogo (futuros tambem).
// So mexe nas chaves de video/tela; saves e controles intactos.
function perfilEmulador(emulador, emuExe) {
  try {
    const base = path.dirname(emuExe);
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const raiz = path.join(local, 'Emuladores', emulador);
    const porRaiz = rel => { const a = path.join(raiz, rel); return fs.existsSync(a) ? a : path.join(base, rel); };
    const setChaves = (file, pares) => {
      if (!fs.existsSync(file)) return;
      let txt = fs.readFileSync(file, 'utf8');
      for (const [k, v] of pares) {
        const re = new RegExp('^(\\s*' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*=\\s*).*$', 'm');
        txt = re.test(txt) ? txt.replace(re, '$1' + v) : txt.replace(/\s*$/, '\n' + k + ' = ' + v + '\n');
      }
      fs.writeFileSync(file, txt);
    };
    // Desempenho primeiro (i5-6500 4c/4t e o gargalo no PS2, nao a RX 580):
    // 1.5x/blending minimo/sem dithering; precache da ISO na RAM tira leitura
    // de disco do meio do jogo; thread pinning + sync com o monitor (59,94Hz)
    // estabilizam o frame pacing. Tela cheia 16:9 sem bordas mantida.
    if (emulador === 'PCSX2') {
      // Setter por SECAO: chave que nao existe nao pode cair no fim do
      // arquivo (secao errada = PCSX2 ignora; foi assim que
      // DisableShaderCache/EnableThreadPinning foram parar em [SPU2/Output]
      // no gamesettings dele). Tambem apaga a chave gerenciada de secao
      // errada e mantem uma so, na secao certa.
      const setSecao = (file, trios) => {
        if (!fs.existsSync(file)) return;
        let linhas = fs.readFileSync(file, 'utf8').split(/\r?\n/);
        for (const [secao, k, v] of trios) {
          let secAtual = '', achou = -1, fimSecao = -1;
          const novas = [];
          for (const l of linhas) {
            const m = l.match(/^\s*\[(.+)\]\s*$/);
            if (m) secAtual = m[1].trim();
            const ehChave = new RegExp('^\\s*' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*=').test(l);
            if (ehChave && secAtual !== secao) continue; // copia em secao errada: fora
            if (ehChave && secAtual === secao) { if (achou >= 0) continue; achou = novas.length; novas.push(k + ' = ' + v); continue; }
            novas.push(l);
          }
          linhas = novas;
          if (achou < 0) {
            secAtual = ''; let idxSecao = -1;
            for (let i = 0; i < linhas.length; i++) {
              const m = linhas[i].match(/^\s*\[(.+)\]\s*$/);
              if (m) { if (secAtual === secao) { fimSecao = i; break; } secAtual = m[1].trim(); if (secAtual === secao) idxSecao = i; }
            }
            if (idxSecao < 0) linhas.push('', '[' + secao + ']', k + ' = ' + v);
            else if (fimSecao > 0) linhas.splice(fimSecao, 0, k + ' = ' + v);
            else linhas.push(k + ' = ' + v);
          }
        }
        fs.writeFileSync(file, linhas.join('\n'));
      };
      // Desempenho primeiro, sem OSD de estatisticas na tela (Speed/EE/GS/
      // VU/GPU era o PCSX2, nao o StarkOS). Speed 63% com EE/GS/VU ~30% =
      // espera de apresentacao/audio, nao saturacao: Vsync+SyncToHost a
      // 59 Hz com fila 2 segurava o ritmo; sem vsync/sync o limitador do
      // proprio PCSX2 (NominalScalar=1) segura 59,94. Preload parcial (o
      // completo inchava o PCSX2 pra 5,2 GB e travava compilando textura),
      // sem thread pinning (4 nucleos divididos com o fundo vivo do
      // StarkOS), MTVU ligado, EE normal sem cycle skip.
      // SDLControllerEnhancedMode=false: o modo enhanced le o controle
      // Xbox por RawInput, que o HidHide NAO bloqueia (jogo mexia atras
      // do Mod Menu com o cloak ligado); sem ele o SDL usa XInput e o
      // cloak esconde de verdade. Enhanced so serve pra DS4/DualSense.
      const GS = 'EmuCore/GS', EC = 'EmuCore', SH = 'EmuCore/Speedhacks';
      const pcsx2Perfil = [
        [GS, 'Renderer', '14'], // Vulkan: melhor na RX 580 que D3D11/OpenGL no PCSX2
        [GS, 'upscale_multiplier', '1.5'], [GS, 'MaxAnisotropy', '2'], [GS, 'dithering_ps2', '0'],
        [GS, 'accurate_blending_unit', '0'], [GS, 'texture_preloading', '1'],
        [GS, 'DisableShaderCache', 'false'], // cache de shaders PERSISTENTE
        [EC, 'CdvdPrecache', 'true'], [EC, 'EnableThreadPinning', 'false'],
        [GS, 'SyncToHostRefreshRate', 'false'], [GS, 'VsyncEnable', 'false'], [GS, 'VsyncQueueSize', '1'],
        [GS, 'SkipDuplicateFrames', 'false'], [GS, 'UseVSyncForTiming', 'false'],
        [GS, 'AspectRatio', '16:9'], [EC, 'EnableWideScreenPatches', 'true'], [GS, 'FMVAspectRatioSwitch', '16:9'],
        ['UI', 'StartFullscreen', 'true'], ['UI', 'PauseOnFocusLoss', 'false'],
        [SH, 'vuThread', 'true'], [SH, 'EECycleRate', '0'], [SH, 'EECycleSkip', '0'],
        ['Framerate', 'NominalScalar', '1'],
        ['Pad1', 'Deadzone', '0.12'], ['Pad1', 'ButtonDeadzone', '0.05'],
        [EC, 'EnablePINE', 'true'], [EC, 'PINESlot', '28011'], [EC, 'EnableCheats', 'true'],
        ['InputSources', 'SDL', 'true'], ['InputSources', 'SDLControllerEnhancedMode', 'false'],
        ['InputSources', 'DInput', 'false'], ['InputSources', 'XInput', 'false']
      ];
      // OSD inteiro desligado: nenhuma estatistica do PCSX2 sobre o jogo
      for (const k of ['OsdShowSpeed','OsdShowFPS','OsdShowVPS','OsdShowCPU','OsdShowGPU','OsdShowGPUDebug','OsdShowGPUStats','OsdShowResolution','OsdShowGSStats','OsdShowIndicators','OsdShowSettings','OsdshowPatches','OsdShowInputs','OsdShowFrameTimes','OsdShowVersion','OsdShowHardwareInfo','OsdShowVideoCapture','OsdShowInputRec','OsdShowTextureReplacements'])
        pcsx2Perfil.push([GS, k, 'false']);
      setSecao(porRaiz(path.join('inis', 'PCSX2.ini')), pcsx2Perfil);
      // gamesettings/<serial>_<crc>.ini SOBRESREVE o perfil global: alinhar
      // as mesmas chaves (menos controle/PINE/cheats/tela cheia globais)
      try { const gsDir = path.join(raiz, 'gamesettings'); for (const f of fs.readdirSync(gsDir)) if (/\.ini$/i.test(f)) {
        setSecao(path.join(gsDir, f), pcsx2Perfil.filter(([, k]) => !['Deadzone', 'ButtonDeadzone', 'EnablePINE', 'PINESlot', 'EnableCheats', 'StartFullscreen', 'SDL', 'SDLControllerEnhancedMode', 'DInput', 'XInput'].includes(k)));
        // God of War: margem medida no PC dele (Speed estavel, PCSX2 ~0,5
        // nucleo, GPU ~30% em 1.5x) permite 2x + AF4 SO neste jogo; o
        // perfil global dos outros PS2 continua 1.5x desempenho-primeiro.
        if (/^SCUS-97399_/i.test(f)) setSecao(path.join(gsDir, f), [[GS, 'upscale_multiplier', '2'], [GS, 'MaxAnisotropy', '4']]);
      } } catch (e) {}
      // Botao do meio e so do StarkOS: tira o Guide do Analog do PCSX2.
      try { const f = porRaiz(path.join('inis', 'PCSX2.ini')); const t = fs.readFileSync(f, 'utf8'); const t2 = t.replace(/^Analog\s*=.*Guide.*\r?\n/m, ''); if (t2 !== t) fs.writeFileSync(f, t2); } catch (e) {}
    }
    else if (emulador === 'Dolphin') {
      setChaves(porRaiz(path.join('User', 'Config', 'Dolphin.ini')), [['Fullscreen', 'True']]);
      setChaves(porRaiz(path.join('User', 'Config', 'GFX.ini')), [
        ['InternalResolution', '2'], ['AspectRatio', '1'], ['WidescreenHack', 'True'], ['VSync', 'True']
      ]);
    } else if (emulador === 'PPSSPP') setChaves(porRaiz(path.join('memstick', 'PSP', 'SYSTEM', 'ppsspp.ini')), [
      ['InternalResolution', '3'], ['FullScreen', 'True'], ['FrameSkip', '0'], ['AutoFrameSkip', 'False']
    ]);
    else if (emulador === 'mGBA') setChaves(porRaiz('config.ini'), [
      ['fullscreen', '1'], ['lockAspectRatio', '0'], ['videoSync', '1']
    ]);
    else if (emulador === 'RetroArch') setChaves(porRaiz('retroarch.cfg'), [
      ['aspect_ratio_index', '"1"'], ['video_aspect_ratio', '"1.777800"'],
      ['video_fullscreen', '"true"'], ['video_vsync', '"true"'], ['video_threaded', '"true"'],
      ['video_scale_integer', '"false"'], ['video_shader_enable', '"false"'],
      ['input_analog_deadzone', '"0.12"']
    ]);
  } catch (e) { log('perfil emulador ' + emulador + ': ' + e); }
}
function argsEmulador(emulador, emu, rom) {
  if (emulador === 'PCSX2') return ['-fullscreen', rom];
  if (emulador === 'PPSSPP') return ['--fullscreen', rom];
  if (emulador === 'Dolphin') return ['-b', '-C', 'Dolphin.Display.Fullscreen=True', '-e', rom];
  if (emulador === 'mGBA') return ['-f', rom];
  const coreNome = RETRO_CORES[path.extname(rom).toLowerCase().slice(1)];
  const core = coreNome && [path.join(path.dirname(emu), 'cores', coreNome), path.join(path.dirname(emu), coreNome)].find(f => fs.existsSync(f));
  return core ? ['-f', '-L', core, rom] : ['-f', rom];
}
// Tile da tela inicial/Biblioteca de jogo de emulador: revalida ROM dentro de
// Documentos\Jogos StarkOS + extensao de jogo + emulador da whitelist.
// Sem BIOS (PS2) ou sem emulador: devolve 'MSG:...' e a tela so mostra a
// mensagem, sem abrir programa nenhum (nunca capa/Explorer/Fotos).
function abrirRomTile(item) {
  const l = (item && item.launch) || {};
  const rom = String(l.value || '');
  if (!dentroDe(rom, pastaJogosStark()) || !EXT_ROM.test(rom) || /\.(jpe?g|png|webp|gif|bmp|txt|nfo|md)$/i.test(rom) || !fs.existsSync(rom)) {
    return 'MSG:Não achei esse jogo em Documentos\\Jogos StarkOS. Se você moveu ele, coloque de volta na pasta do sistema (ex.: Documentos\\Jogos StarkOS\\PS2) e aperte de novo.';
  }
  const emu = emuladorExe(l.emu);
  if (!emu) return 'MSG:O emulador ' + l.emu + ' não foi encontrado em AppData\\Local\\Emuladores. Instale/configure ele e aperte de novo — o jogo continua em ' + caminhoBonito(path.dirname(rom)) + '.';
  if (l.plataforma === 'ps2' && !temBiosPs2(emu)) {
    try { fs.mkdirSync(pastaBiosStark(), { recursive: true }); } catch (e) {}
    return 'MSG:Falta a BIOS do PlayStation 2, então não abri o PCSX2 pra não cair numa tela confusa.\n\nColoque o arquivo da sua BIOS (o .bin que você já tem) nesta pasta:\nDocumentos\\Jogos StarkOS\\BIOS\n\nDepois aperte o jogo de novo.';
  }
  perfilEmulador(l.emu, emu);
  lastEmuLaunch = { nome: item.name || '', emu: l.emu, rom, at: Date.now() }; gowAoAbrir(item.name);
  const child = spawn(emu, argsEmulador(l.emu, emu, rom), { detached: true, shell: false, stdio: 'ignore', cwd: path.dirname(emu), windowsHide: false });
  child.on('error', e => log('abrir jogo ' + item.name + ': ' + e));
  child.unref();
  log('abrindo jogo de emulador pelo tile: ' + item.name + ' no ' + l.emu + ' em tela cheia');
  return '';
}
// "Abrir jogo": revalida tudo na hora (pasta dentro de Downloads, ROM dentro
// da pasta do pacote, emulador da whitelist) e abre em tela cheia, sem shell
function abrirJogoPacote(d) {
  if (!d || d.kind !== 'arc' || d.state !== 'concluido' || !d.dest) return { ok: false, msg: 'Este item ainda não foi descompactado.' };
  let dest = path.resolve(d.dest);
  const lugarOk = p => dentroDe(p, app.getPath('downloads')) || dentroDe(p, pastaJogosStark());
  let jogo = (lugarOk(dest) && fs.existsSync(dest)) ? detectarJogoPacote(dest, d.name) : null;
  if (!jogo || jogo.tipo === 'pasta-disco') {
    // caminho gravado velho (jogador transferiu pra pasta do sistema) ou
    // só sobrou capa/pasta solta: procura a ROM de verdade antes de desistir
    const achado = localizarJogoMovido(d);
    if (achado) { adotarJogoMovido(d, achado); dest = achado.dest; jogo = achado.jogo; }
  }
  if (!lugarOk(dest) || !fs.existsSync(dest)) return { ok: false, msg: 'Não achei a pasta do jogo em Downloads nem em Documentos\\Jogos StarkOS. Se você moveu o jogo pra outro lugar, coloque ele na pasta do sistema (ex.: Documentos\\Jogos StarkOS\\PS2) e aperte Abrir jogo de novo.' };
  if (jogo && jogo.tipo === 'patch') return { ok: false, erro: 'patch-sem-iso', msg: 'É um patch, falta a ISO original.\n\nO arquivo ' + jogo.patchNome + ' é só a alteração (ex.: tradução) — ele não é o jogo e não abre em emulador.\n\nPra jogar: pegue a ISO original do jogo (a que você já tem), aplique este patch nela com um programa de patch (ex.: DeltaPatcher), gerando uma ISO nova, e coloque a ISO nova nesta pasta ou na pasta do sistema em Documentos\\Jogos StarkOS. Aí o botão Abrir jogo funciona.\n\nO StarkOS não executa o DeltaPatcher nem baixa a ISO. O patch continua em ' + caminhoBonito(dest) + '.' };
  if (jogo && jogo.tipo === 'pasta-disco') return { ok: false, erro: 'pasta-disco', msg: 'Isso é a pasta com os arquivos soltos do disco (' + jogo.serial + '), não a imagem do jogo — o PCSX2 não abre pasta solta.\n\nFalta o arquivo de imagem do jogo (.iso ou .chd) que você já tem: coloque ele em Documentos\\Jogos StarkOS\\PS2 e aperte Abrir jogo de novo.\n\nA pasta continua em ' + caminhoBonito(dest) + '.' };
  // capa/imagem/texto NUNCA e o jogo: so ROM valida vira romFile
  if (jogo && jogo.romFile && /\.(jpe?g|png|webp|gif|bmp|txt|nfo|md)$/i.test(jogo.romFile)) jogo = null;
  if (!jogo || !dentroDe(jogo.romFile, dest)) return { ok: false, msg: 'Não achei um jogo conhecido dentro desta pasta (' + caminhoBonito(dest) + ') nem nas pastas de Documentos\\Jogos StarkOS. Se o jogo foi transferido pra outro lugar, coloque a imagem dele (.iso, .chd, .cue/.bin) na pasta do sistema (ex.: Documentos\\Jogos StarkOS\\PS2) e aperte Abrir jogo de novo.' };
  const emu = acharEmulador(jogo.emulador);
  if (!emu) return { ok: false, erro: 'sem-emulador', msg: 'O emulador ' + jogo.emulador + ' não foi encontrado em AppData\\Local\\Emuladores. Instale/configure ele e aperte Abrir jogo de novo — o jogo continua em ' + caminhoBonito(dest) + '.' };
  if (jogo.plataforma === 'ps2' && !temBiosPs2(emu)) {
    try { fs.mkdirSync(pastaBiosStark(), { recursive: true }); } catch (e) {} // pasta pronta pra ele só colar o arquivo
    return { ok: false, erro: 'sem-bios', msg: 'Falta a BIOS do PlayStation 2, então não abri o PCSX2 pra não cair numa tela confusa.\n\nColoque o arquivo da sua BIOS (o .bin que você já tem) nesta pasta:\nDocumentos\\Jogos StarkOS\\BIOS\n\nDepois aperte Abrir jogo de novo. O jogo está em ' + caminhoBonito(dest) + '.' };
  }
  const rom = jogo.romFile;
  perfilEmulador(jogo.emulador, emu);
  lastEmuLaunch = { nome: jogo.nome || '', emu: jogo.emulador, rom, at: Date.now() }; gowAoAbrir(jogo.nome);
  const args = argsEmulador(jogo.emulador, emu, rom);
  try {
    pendingLaunch = { id: 'emu:' + jogo.plataforma + ':' + normNomeJogo(nomeJogoEmu(jogo.nome)), name: nomeJogoEmu(jogo.nome), kind: 'game', at: Date.now() };
    if (!qrFind(pendingLaunch.id)) { qrCreate({ id: pendingLaunch.id, name: jogo.nome, target: emu }); qrSend(); }
    sendCmd('launch|game');
    const child = spawn(emu, args, { detached: true, shell: false, stdio: 'ignore', cwd: path.dirname(emu), windowsHide: false });
    child.on('error', e => log('abrir jogo ' + jogo.nome + ': ' + e));
    child.unref();
    log('abrindo jogo descompactado: ' + jogo.nome + ' (' + jogo.sistema + ') no ' + jogo.emulador);
    return { ok: true, nome: jogo.nome, emulador: jogo.emulador, sistema: jogo.sistema };
  } catch (e) {
    log('abrir jogo ' + jogo.nome + ': ' + e);
    return { ok: false, msg: 'Não deu pra abrir o ' + jogo.emulador + ' agora. O jogo continua em ' + caminhoBonito(dest) + '.' };
  }
}
async function extractArchive(d, senha) {
  // senha só nesta variável local, nunca guardada no item/config/log
  let pass = typeof senha === 'string' && senha ? senha.slice(0, 256) : null;
  if (arcBusy) { d.state = 'na fila'; dlSend(); const t = setInterval(() => { if (!arcBusy) { clearInterval(t); if (downloads.has(d.id)) extractArchive(d, pass); pass = null; } }, 1000); return; }
  const exe = acha7z();
  if (!exe) { pass = null; return arcErro(d, 'O 7-Zip não está instalado neste PC: instale pela Stark Store e tente de novo'); }
  if (!d.file || !fs.existsSync(d.file)) { pass = null; return arcErro(d, 'O arquivo não está mais na pasta Downloads'); }
  arcBusy = true; d.cancelado = false;
  try {
    d.state = 'descompactando'; d.percent = 0; d.msg = 'Conferindo o conteúdo...'; dlSend();
    // -p sempre (vazia quando não tem): o 7-Zip nunca fica esperando senha
    // digitada num terminal escondido; stdin fechado pelo mesmo motivo.
    const passArg = '-p' + (pass || '');
    const lista = await new Promise(res => execFile(exe, ['l', '-slt', '-ba', passArg, '--', d.file], { windowsHide: true, timeout: 120000, maxBuffer: 64e6, input: '' }, (e, so, se) => res({ ok: !e, out: String(so || ''), err: String(se || '') })));
    const pedeSenha = /password|senha|encrypted|wrong password|can not open encrypted/i.test(lista.out + lista.err);
    if (!lista.ok) {
      if (pedeSenha) return arcPedeSenha(d, !!pass);
      return arcErro(d, 'Não consegui ler este arquivo compactado (pode estar incompleto)');
    }
    let total = 0, qtd = 0, senhaNecessaria = false, fora = false, jogo = false;
    for (const bloco of lista.out.split(/\r?\n\r?\n/)) {
      const caminho = (bloco.match(/^Path = (.+)$/m) || [])[1];
      if (!caminho) continue;
      qtd++;
      total += +(bloco.match(/^Size = (\d+)$/m) || [])[1] || 0;
      if (/^Encrypted = \+$/m.test(bloco)) senhaNecessaria = true;
      const norm = caminho.replace(/\\/g, '/');
      if (/^([a-zA-Z]:)?\//.test(norm) || norm.split('/').includes('..')) fora = true;
      if (ARC_JOGO.test(norm)) jogo = true;
    }
    if (fora) return arcErro(d, 'Este arquivo tenta gravar fora da pasta dele: por segurança, não descompactei');
    if (!qtd) return arcErro(d, 'Este arquivo compactado está vazio');
    if (qtd > 100000 || total > 60 * 1073741824 || (total > 10 * 1073741824 && total > d.total * 100)) return arcErro(d, 'O conteúdo é grande demais pro tamanho do arquivo: por segurança, não descompactei');
    if (senhaNecessaria && !pass) return arcPedeSenha(d, false);
    const dir = path.dirname(d.file);
    const base = d.name.replace(/(\.tar)?\.[^.]+$/i, '') || 'descompactado';
    let dest = path.join(dir, base), n = 2;
    while (fs.existsSync(dest)) dest = path.join(dir, base + ' (' + (n++) + ')');
    fs.mkdirSync(dest, { recursive: true });
    d.msg = 'Descompactando para Downloads\\' + path.basename(dest); dlSend();
    const resultado = await new Promise(res => {
      const p = spawn(exe, ['x', '-y', '-bsp1', passArg, '-o' + dest, '--', d.file], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      d.proc = p;
      let buf = '';
      const ler = chunk => {
        buf += chunk;
        const m = [...buf.matchAll(/(\d{1,3})%/g)].pop();
        if (m) { const pct = Math.min(100, +m[1]); if (pct !== d.percent) { d.percent = pct; d.done = Math.round(d.total * pct / 100); dlSend(); } }
        if (buf.length > 65536) buf = buf.slice(-8192);
      };
      p.stdout.on('data', ler); p.stderr.on('data', ler);
      p.on('error', () => res({ ok: false, out: buf }));
      p.on('close', code => res({ ok: code === 0, out: buf }));
    });
    d.proc = null;
    if (!resultado.ok) {
      try { fs.rmSync(dest, { recursive: true, force: true }); } catch (e) {}
      if (d.cancelado) { // jogador cancelou: volta pra compactado, sem erro nem duplicata parcial
        d.state = 'compactado'; d.percent = 0; d.done = d.total;
        d.msg = 'Descompactação cancelada. O arquivo compactado continua em Downloads.';
        log('descompactacao cancelada pelo jogador: ' + d.name); dlSend(); return;
      }
      const senhaErrada = senhaNecessaria || /password|senha|encrypted|wrong password|can not open encrypted/i.test(resultado.out || '');
      if (senhaErrada) return arcPedeSenha(d, !!pass);
      return arcErro(d, 'A descompactação não terminou (o arquivo pode estar incompleto). O original continua em Downloads');
    }
    d.state = 'concluido'; d.percent = 100; d.dest = dest; d.finished = Date.now(); d.senhaErro = false;
    // jogo no pacote? detecta plataforma/capa e libera o botão "Abrir jogo";
    // mod, capas, saves e .cue/.bin ficam juntos na mesma pasta, sem separar
    let pacote = null;
    try { pacote = detectarJogoPacote(dest, d.name); } catch (e) { log('detectar jogo de ' + d.name + ': ' + e); }
    if (pacote && pacote.tipo === 'pasta-disco') {
      d.jogo = { tipo: 'pasta-disco', plataforma: 'ps2', sistema: pacote.sistema, emulador: '', nome: pacote.nome, tamanho: pacote.tamanho, serial: pacote.serial, outros: pacote.outros };
      if (pacote.capa) d.img = pacote.capa;
      d.msg = 'Isso é a pasta com os arquivos soltos do disco (' + pacote.serial + '), não a imagem do jogo — o PCSX2 não abre pasta solta. Falta o arquivo de imagem (.iso ou .chd) que você já tem: coloque ele em Documentos\\Jogos StarkOS\\PS2. Está em Downloads\\' + path.basename(dest) + '.';
    } else if (pacote && pacote.tipo === 'patch') {
      d.jogo = { tipo: 'patch', plataforma: 'patch', sistema: pacote.sistema, emulador: '', nome: pacote.nome, tamanho: pacote.tamanho, patchNome: pacote.patchNome, outros: pacote.outros };
      if (pacote.capa) d.img = pacote.capa;
      d.msg = 'É um patch, falta a ISO original: o ' + pacote.patchNome + ' (' + fmtBytes(pacote.tamanho) + ') é só a alteração (ex.: tradução), não é o jogo. Aplique ele na ISO original que você já tem (ex.: com o DeltaPatcher), gerando uma ISO nova — aí dá pra abrir. O StarkOS não executa o DeltaPatcher nem baixa a ISO. Está em Downloads\\' + path.basename(dest) + '.';
    } else if (pacote) {
      // fluxo automático: pacote inteiro pra pasta da plataforma; ele só
      // aperta Abrir jogo. Se mover falhar, fica em Downloads e abre de lá.
      let moveu = false, falhouMover = false;
      try {
        const r = moverPacoteJogo(dest, pacote);
        if (r.dest !== dest) {
          dest = r.dest; d.dest = dest; moveu = r.moveu;
          const deNovo = detectarJogoPacote(dest, d.name); // capa/ROM com caminho novo
          if (deNovo && !deNovo.tipo) pacote = deNovo;
          log('jogo movido automaticamente: ' + pacote.nome + ' -> ' + dest);
        }
      } catch (e) {
        falhouMover = true;
        log('não deu pra mover o jogo ' + pacote.nome + ' pra pasta do sistema: ' + e);
      }
      d.jogo = { plataforma: pacote.plataforma, sistema: pacote.sistema, emulador: pacote.emulador, nome: pacote.nome, tamanho: pacote.tamanho, outros: pacote.outros };
      if (pacote.capa) d.img = pacote.capa;
      d.msg = (moveu
        ? 'Jogo pronto em ' + caminhoBonito(dest) + ' — já coloquei na pasta certa pra você'
        : 'Pronto! Jogo de ' + pacote.sistema + ' (' + fmtBytes(pacote.tamanho) + ') em ' + caminhoBonito(dest)) +
        (pacote.outros ? ' — os ' + pacote.outros + ' arquivo(s) do pacote (mod, capas, saves) ficaram juntos na mesma pasta' : '') +
        (falhouMover ? '. Não deu pra mover automaticamente pra pasta do sistema, mas o Abrir jogo funciona daqui mesmo' : '') +
        '. Aperte Abrir jogo pra jogar no ' + pacote.emulador + '. O arquivo compactado original continua em Downloads.';
    } else {
      d.jogo = null;
      d.msg = 'Pronto! Está em Downloads\\' + path.basename(dest) + (jogo ? ' — parece jogo: coloque na pasta do sistema em Documentos\\Jogos StarkOS' : '');
    }
    log('descompactado: ' + d.name + ' -> ' + dest + ' (' + qtd + ' arquivo(s))' + (pacote ? (pacote.tipo === 'patch' ? ' patch xdelta (falta a ISO original)' : pacote.tipo === 'pasta-disco' ? ' pasta do disco (falta a imagem .iso/.chd)' : ' jogo ' + pacote.sistema + '/' + pacote.emulador) : ''));
    if (pacote && pacote.tipo === 'pasta-disco') notice('É a pasta do disco, falta a imagem', pacote.serial + ' · coloque o .iso/.chd em Documentos\\Jogos StarkOS\\PS2', d.img || '');
    else if (pacote && pacote.tipo === 'patch') notice('É um patch, falta a ISO original', pacote.patchNome + ' · ' + fmtBytes(pacote.tamanho) + ' · Downloads\\' + path.basename(dest) + ' — aplique na ISO original pra gerar a ISO nova', d.img || '');
    else notice(pacote ? 'Jogo pronto pra jogar' : 'Descompactado',
      (pacote ? pacote.nome : d.name) + ' · ' + fmtBytes(pacote ? pacote.tamanho : d.total) + ' · ' + caminhoBonito(dest) +
      (pacote ? ' — aba Downloads > Abrir jogo (' + pacote.emulador + ')' : ''), d.img || '');
    dlSave(); dlSend();
  } finally { pass = null; arcBusy = false; }
}
ipcMain.handle('dl:extract', (e, id) => { const d = downloads.get(id); if (d && d.kind === 'arc' && d.state !== 'descompactando') extractArchive(d); });
ipcMain.handle('dl:cancelExtract', (e, id) => { const d = downloads.get(id); if (d && d.kind === 'arc' && d.state === 'descompactando') { d.cancelado = true; d.msg = 'Cancelando...'; dlSend(); if (d.proc) { try { d.proc.kill(); } catch (e2) {} } } });
ipcMain.handle('dl:extractPass', (e, id, senha) => {
  const d = downloads.get(id);
  let pass = typeof senha === 'string' ? senha.slice(0, 256) : '';
  if (d && d.kind === 'arc' && d.state !== 'descompactando' && pass) extractArchive(d, pass);
  pass = null; // não guarda: a tentativa vive só dentro de extractArchive
});
ipcMain.handle('dl:openDest', (e, id) => { const d = downloads.get(id); if (d && d.dest && (dentroDe(d.dest, app.getPath('downloads')) || dentroDe(d.dest, pastaJogosStark()))) shell.openPath(d.dest); });
ipcMain.handle('dl:openGame', (e, id) => abrirJogoPacote(downloads.get(id)));
ipcMain.handle('dl:openBios', () => { try { fs.mkdirSync(pastaBiosStark(), { recursive: true }); } catch (e) {} shell.openPath(pastaBiosStark()); });

function dlRestore() {
  for (const d of readJson(path.join(ud(), 'downloads.json'), [])) {
    if (d.kind === 'app' && d.state !== 'concluido') d.state = 'pausado';
    // pacote descompactado volta se a pasta estiver em Downloads ou na
    // pasta do sistema; se o jogador transferiu o jogo, re-localiza e
    // atualiza o caminho gravado (nunca mente que continua em Downloads)
    if (d.kind === 'arc' && d.state === 'concluido' && d.jogo && !d.jogo.tipo) {
      const destOk = d.dest && (dentroDe(d.dest, app.getPath('downloads')) || dentroDe(d.dest, pastaJogosStark())) && fs.existsSync(d.dest);
      const aindaTem = destOk && (() => { try { const j = detectarJogoPacote(path.resolve(d.dest), d.name); return j && !j.tipo; } catch (e) { return false; } })();
      if (!aindaTem) {
        try { const achado = localizarJogoMovido(d); if (achado) adotarJogoMovido(d, achado); } catch (e) {}
      }
    }
    if (d.kind === 'arc' && (!d.dest || !(dentroDe(d.dest, app.getPath('downloads')) || dentroDe(d.dest, pastaJogosStark())) || !fs.existsSync(d.dest))) continue;
    if (d.kind === 'arc' && d.state === 'concluido' && !d.jogo) {
      // pacote descompactado antes desta detecção (ex.: patch .xdelta):
      // reconhece agora pra tela mostrar o botão/mensagem certa
      try {
        const pacote = detectarJogoPacote(path.resolve(d.dest), d.name);
        if (pacote && pacote.tipo === 'patch') {
          d.jogo = { tipo: 'patch', plataforma: 'patch', sistema: pacote.sistema, emulador: '', nome: pacote.nome, tamanho: pacote.tamanho, patchNome: pacote.patchNome, outros: pacote.outros };
          if (pacote.capa && !d.img) d.img = pacote.capa;
          d.msg = 'É um patch, falta a ISO original: o ' + pacote.patchNome + ' é só a alteração (ex.: tradução), não é o jogo. Aplique ele na ISO original que você já tem (ex.: com o DeltaPatcher), gerando uma ISO nova — aí dá pra abrir. Está em Downloads\\' + path.basename(d.dest) + '.';
        } else if (pacote) {
          d.jogo = { plataforma: pacote.plataforma, sistema: pacote.sistema, emulador: pacote.emulador, nome: pacote.nome, tamanho: pacote.tamanho, outros: pacote.outros };
          if (pacote.capa && !d.img) d.img = pacote.capa;
        }
      } catch (e) {}
    }
    downloads.set(d.id, d);
  }
}

// ---------- Atualizações ----------
function sendUpd(state, extra) { if (win) win.webContents.send('update', Object.assign({ state }, extra || {})); }
// a atualização aparece na aba Downloads (porcentagem fixa, velocidade e aviso de erro); nunca baixa duas vezes ao mesmo tempo
let updVer = null, updBusy = false, updReady = false, updNotes = null; // {version, notes, generic}
const UPD_NOTES_GENERIC = 'Melhorias e correções pra deixar o StarkOS mais rápido e estável.';
function cleanNotes(raw) { // texto da release -> texto simples, curto, sem marcacao
  let t = Array.isArray(raw) ? raw.map(x => (x && (x.note || x.notes)) || '').join('\n') : String(raw || '');
  t = t.replace(/<[^>]+>/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '').replace(/^\s*[-*+]\s+/gm, '• ').replace(/(\*\*|__|`)/g, '')
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return t ? t.slice(0, 1200) : null;
}
async function fetchReleaseNotes(version) { // plano B: texto da release no GitHub
  if (!version) return null;
  for (const tag of ['v' + version, version]) {
    try {
      const r = await net.fetch('https://api.github.com/repos/' + GH_REPO + '/releases/tags/' + tag, { headers: { 'User-Agent': 'StarkOS', Accept: 'application/vnd.github+json' } });
      if (!r.ok) continue;
      const j = await r.json();
      const notes = cleanNotes(j.body) || cleanNotes(j.name);
      if (notes) return notes;
    } catch (e) {}
  }
  return null;
}
function updNotesText() { return updNotes && updNotes.version === updVer ? updNotes.notes : UPD_NOTES_GENERIC; }
function updItem(o) {
  const d = downloads.get('upd') || { id: 'upd', kind: 'upd', started: Date.now() };
  Object.assign(d, { name: 'Atualização do StarkOS ' + (updVer || ''), src: 'StarkOS', img: '', notes: updNotesText() }, o);
  downloads.set('upd', d); dlSend();
}
if (autoUpdater) {
  autoUpdater.autoDownload = false;
  autoUpdater.on('update-available', i => {
    updVer = i.version;
    const notes = cleanNotes(i.releaseNotes) || cleanNotes(i.releaseName);
    updNotes = { version: i.version, notes: notes || UPD_NOTES_GENERIC, generic: !notes };
    if (!notes) fetchReleaseNotes(i.version).then(n => { if (n && updVer === i.version) updNotes = { version: i.version, notes: n, generic: false }; }).catch(() => {});
    if (updReady) return sendUpd('pronta', { version: updVer, notes: updNotesText() });
    if (updBusy) return sendUpd('baixando', { version: updVer, percent: (downloads.get('upd') || {}).percent || 0 });
    sendUpd('disponivel', { version: i.version, notes: updNotesText(), size: i.files && i.files[0] && i.files[0].size || 0 });
  });
  autoUpdater.on('update-not-available', () => sendUpd('nada'));
  autoUpdater.on('download-progress', p => { updItem({ state: 'baixando', percent: Math.round(p.percent), done: p.transferred, total: p.total, speed: p.bytesPerSecond }); sendUpd('baixando', { version: updVer, percent: Math.round(p.percent), done: p.transferred, total: p.total, speed: p.bytesPerSecond }); });
  autoUpdater.on('update-downloaded', () => { updBusy = false; updReady = true; updItem({ state: 'concluido', percent: 100, msg: '' }); sendUpd('pronta', { version: updVer, notes: updNotesText() }); });
  autoUpdater.on('error', e => {
    log('atualização: ' + (e && e.message));
    const faseErro = updBusy ? 'baixando' : 'verificando';
    if (updBusy) { updBusy = false; updItem({ state: 'erro', msg: 'O download da atualização parou. Aperte "Continuar" pra tentar de novo' }); problem('A atualização do StarkOS não conseguiu baixar', e && e.message); }
    sendUpd('erro', { phase: faseErro, version: updVer, msg: faseErro === 'baixando' ? 'O download parou no meio. Confira a internet e tente de novo: nada foi alterado.' : 'Não deu para procurar atualizações agora. Confira a internet e tente de novo.' });
  });
}
ipcMain.handle('update:check', () => {
  if (!autoUpdater || !app.isPackaged) { sendUpd('nada'); return; }
  if (updReady) return sendUpd('pronta', { version: updVer, notes: updNotesText() });
  if (updBusy) { const d = downloads.get('upd') || {}; return sendUpd('baixando', { version: updVer, percent: d.percent || 0, done: d.done || 0, total: d.total || 0, speed: d.speed || 0 }); }
  sendUpd('verificando');
  autoUpdater.checkForUpdates().catch(() => sendUpd('erro', { phase: 'verificando', msg: 'Não deu para procurar atualizações agora. Confira a internet e tente de novo.' }));
});
function updDownload() {
  if (!autoUpdater || updBusy || updReady) return;
  updBusy = true; updItem({ state: 'baixando', percent: 0, done: 0, total: 0, speed: 0, msg: '' });
  autoUpdater.downloadUpdate().catch(e => { if (updBusy) { updBusy = false; updItem({ state: 'erro', msg: 'O download da atualização parou. Aperte "Continuar" pra tentar de novo' }); sendUpd('erro', { phase: 'baixando', version: updVer, msg: 'O download parou no meio. Confira a internet e tente de novo: nada foi alterado.' }); } });
}
ipcMain.handle('update:download', () => updDownload());
// Tela de cobertura estilo console (processo leve separado, sobrevive ao
// fechamento do app principal): cobre atualizar/reiniciar até a versão nova
// assumir. A área de trabalho do Windows nunca aparece no caminho normal;
// só o resgate de verdade (vigia/Voltar ao Windows) mostra o Windows.
// O estado vive em atualizando.json e a cobertura lê a cada 400 ms.
const SPLASH_PS = String.raw`
param([string]$Estado)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$f = New-Object Windows.Forms.Form
$f.FormBorderStyle = 'None'; $f.StartPosition = 'Manual'
$f.Bounds = [Windows.Forms.Screen]::PrimaryScreen.Bounds
$f.TopMost = $true; $f.ShowInTaskbar = $false
$f.BackColor = [Drawing.Color]::FromArgb(5, 9, 26)
$logo = New-Object Windows.Forms.Label
$logo.Text = 'StarkOS'; $logo.ForeColor = [Drawing.Color]::FromArgb(188, 210, 255)
$logo.Font = New-Object Drawing.Font('Segoe UI', 20, [Drawing.FontStyle]::Bold)
$logo.AutoSize = $false; $logo.TextAlign = 'MiddleCenter'
$titulo = New-Object Windows.Forms.Label
$titulo.Text = 'Atualizando o StarkOS'; $titulo.ForeColor = [Drawing.Color]::White
$titulo.Font = New-Object Drawing.Font('Segoe UI', 40, [Drawing.FontStyle]::Bold)
$titulo.AutoSize = $false; $titulo.TextAlign = 'MiddleCenter'
$etapas = New-Object Windows.Forms.Label
$etapas.ForeColor = [Drawing.Color]::FromArgb(159, 180, 230)
$etapas.Font = New-Object Drawing.Font('Segoe UI', 15, [Drawing.FontStyle]::Bold)
$etapas.AutoSize = $false; $etapas.TextAlign = 'MiddleCenter'
$info = New-Object Windows.Forms.Label
$info.ForeColor = [Drawing.Color]::FromArgb(219, 230, 255)
$info.Font = New-Object Drawing.Font('Segoe UI', 18)
$info.AutoSize = $false; $info.TextAlign = 'MiddleCenter'
$aviso = New-Object Windows.Forms.Label
$aviso.ForeColor = [Drawing.Color]::FromArgb(255, 217, 168)
$aviso.Font = New-Object Drawing.Font('Segoe UI', 15)
$aviso.AutoSize = $false; $aviso.TextAlign = 'MiddleCenter'
$trilho = New-Object Windows.Forms.Panel
$trilho.BackColor = [Drawing.Color]::FromArgb(35, 52, 102)
$barra = New-Object Windows.Forms.Panel
$barra.BackColor = [Drawing.Color]::FromArgb(77, 163, 255)
$trilho.Controls.Add($barra)
foreach ($c in @($logo, $titulo, $etapas, $trilho, $info, $aviso)) { $f.Controls.Add($c) }
function Layout {
  $w = $f.ClientSize.Width; $h = $f.ClientSize.Height
  $logo.SetBounds(0, [int]($h * 0.24), $w, 44)
  $titulo.SetBounds(0, [int]($h * 0.32), $w, 76)
  $etapas.SetBounds(0, [int]($h * 0.45), $w, 36)
  $bw = [Math]::Min(760, [int]($w * 0.62))
  $trilho.SetBounds([int](($w - $bw) / 2), [int]($h * 0.54), $bw, 14)
  $info.SetBounds(0, [int]($h * 0.59), $w, 40)
  $aviso.SetBounds(0, [int]($h * 0.66), $w, 36)
}
$f.Add_Resize({ Layout })
$script:inicio = Get-Date; $script:prontoEm = $null; $script:passo = 0
$t = New-Object Windows.Forms.Timer; $t.Interval = 400
$t.Add_Tick({
  $script:passo++
  try {
    $f.TopMost = $true; $f.BringToFront(); [Windows.Forms.Cursor]::Hide()
    $e = Get-Content -Raw -LiteralPath $Estado -Encoding UTF8 | ConvertFrom-Json
    if ($e.title) { $titulo.Text = [string]$e.title }
    if ($e.info) { $info.Text = [string]$e.info }
    $aviso.Text = [string]$e.warn
    $nomes = @('Verificando', 'Baixando', 'Preparando', 'Instalando', 'Reiniciando', 'Concluído')
    $chaves = @('verificando', 'baixando', 'preparando', 'instalando', 'reiniciando', 'concluido')
    $idx = [Array]::IndexOf($chaves, [string]$e.stage)
    $etapas.Text = (($nomes | ForEach-Object -Begin { $i = 0 } -Process { $r = if ($i -lt $idx -or $e.stage -eq 'concluido') { "[ok] $_" } elseif ($i -eq $idx) { "> $_" } else { $_ }; $i++; $r }) -join '    ')
    $pct = -1; try { $pct = [double]$e.percent } catch {}
    if ($pct -ge 0) { $barra.SetBounds(0, 0, [int]($trilho.Width * [Math]::Min(100, $pct) / 100), 14) }
    else {
      $bw2 = [int]($trilho.Width * 0.34)
      $x = [int](($script:passo % 14) / 13 * ($trilho.Width - $bw2))
      $barra.SetBounds($x, 0, $bw2, 14)
    }
    if ($e.stage -eq 'concluido') {
      if (-not $script:prontoEm) { $script:prontoEm = Get-Date }
      elseif (((Get-Date) - $script:prontoEm).TotalSeconds -gt 2.4) { $t.Stop(); $f.Close() }
    }
  } catch {}
  if (((Get-Date) - $script:inicio).TotalMinutes -gt 15) { $t.Stop(); $f.Close() }
})
$f.Add_Shown({
  Layout; [Windows.Forms.Cursor]::Hide()
  try { Set-Content -LiteralPath ($Estado + '.pronta') -Value ([DateTime]::UtcNow.ToString('o')) -Encoding ASCII } catch {}
  $t.Start()
})
[Windows.Forms.Application]::Run($f)
`;
function coverFile() { return path.join(ud(), 'atualizando.json'); }
function writeCover(state) {
  try { fs.writeFileSync(coverFile(), JSON.stringify(Object.assign({ em: new Date().toISOString() }, state)), 'utf8'); } catch (e) {}
}
function readCover() { try { return JSON.parse(fs.readFileSync(coverFile(), 'utf8')); } catch (e) { return null; } }
function showCover(state) {
  coverActive = true;
  writeCover(state);
  try { fs.unlinkSync(coverFile() + '.pronta'); } catch (e) {}
  try {
    const pid = +fs.readFileSync(path.join(ud(), 'atualizando.pid'), 'utf8');
    if (pid) { process.kill(pid, 0); return; } // cobertura já de pé: só troca o estado
  } catch (e) {}
  try {
    const f = path.join(ud(), 'atualizando.ps1'); fs.writeFileSync(f, '﻿' + SPLASH_PS, 'utf8');
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f, coverFile()], { detached: true, stdio: 'ignore', windowsHide: true });
    fs.writeFileSync(path.join(ud(), 'atualizando.pid'), String(p.pid)); p.unref();
    log('tela de cobertura ligada: ' + (state.stage || ''));
  } catch (e) { log('tela de cobertura não abriu: ' + e.message); }
}
// espera a cobertura confirmar que já está na tela antes de fechar o app
function waitCoverReady(timeoutMs) {
  const t0 = Date.now();
  return new Promise(res => {
    const tick = () => {
      try { if (fs.existsSync(coverFile() + '.pronta')) return res(true); } catch (e) {}
      if (Date.now() - t0 > (timeoutMs || 3000)) return res(false);
      setTimeout(tick, 120);
    };
    tick();
  });
}
function killCover() {
  try { const pid = +fs.readFileSync(path.join(ud(), 'atualizando.pid'), 'utf8'); fs.unlinkSync(path.join(ud(), 'atualizando.pid')); if (pid) exec('taskkill /PID ' + pid + ' /T /F', { windowsHide: true }); } catch (e) {}
  try { fs.unlinkSync(coverFile()); } catch (e) {}
  try { fs.unlinkSync(coverFile() + '.pronta'); } catch (e) {}
  coverActive = false;
}
// A versão nova (ou o reinício) assumiu: mostra "concluído" um instante e
// tira a cobertura só com a tela inicial já pintada por baixo.
function hideSplash() {
  const e = readCover();
  if (e && (e.stage === 'instalando' || e.stage === 'reiniciando')) {
    writeCover({ stage: 'concluido', title: e.stage === 'instalando' ? 'StarkOS atualizado!' : 'StarkOS de volta!',
      info: 'Versão ' + app.getVersion() + ' pronta. Bom jogo!', warn: '', percent: 100 });
    setTimeout(killCover, 3200);
    if (win && !win.isDestroyed()) win.webContents.send('update', { state: 'concluido', version: app.getVersion() });
  } else killCover();
}
ipcMain.handle('update:install', async () => {
  if (hidApi) hidApi.cloakOffNow('atualizar o StarkOS');
  flushCfg();
  if (consoleApi) consoleApi.beforeUpdate(app.getVersion(), updVer);
  quitting = true; sendCmd('poweroff'); // a barra do Windows não aparece durante a atualização
  sendUpd('instalando', { version: updVer });
  showCover({ stage: 'instalando', title: 'Atualizando o StarkOS',
    info: 'Instalando a versão ' + (updVer || 'nova') + ' e voltando para a tela inicial.',
    warn: 'Não desligue o PC.', percent: -1 });
  await waitCoverReady(4000); // handshake: só fecha com a cobertura já na tela
  writeCover({ stage: 'reiniciando', title: 'Reiniciando o StarkOS',
    info: 'Terminando a instalação e abrindo a versão nova.', warn: 'Não desligue o PC.', percent: -1 });
  if (autoUpdater) autoUpdater.quitAndInstall(true, true); // silencioso, sem janela do instalador
});

// ---------- Diagnostico (tela nos Ajustes) e novidades da atualizacao ----------
function registroTail(maxBytes) {
  try {
    const f = path.join(ud(), 'registro.txt'), size = fs.statSync(f).size;
    const len = Math.min(size, maxBytes || 262144), b = Buffer.alloc(len);
    const fd = fs.openSync(f, 'r'); fs.readSync(fd, b, 0, len, size - len); fs.closeSync(fd);
    return b.toString('utf8');
  } catch (e) { return ''; }
}
const sanitizeLog = t => String(t || '').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '(e-mail)').replace(/(senha|password|pw)\s*[:=]\s*\S+/gi, '$1: (escondido)');
function lastErrorInfo() {
  const lines = registroTail().split(/\r?\n/).filter(l => l.trim());
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/ERRO|PROBLEMA/.test(lines[i])) {
      const when = (lines[i].match(/^\S+/) || [''])[0];
      return { when, text: sanitizeLog(lines.slice(i, i + 6).join('\n')).slice(0, 800) };
    }
  }
  return null;
}
async function diagInfo() {
  const g = gameInfo(), c = scanCached(), erro = lastErrorInfo();
  return {
    version: app.getVersion(),
    windows: os.release(), arch: os.arch(),
    electron: process.versions.electron, node: process.versions.node,
    admin: await adminReady(),
    helper: helperPid ? 'administrador' : helper ? 'normal' : 'parado',
    game: g.game ? (g.title || g.id) : null,
    openGames: qrPublic(),
    update: { version: updVer, ready: updReady, notes: updVer ? updNotesText() : null },
    scanCachedAt: c ? c.at : null,
    sistema: 'Windows ' + os.release() + ' · ' + os.arch() + ' · ajudante ' + (helperPid ? 'administrador' : helper ? 'normal' : 'parado') + ' · isolamento do controle ' + (hidApi && hidApi.ready() ? 'pronto' : hidApi && hidApi.available() ? 'instalado, não pronto' : 'não instalado'),
    lastError: erro ? erro.text : null,
    lastErrorWhen: erro ? erro.when : null,
    problemas: readJson(path.join(ud(), 'problemas.json'), []).slice(-5),
    saude: consoleApi ? await consoleApi.health().catch(() => null) : null,
    logTail: sanitizeLog(registroTail(65536).split(/\r?\n/).filter(l => l.trim()).slice(-30).join('\n'))
  };
}

// ---------- Mod Menu God of War (dentro do jogo, 1.42.0) ----------
// Codigos simples documentados (base CheatDevicePS2/GPL via PS2Home) pra
// Orbes gastaveis = 0x302D28 (provado lendo a memoria dele: 55 na tela;
// 0x76D7D8=60000 e copia/total e nao muda a tela de Poderes). Armas:
// nivel sozinho nao mostra; escreve tambem o investimento (gain).
// SCUS-97399. A ISO dele e dublada/ripada (CRC 97464644): enderecos do
// executavel original, selo "a testar" ate ele confirmar no teste real.
// Dentro do jogo: escrita direta na memoria EE via PINE (servidor IPC do
// proprio PCSX2, TCP local 28011) = liga/desliga na hora, sem reiniciar.
// So escreve depois de confirmar pelo PINE que o jogo carregado e o
// SCUS-97399. O pnach continua gravado como reserva pra abertura do jogo.
// Nada e baixado (sem ROM/BIOS/modelo de outro jogo); ISO intacta.
const GOW_CHEATS = [
  // selo por item: aprovado so o que o Joao confirmou no teste real
  // (1.42.2, 16/12 11:39: magia, orbes, olhos e pulo duplo). Vida
  // infinita: 0x302D18 era copia save/display (1.42.3 barra caia).
  // 1.42.4: guarda documentada E001453B nunca bateu na ISO dele (lido
  // 0x3f80 = metade alta de 1.0f em 0x79597C) e a 2a escrita no maximo
  // ia SEM guarda no pnach, corrompendo o objeto: PCSX2 crashou
  // c0000005 ao ligar todos os mods (16/12 13:12). 1.42.5: cada guarda
  // protege UMA escrita e nunca escreve em 0x79597C; guarda 453B ->
  // HP 200.0, guarda 3F80 (versao dele, HP normalizado) -> HP 1.0.
  ['vida', 'Vida infinita', ['E001453B 1079597E','20795978 43480000','E0013F80 1079597E','20795978 3F800000'], 'na hora', 'a testar'],
  ['magia', 'Magia infinita', ['20302D1C 42C80000'], 'na hora', 'aprovado'],
  ['orbes', 'Orbes vermelhas no máximo', ['20302D28 0000EA60','2076D7D8 0000EA60'], 'na hora', 'aprovado'],
  ['olhos', 'Olhos de Górgona (vida maior)', ['00302D3F 00000018'], 'fica no save · a barra cresce ao salvar/reabrir', 'aprovado'],
  ['penas', 'Penas de Fênix (magia maior)', ['00302D40 00000018'], 'fica no save · a barra cresce ao salvar/reabrir', 'a testar'],
  ['chaves', 'Chaves das Musas', ['00302D41 00000002'], 'fica no save', 'a testar'],
  ['poderes', 'Todos os poderes/movimentos', ['10302D42 0000FFFF'], 'fica no save', 'a testar'],
  ['tesouros', 'Desbloquear tesouros/extras', ['202A12C8 FFFFFFFF'], 'fica no save · vale na tela de tesouros/novo jogo', 'a testar'],
  ['combo', 'Combo no máximo', ['2076D650 0000270F'], 'na hora', 'a testar'],
  ['pulo', 'Pulo duplo infinito', ['201E8E2C 00000000'], 'até fechar o jogo', 'aprovado'],
  // Armas: nivel 2 nas magias era nivel 2 (maximo e 3; Blades maximo 5)
  // e ganho 10000 nao cobria o custo total (Blades: 2250+3750+9000+...).
  // Agora: desbloqueio (bitmask poderes) + nivel maximo real + ganho
  // alto o bastante pra qualquer custo acumulado, nessa ordem.
  ['armas', 'Armas/magias nível máximo', ['10302D42 0000FFFF','2076D7F4 00000003','2076D7F8 00000003','2076D7FC 00000003','2076D800 00000003','2076D804 00000003','2076D808 00000005','2076D7DC 0001869F','2076D7E0 0001869F','2076D7E4 0001869F','2076D7E8 0001869F','2076D7EC 0001869F','2076D7F0 0001869F'], 'fica no save · confira na tela de Poderes', 'a testar']
];
const GOW_SKINS = [
  ['chef', 'Chef of War', 'oficial', 'Traje oficial do jogo. Orbes azuis x3.', 'linear-gradient(135deg,#f5f5f5,#c9a227)'],
  ['bubbles', 'Bubbles', 'oficial', 'Traje oficial do jogo. Orbes verdes x3.', 'linear-gradient(135deg,#37b6ff,#0b5fa5)'],
  ['tycoonius', 'Tycoonius', 'oficial', 'Traje oficial do jogo. Dano x2, orbes vermelhas x4.', 'linear-gradient(135deg,#2b2b3a,#8a6d1f)'],
  ['dairy', 'Dairy Bastard', 'oficial', 'Traje oficial do jogo. Magia infinita.', 'linear-gradient(135deg,#fff,#222)'],
  ['ares', 'Ares Armor', 'oficial', 'Traje oficial do jogo. Dano x2, defesa maior.', 'linear-gradient(135deg,#7a0d0d,#2b2b2b)'],
  ['dourado', 'Kratos Dourado', 'recolor', 'Recolor original StarkOS (texture replacement).', 'linear-gradient(135deg,#ffd700,#8a6d1f)'],
  ['gelo', 'Kratos Gelo', 'recolor', 'Recolor original StarkOS (texture replacement).', 'linear-gradient(135deg,#bfefff,#2563eb)'],
  ['sombra', 'Kratos Sombra', 'recolor', 'Recolor original StarkOS (texture replacement).', 'linear-gradient(135deg,#111,#4c1d95)'],
  ['original', 'Kratos original', 'original', 'Tira os recolors do StarkOS e volta ao visual do jogo.', 'linear-gradient(135deg,#e8e0d0,#7a1f1f)']
];
function gowModFile() { return path.join(ud(), 'mod-gow.json'); }
function gowModLoad() { try { return JSON.parse(fs.readFileSync(gowModFile(), 'utf8')); } catch (e) { return { on: [] }; } }
function gowEh(nome) { return /god\s*of\s*war|scus[-_ ]?97399/i.test(String(nome || '')); }
function gowRodando() {
  if (!helperGame) return false;
  if (gowEh(helperGame.name) || gowEh(helperGame.title) || gowEh(helperGame.id)) return true;
  // PCSX2 na frente e o ultimo lancamento de emulador foi o God of War
  return /pcsx2/i.test(String(helperGame.title || '') + ' ' + String(helperGame.name || ''))
    && lastEmuLaunch && lastEmuLaunch.emu === 'PCSX2' && gowEh(lastEmuLaunch.nome + ' ' + lastEmuLaunch.rom);
}
let gowBootOn = []; // cheats que ja estavam ligados quando o jogo abriu (pnach)
let gowPausado = false, gowFlagTicks = 0; // pausa p/ cena (Hydra); flags de save nao sao reescritas sem parar
function gowAoAbrir(nome) { if (gowEh(nome)) gowBootOn = (gowModLoad().on || []).slice(); }
// --- PINE (IPC do PCSX2): escrita na memoria EE com o jogo rodando ---
let pineSock = null, pineOk = false, pineEstado = 'desconhecido', pineBusy = false, pineFalhas = 0, pineVerificou = false;
function pineFecha() { try { pineSock && pineSock.destroy(); } catch (e) {} pineSock = null; pineOk = false; pineBusy = false; }
function pineMsg(cmds) { // cmds: [[opcode, Buffer args],...] -> pacote PINE
  const partes = cmds.map(([op, args]) => Buffer.concat([Buffer.from([op]), args || Buffer.alloc(0)]));
  const corpo = Buffer.concat(partes); const head = Buffer.alloc(4);
  head.writeUInt32LE(4 + corpo.length, 0); return Buffer.concat([head, corpo]);
}
function pinePede(cmds, cb) {
  if (!pineSock) return cb && cb(null);
  if (pineBusy) return cb && cb('busy'); // ocupado nao e erro: nao fecha o socket (1.42.4)
  pineBusy = true; let buf = Buffer.alloc(0); let feito = false;
  const timer = setTimeout(() => fim(null), 1500);
  const fim = r => { if (feito) return; feito = true; clearTimeout(timer); pineBusy = false; if (pineSock) { pineSock.removeListener('data', onData); } cb && cb(r); };
  const onData = d => { buf = Buffer.concat([buf, d]); if (buf.length >= 4 && buf.length >= buf.readUInt32LE(0)) fim(buf); };
  pineSock.on('data', onData);
  try { pineSock.write(pineMsg(cmds)); } catch (e) { fim(null); }
}
let pineUltimoLog = '';
function pineLog(msg) { if (msg !== pineUltimoLog) { pineUltimoLog = msg; log(msg); } } // sem repetir a cada 2 s no registro
function pineIdDoPacote(r) {
  // PINE MsgGameID (opcode 12): resposta = tamanho(4) + resultado(1) +
  // tamanho do texto uint32 LE (4, contando o \0 final) + texto + \0.
  // Ler o texto direto do byte 5 pegava o tamanho (0x0b) e o serial nunca
  // confirmava (1.42.0: cheats ligados e nada mudava). Fallback: texto cru.
  if (!r || r.length <= 5 || r[4] !== 0) return '';
  if (r.length >= 9) {
    const n = r.readUInt32LE(5);
    if (n > 0 && n <= 64 && 9 + n <= r.length + 1) {
      const t = r.slice(9, 9 + n).toString('utf8').replace(/\0.*$/, '').trim();
      if (t) return t;
    }
  }
  return r.slice(5).toString('utf8').replace(/[^\x20-\x7e].*$/, '').trim();
}
function pineConecta() {
  if (pineSock) return;
  const net = require('net');
  const s = net.connect(28011, '127.0.0.1'); pineSock = s; pineEstado = 'conectando';
  s.setTimeout(2500);
  s.on('connect', () => {
    // confirma o serial do jogo carregado antes de escrever qualquer coisa
    pinePede([[12, null]], r => {
      const id = pineIdDoPacote(r);
      if (/SCUS[-_]?97399/i.test(id)) { pineOk = true; pineEstado = 'conectado'; pineFalhas = 0; pineLog('mod gow: PINE conectado, jogo ' + id); }
      else { pineEstado = id ? 'outro-jogo' : 'sem-resposta'; pineLog('mod gow: PINE sem confirmar God of War (id=' + (id || '?') + '), nao escreve'); pineFecha(); }
    });
  });
  s.on('timeout', () => { pineEstado = 'sem-conexao'; pineFecha(); });
  s.on('error', () => { pineEstado = 'sem-conexao'; pineFecha(); });
  s.on('close', () => { if (pineSock === s) { pineSock = null; pineOk = false; pineBusy = false; } });
}
function gowEscritas(on, vidaVal) { // codigo PS2: 0=8bit 1=16bit 2=32bit; E=condicional (so pnach/guarda)
  const cmds = [];
  for (const [id, , codes] of GOW_CHEATS) if (on.includes(id)) for (const c of codes) {
    if (c[0] === 'E') continue; // condicional nao e escrita: guarda conferida antes
    if (id === 'vida') continue; // vida e escrita a parte, so com guarda conferida (vidaVal)
    const [a, v] = c.split(' '); const tipo = a[0]; const addr = parseInt(a, 16) & 0x0fffffff; const val = parseInt(v, 16) >>> 0;
    const args = Buffer.alloc(4 + (tipo === '0' ? 1 : tipo === '1' ? 2 : 4));
    args.writeUInt32LE(addr, 0);
    if (tipo === '0') args.writeUInt8(val & 0xff, 4); else if (tipo === '1') args.writeUInt16LE(val & 0xffff, 4); else args.writeUInt32LE(val, 4);
    cmds.push([tipo === '0' ? 4 : tipo === '1' ? 5 : 6, args]);
  }
  if (on.includes('vida') && vidaVal) { const a = Buffer.alloc(8); a.writeUInt32LE(0x00795978, 0); a.writeUInt32LE(vidaVal >>> 0, 4); cmds.push([6, a]); }
  return cmds;
}
let gowFreezeT = null, gowFreezeMs = 0;
function gowFreezeSync() {
  const on = gowModLoad().on || [];
  const quer = on.length && gowRodando() && !gowPausado;
  const ms = on.includes('vida') ? 80 : 400; // vida: barra nao pode cair visivelmente entre escritas
  if (quer && gowFreezeT && ms !== gowFreezeMs) { clearInterval(gowFreezeT); gowFreezeT = null; }
  if (quer && !gowFreezeT) {
    gowFreezeMs = ms;
    const escreve = (atual, vidaVal) => pinePede(gowEscritas(atual, vidaVal), r => {
      if (r === 'busy') return;
      if (!r || r[4] !== 0) { pineEstado = 'sem-conexao'; pineFecha(); return; }
      if (!pineVerificou) {
        pineVerificou = true;
        const alvo = atual.includes('vida') && vidaVal ? [0x00795978, vidaVal, 'vida'] : atual.includes('orbes') ? [0x00302D28, 0x0000EA60, 'orbes'] : atual.includes('magia') ? [0x00302D1C, 0x42C80000, 'magia'] : null;
        if (alvo) { const a = Buffer.alloc(4); a.writeUInt32LE(alvo[0], 0); setTimeout(() => pinePede([[2, a]], rr => { if (rr === 'busy') { pineVerificou = false; return; } const v = rr && rr.length >= 9 && rr[4] === 0 ? rr.readUInt32LE(5) : null; log('mod gow: PINE escreveu e leu de volta ' + alvo[2] + '=' + (v == null ? '?' : '0x' + v.toString(16)) + (v === alvo[1] ? ' (confere)' : ' (esperado 0x' + alvo[1].toString(16) + ')')); }), 60); }
      }
    });
    let tickN = 0;
    gowFreezeT = setInterval(() => { tickN++;
      const atual = gowModLoad().on || [];
      if (!atual.length || !gowRodando()) return gowFreezeSync();
      if (!pineSock) { if (++pineFalhas % 5 === 1) pineConecta(); return; }
      if (!pineOk) return;
      const soContinuos = tickN > 12 ? atual.filter(id => ['vida','magia','orbes'].includes(id)) : atual; // flags de save (poderes/olhos/tesouros): escreve no comeco e para, nao martela durante cena/carregamento (Hydra)
      if (atual.includes('vida')) { // guarda E001453B 1079597E: le 16bit, so escreve se for o Kratos
        const a = Buffer.alloc(4); a.writeUInt32LE(0x0079597E, 0);
        pinePede([[1, a]], r => {
          if (r === 'busy') return;
          if (!r || r[4] !== 0) { pineEstado = 'sem-conexao'; pineFecha(); return; }
          const guarda = r.length >= 7 ? r.readUInt16LE(5) : null;
          const vidaVal = guarda === 0x453B ? 0x43480000 : guarda === 0x3F80 ? 0x3F800000 : 0;
          if (!vidaVal) pineLog('mod gow: vida infinita aguardando guarda do Kratos (lido ' + (guarda == null ? '?' : '0x' + guarda.toString(16)) + '), nao escreve');
          escreve(tickN % 5 === 0 ? soContinuos : soContinuos.filter(id => id === 'vida'), vidaVal); // 80ms so vida; resto a 400ms, sem inundar o PINE
        });
      } else escreve(soContinuos, 0);
    }, ms);
    if (gowFreezeT.unref) gowFreezeT.unref();
  } else if (!quer && gowFreezeT) { clearInterval(gowFreezeT); gowFreezeT = null; gowFreezeMs = 0; pineFecha(); pineEstado = 'desconhecido'; }
}
setInterval(() => { try { gowFreezeSync(); if (!gowRodando()) gowBootOn = []; } catch (e) {} }, 2000).unref?.();
function gowEstado(msg) {
  const st = gowModLoad(); const on = st.on || [];
  return {
    on, rodando: gowRodando(), pine: pineEstado, pausado: gowPausado, msg: msg || null,
    cheats: GOW_CHEATS.map(([id, nome, , efeito, selo]) => ({ id, nome, efeito, selo: selo || 'a testar', pendenteReiniciar: gowBootOn.includes(id) && !on.includes(id) })),
    skins: GOW_SKINS.map(([id, nome, tipo, desc, bg]) => ({ id, nome, tipo, desc, bg, selo: 'a testar' }))
  };
}
function gowIniIni(raiz, pares) {
  try {
    const ini = path.join(raiz, 'inis', 'PCSX2.ini'); let t = fs.readFileSync(ini, 'utf8');
    for (const [k, v] of pares) {
      const re = new RegExp('^' + k + '\\s*=.*$', 'm');
      t = re.test(t) ? t.replace(re, k + ' = ' + v) : t.replace(/\s*$/, '\n' + k + ' = ' + v + '\n');
    }
    fs.writeFileSync(ini, t);
  } catch (e) { log('mod gow ini: ' + e); }
}
function gowAplicar(on) {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const raiz = path.join(local, 'Emuladores', 'PCSX2');
  const cheatsDir = path.join(raiz, 'cheats'); fs.mkdirSync(cheatsDir, { recursive: true });
  const antes = gowModLoad();
  // backup do save antes de ligar (no maximo 1 a cada 12h, nao enche o disco)
  let backupEm = antes.backupEm || 0;
  if (on.length && Date.now() - backupEm > 12 * 3600e3) {
    const saves = path.join(pastaJogosStark(), 'Saves', 'PS2');
    const dest = path.join(pastaJogosStark(), 'Backups', 'mod-gow-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'));
    try { if (fs.existsSync(saves)) { fs.mkdirSync(dest, { recursive: true }); for (const f of fs.readdirSync(saves)) { const a = path.join(saves, f); if (fs.statSync(a).isFile()) fs.copyFileSync(a, path.join(dest, f)); } backupEm = Date.now(); } } catch (e) { log('mod gow backup: ' + e); }
  }
  const linhas = ['gametitle=God of War (SCUS-97399) - Mod Menu StarkOS', ''];
  for (const [id, nome, codes] of GOW_CHEATS) if (on.includes(id)) {
    linhas.push('[Cheats\\' + nome + ']');
    for (const c of codes) { const [addr, val] = c.split(' '); linhas.push('patch=1,EE,' + addr + ',extended,' + val); }
    linhas.push('');
  }
  for (const crc of ['97464644', 'D6385328']) fs.writeFileSync(path.join(cheatsDir, 'SCUS-97399_' + crc + '.pnach'), linhas.join('\n'));
  gowIniIni(raiz, [['EnableCheats', 'true'], ['EnablePINE', 'true'], ['PINESlot', '28011']]);
  fs.writeFileSync(gowModFile(), JSON.stringify({ on, backupEm, gerenciados: antes.gerenciados || [] }));
  pineVerificou = false; pineUltimoLog = '';
  log('mod gow: ' + (on.length ? on.join(',') : 'tudo desligado') + (gowRodando() ? ' (dentro do jogo)' : ''));
  gowFreezeSync();
  const pend = gowBootOn.filter(id => !on.includes(id));
  const msg = !gowRodando() ? (on.length ? 'Ligado — vale ao abrir o God of War (e dá pra mexer no botão do meio dentro do jogo).' : 'Tudo desligado — jogo normal.')
    : pend.length ? 'Aplicado. Atenção: o que já estava ligado desde a abertura só desliga de vez ao reiniciar o jogo.'
    : pineOk ? 'Aplicado na hora, sem sair do jogo.'
    : 'Aplicado. Se não mudar na tela, feche e abra o jogo que vale (a ligação direta ainda está conectando).';
  return gowEstado(msg);
}
function gowSkin(id) {
  const skin = GOW_SKINS.find(x => x[0] === id);
  if (!skin) return gowEstado('Skin não encontrada.');
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const raiz = path.join(local, 'Emuladores', 'PCSX2');
  if (skin[2] === 'oficial') {
    // traje oficial nao troca no meio da fase (o jogo so escolhe na tela de
    // trajes/novo jogo): o caminho seguro e desbloquear os tesouros/extras.
    const on = new Set(gowModLoad().on || []); on.add('tesouros');
    const r = gowAplicar([...on]);
    r.msg = skin[1] + ': desbloqueio de tesouros/extras LIGADO (a testar) — o Kratos NÃO troca agora, porque o próprio jogo não troca traje no meio da fase. Caminho direto: feche e abra o God of War, comece um jogo novo e escolha ' + skin[1] + ' na tela de trajes.';
    return r;
  }
  const texDir = path.join(raiz, 'textures', 'SCUS-97399');
  if (skin[2] === 'original') {
    const st = gowModLoad(); let n = 0;
    for (const f of st.gerenciados || []) { try { if (dentroDe(f, texDir) && fs.existsSync(f)) { fs.unlinkSync(f); n++; } } catch (e) {} }
    fs.writeFileSync(gowModFile(), JSON.stringify({ ...st, gerenciados: [] }));
    return gowEstado(n ? 'Recolors do StarkOS removidos — vale ao reiniciar o jogo.' : 'Já estava no visual original do jogo.');
  }
  // recolor: prepara texture replacement; aplicar de verdade exige as
  // texturas capturadas (dump) da ISO dele neste PC — sem fingir instantaneo.
  try { fs.mkdirSync(path.join(texDir, 'replacements'), { recursive: true }); fs.mkdirSync(path.join(texDir, 'dumps'), { recursive: true }); } catch (e) {}
  gowIniIni(raiz, [['LoadTextureReplacements', 'true']]);
  let dumps = 0; try { dumps = fs.readdirSync(path.join(texDir, 'dumps')).filter(f => /\.png$/i.test(f)).length; } catch (e) {}
  return gowEstado(dumps
    ? skin[1] + ': texturas capturadas encontradas (' + dumps + '). A geração do recolor entra depois do teste no seu PC — ainda não aplicado (a testar).'
    : skin[1] + ': preparado (texture replacement ligado), mas ainda falta capturar as texturas do Kratos na sua ISO neste PC. Não aplicado ainda — selo a testar.');
}
ipcMain.handle('mod:gow', (e, acao, dados) => {
  try {
    if (acao === 'estado') { gowFreezeSync(); return gowEstado(); }
    if (acao === 'aplicar') return gowAplicar(Array.isArray(dados) ? dados.filter(id => GOW_CHEATS.some(c => c[0] === id)) : []);
    if (acao === 'desligar') return gowAplicar([]);
    if (acao === 'pausar') { gowPausado = true; gowFreezeSync(); return gowEstado('Cheats pausados: entre na cena (ex.: boca da Hydra) sem escrita na memória. Depois retome aqui. O que já estava no save continua.'); }
    if (acao === 'retomar') { gowPausado = false; gowFreezeSync(); return gowEstado('Cheats retomados.'); }
    if (acao === 'fechar') { hideModMenu(); return gowEstado(); }
    if (acao === 'skin') return gowSkin(String(dados || ''));
  } catch (err) { log('mod gow: ' + err); return { erro: String(err && err.message || err) }; }
  return null;
});

ipcMain.handle('diag:info', () => diagInfo());
ipcMain.handle('diag:copy', async () => {
  const info = await diagInfo();
  const text = [
    'StarkOS ' + info.version + ' · diagnostico de ' + new Date().toLocaleString('pt-BR'),
    'Windows: ' + info.windows + ' · ' + info.arch + ' · Electron ' + info.electron,
    'Permissao de administrador: ' + (info.admin ? 'sim' : 'nao') + ' · ajudante: ' + info.helper,
    'Jogo na frente: ' + (info.game || 'nenhum'),
    'Jogos abertos (Quick Resume): ' + (info.openGames.map(g => g.name).join(', ') || 'nenhum'),
    'Ultimo erro: ' + (info.lastError || 'nenhum no registro'),
    '', '----- ultimas linhas do registro -----',
    sanitizeLog(registroTail().split(/\r?\n/).slice(-100).join('\n'))
  ].join('\n').slice(0, 30000);
  let ok = false;
  try { require('electron').clipboard.writeText(text); ok = true; } catch (e) { log('diagnostico: copiar: ' + e); }
  return { ok, text };
});
ipcMain.handle('update:notes', async (e, version) => {
  const v = version || updVer;
  if (v && v !== updVer) { // a tela pediu as novidades de uma versao especifica
    const n = await fetchReleaseNotes(v);
    return { current: app.getVersion(), version: v, available: true, ready: updReady && v === updVer, notes: n || UPD_NOTES_GENERIC };
  }
  if (updVer && (!updNotes || updNotes.version !== updVer || updNotes.generic)) {
    const n = await fetchReleaseNotes(updVer);
    if (n) updNotes = { version: updVer, notes: n, generic: false };
  }
  return { current: app.getVersion(), version: updVer, available: !!updVer, ready: updReady, notes: updVer ? updNotesText() : null };
});

try { require('./features-main')({ ipcMain, app, dialog, shell, BrowserWindow, log, notice, getWin: () => win, sendCmd }); } catch (e) { log('novidades 1.40: ' + e.message); }
try { consoleApi = require('./console-main')({ ipcMain, app, log, notice }); } catch (e) { log('integração console 1.40.1: ' + e.message); }
try { migrarTarefaAdmin(); } catch (e) { log('admin: migração da tarefa não iniciou: ' + e.message); }
try {
  hidApi = require('./hidhide-main').init({
    log,
    starkExe: process.execPath,
    helperExe: helperExePath(),
    helperKind: () => helperKind,
    menuOuTecladoAberto: () => !!((overlay && overlay.isVisible()) || (kbdWin && !kbdWin.isDestroyed() && kbdWin.isVisible())),
    adminRun: (exe, args, timeout) => adminRunWait(exe, args, timeout),
    fastCloak: on => { sendCmd(on ? 'cloak|on' : 'cloak|off'); return true; },
    avisaCalmo: (t, x) => notice(t, x),
    avisaProblema: (t, x) => problem(t, x)
  });
} catch (e) { log('isolamento do controle não iniciou: ' + e.message); }
let savesApi = null;
try { savesApi = require('./saves-main')({ ipcMain, app, shell, log, cfgRead }); savesApi.start(); } catch (e) { log('backup de saves 1.40.3: ' + e.message); }

// ===================== Começo =====================
app.whenReady().then(() => {
  if (!gotLock) return;
  log('StarkOS ' + app.getVersion() + ' abrindo');
  try { remotoIniciar(); } catch (e) { log('controle pelo celular não iniciou: ' + e.message); }
  applyAuto();
  // deixa a Steam pronta escondida: os jogos da Steam abrem bem mais rápido
  setTimeout(steamWarm, 20000);
  // (o conserto automático do "entrar sem senha" foi tirado: o jeito do próprio Windows é o certo)

  exec('reg add HKCU\\Software\\Microsoft\\GameBar /v UseNexusForGameBarEnabled /t REG_DWORD /d 0 /f', { windowsHide: true });
  // o teclado de toque do Windows não abre sozinho ao clicar num campo de texto (sem teclado físico
  // ele aparecia gigante por cima do app): quem abre é sempre o teclado do StarkOS
  exec('reg add HKCU\\Software\\Microsoft\\TabletTip\\1.7 /v EnableDesktopModeAutoInvoke /t REG_DWORD /d 0 /f', { windowsHide: true });
  setMode('starkos');
  try { for (const f of fs.readdirSync(ud())) if (/^comando/.test(f)) fs.unlinkSync(path.join(ud(), f)); } catch (e) {}
  dlRestore();
  setTimeout(startStoreDl, 8000);
  setTimeout(startBtWatch, 12000);
  setTimeout(hideSplash, 20000); // rede de segurança: cobertura nunca fica pra sempre
  playtime = readJson(playFile(), {});
  estrelas.init({ ud: pdir, partition, sendCmd, openWeb: (k, u) => openWebApp(k, u), front: () => bringToFront(), prefs: avisoPrefs, toRenderer: ch => win && !win.isDestroyed() && win.webContents.send(ch) });
  steamGames().catch(() => {}).then(watchLib);
  if (ccGet().hud) setTimeout(() => setHud(true), 6000);
  createWin();
  if (consoleApi) { consoleApi.startVigia(); win.webContents.once('did-finish-load', () => setTimeout(() => consoleApi.confirmStart(), 3000)); setTimeout(() => consoleApi.confirmStart(), 15000); } // reserva: se o load já passou, confirma mesmo assim
  win.webContents.once('did-finish-load', () => { startHelper(); setTimeout(createOverlay, 3000); setTimeout(startTextHelper, 5000); setTimeout(hideSplash, 900); }); // cobertura sai só com a tela inicial pintada
  globalShortcut.register('CommandOrControl+Alt+S', () => { goStark(); win && win.webContents.send('overlay', gameInfo()); });

  try {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'src', 'icon.png')).resize({ width: 16, height: 16 }));
    tray.setToolTip('StarkOS');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Abrir StarkOS', click: () => goStark() },
      { label: 'Fechar StarkOS', click: () => app.quit() }
    ]));
    tray.on('click', () => goStark());
  } catch (e) {}
});

app.on('before-quit', () => { quitting = true; if (hidApi) hidApi.shutdownSync(); flushCfg(); try { writeJson(playFile(), playtime); } catch (e) {} if (!coverActive) setMode('windows'); }); // atualizando/reiniciando: modo continua starkos, desktop não aparece
app.on('will-quit', () => { if (hidApi) hidApi.shutdownSync(); flushCfg(); if (!coverActive) setMode('windows'); globalShortcut.unregisterAll(); });
app.on('window-all-closed', () => { quitting = true; if (!coverActive) setMode('windows'); app.quit(); });
