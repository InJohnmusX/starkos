// StarkOS Novo — ajudante nativo (Fase 2: Guide/teclado/Cursor).
//
// Processo separado, executavel proprio em caminho ESTAVEL (a
// whitelist do HidHide e por caminho exato; nunca powershell.exe).
// Le o controle global via XInput (botao do meio pela funcao nao
// documentada XInputGetStateEx, ordinal 100 — caminho ja provado no
// launcher 1.42.7 — com plano B View+Menu se ela sumir um dia),
// injeta mouse/teclas de navegacao, controla foco de janela e
// vigia o processo principal (watchdog).
//
// Regras duras:
//  - Cursor SO MANUAL: so o comando "cursor|on" (acao do Joao na
//    Guide) liga o controle-como-mouse. Abrir jogo/app/stream,
//    foco ou campo de texto NUNCA liga.
//  - Guide/teclado abertos (overlay|on / kbd|on) suspendem o
//    Cursor na hora e soltam clique preso: nada vaza p/ o jogo.
//  - Desligar/sair/morrer solta botao de mouse e restaura a seta
//    do Windows. Estado sempre verdadeiro (ack CURSOR|on/off).
//  - Mapa do Cursor (1.42.7, mantido pelo Joao em 2026-12-19):
//    A = clique esquerdo, X = clique direito (segurar arrasta),
//    B = voltar (Alt+esquerda, uma vez por aperto). Fora do
//    Cursor (Guide/teclado), B continua voltar/fechar via PAD|b.
//  - Lista fechada de comandos (ver src/ajudante-protocolo.js).
//
// Compilar: tools/compilar-ajudante.js (csc do .NET Framework que
// ja vem no Windows, nada baixado). Uso:
//   StarkOSNovoAjudante.exe --versao
//   StarkOSNovoAjudante.exe <pidDoMain> <hwndDaHome>
// Sem argumentos de arquivo/token: conversa por stdin/stdout.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Text;

public static class StarkNovoAjudante
{
    // Mesmas constantes do nucleo JS (src/cursor-core.js); um teste
    // confere a paridade p/ os dois lados nao divergirem.
    const int ZONA_MORTA = 9500;
    const int TETO_PX_TICK = 26;
    const int TICK_MS = 15;
    const int ROLAGEM_ZONA = 9000;
    const int ROLAGEM_UNIDADES = 60;
    const int REPOUSO_MAG_MAX = 14000;
    const int REPOUSO_EPS = 600;
    const int REPOUSO_MS = 1000;

    const int BTN_GUIDE = 0x0400;
    const int BTN_A = 0x1000;
    const int BTN_B = 0x2000;
    const int BTN_X = 0x4000;
    const int BTN_Y = 0x8000;

    [DllImport("xinput1_4.dll", EntryPoint = "#100")]
    static extern uint XInputGetStateEx(uint i, out XState s);
    [DllImport("xinput1_4.dll")]
    static extern uint XInputGetState(uint i, out XState s);
    [StructLayout(LayoutKind.Sequential)]
    struct XPad { public ushort buttons; public byte lt, rt; public short lx, ly, rx, ry; }
    [StructLayout(LayoutKind.Sequential)]
    struct XState { public uint packet; public XPad pad; }

    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int c);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] i, int size);
    [DllImport("user32.dll")] static extern IntPtr FindWindow(string cls, string titulo);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    // INPUT de teclado (uniao com o de mouse: mesmo tamanho total)
    [StructLayout(LayoutKind.Sequential)]
    struct KI { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Explicit, Size = 40)] // sizeof(INPUT) x64
    struct INPUTK
    {
        [FieldOffset(0)] public uint type;
        [FieldOffset(8)] public KI ki;
    }
    [DllImport("user32.dll", EntryPoint = "SendInput")]
    static extern uint SendInputK(uint n, INPUTK[] i, int size);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
    [StructLayout(LayoutKind.Sequential)]
    struct MI { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
    // Layout sequencial = sizeof(INPUT) certo nos dois mundos
    // (40 bytes em x64, 28 em x86), que e o que o SendInput exige.
    [StructLayout(LayoutKind.Sequential)]
    struct INPUT { public uint type; public MI mi; }

    // ---- seta do Windows (esquema do sistema) ----
    // Sem mouse fisico o Windows esconde a setinha; forcar o esquema
    // padrao + empurraozinho e o caminho provado do launcher atual.
    // A seta que o Joao ve mesmo e a propria do StarkOS (janelinha).
    [DllImport("user32.dll")] static extern IntPtr CreateCursor(IntPtr h, int x, int y, int w, int hh, byte[] andM, byte[] xorM);
    [DllImport("user32.dll")] static extern IntPtr LoadCursor(IntPtr h, int id);
    [DllImport("user32.dll")] static extern IntPtr CopyIcon(IntPtr h);
    [DllImport("user32.dll")] static extern bool SetSystemCursor(IntPtr c, uint id);
    [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint a, uint b, IntPtr c, uint d);
    static readonly int[] CURS = { 32512, 32513, 32514, 32515, 32516, 32640, 32641, 32642, 32643, 32644, 32645, 32646, 32648, 32649, 32650, 32651 };
    static bool cursorHidden = false, cursorForced = false;
    static IntPtr blankCur = IntPtr.Zero;
    static long lastCursorForce = 0;

    static void HideSystemCursor()
    {
        if (cursorHidden) return;
        cursorHidden = true; cursorForced = false;
        if (blankCur == IntPtr.Zero)
        {
            byte[] a = new byte[128], x = new byte[128];
            for (int i = 0; i < 128; i++) a[i] = 0xFF;
            blankCur = CreateCursor(IntPtr.Zero, 0, 0, 32, 32, a, x);
        }
        foreach (int id in CURS) SetSystemCursor(CopyIcon(blankCur), (uint)id);
    }

    static void ShowSystemCursor()
    {
        bool semMouse = GetSystemMetrics(19) == 0; // SM_MOUSEPRESENT
        if (!cursorHidden && !cursorForced && !semMouse) return;
        long now = DateTime.UtcNow.Ticks;
        if (!cursorHidden && cursorForced && now - lastCursorForce < 20000000) return;
        cursorHidden = false; cursorForced = true; lastCursorForce = now;
        SystemParametersInfo(0x57, 0, IntPtr.Zero, 0); // recarrega esquema
        foreach (int id in CURS)
        {
            IntPtr c = LoadCursor(IntPtr.Zero, id);
            if (c != IntPtr.Zero) SetSystemCursor(CopyIcon(c), (uint)id);
        }
        MouseMove(1, 0); MouseMove(-1, 0); // acorda a setinha sem sair do lugar
    }

    // ---- injecao de mouse (SendInput, como mouse de verdade) ----
    const uint MOUSE_MOVE = 0x0001, LEFT_DOWN = 0x0002, LEFT_UP = 0x0004,
        RIGHT_DOWN = 0x0008, RIGHT_UP = 0x0010, WHEEL = 0x0800, HWHEEL = 0x1000;

    static void SendMouse(uint flags, int dx, int dy, int data)
    {
        INPUT[] arr = new INPUT[1];
        arr[0].type = 0; // INPUT_MOUSE
        arr[0].mi.dx = dx; arr[0].mi.dy = dy;
        arr[0].mi.data = (uint)data; arr[0].mi.flags = flags;
        SendInput(1, arr, Marshal.SizeOf(typeof(INPUT)));
    }
    static void MouseMove(int dx, int dy) { SendMouse(MOUSE_MOVE, dx, dy, 0); }

    // ---- estado ----
    static volatile bool cursorOn = false;    // ligado MANUALMENTE
    static volatile bool overlayMode = false; // Guide aberta
    static volatile bool kbdMode = false;     // teclado aberto
    static volatile bool sair = false;
    static volatile long beat = 0;            // ultimo ping do main
    static bool esqBaixo = false, dirBaixo = false;
    // A/B/X/Y segurado na Guide nao vira clique/voltar ao retomar:
    // espera soltar (o B que fechou a Guide nao volta no jogo).
    static volatile bool aguardarSoltar = false;
    static int mainPid = 0;
    static IntPtr homeHwnd = IntPtr.Zero;
    static IntPtr janelaGuardada = IntPtr.Zero; // kbdprev

    static void Out(string s)
    {
        try { lock (typeof(StarkNovoAjudante)) { Console.Out.WriteLine(s); Console.Out.Flush(); } }
        catch { }
    }

    static void SoltarBotoes()
    {
        if (esqBaixo) { esqBaixo = false; SendMouse(LEFT_UP, 0, 0, 0); }
        if (dirBaixo) { dirBaixo = false; SendMouse(RIGHT_UP, 0, 0, 0); }
    }

    // B no Cursor = voltar, como no 1.42.7: Alt+esquerda uma vez
    // por aperto (navegador/app volta; nao e clique nenhum).
    // Seta e tecla estendida (flag 0x0001; soltar soma 0x0002).
    static void VoltarAltEsquerda()
    {
        keybd_event(0x12, 0, 0, UIntPtr.Zero);        // Alt desce
        keybd_event(0x25, 0, 0x0001, UIntPtr.Zero);   // esquerda desce
        keybd_event(0x25, 0, 0x0003, UIntPtr.Zero);   // esquerda sobe
        keybd_event(0x12, 0, 2, UIntPtr.Zero);        // Alt sobe
    }

    // Controle esta como mouse AGORA? (ligado e nao suspenso)
    static bool Emu() { return cursorOn && !overlayMode && !kbdMode; }

    // Foco controlado (receita provada): nunca espera janela travada,
    // AttachThreadInput + toque de Alt p/ passar a trava de primeiro
    // plano do Windows, sempre desfaz o attach.
    static void Front(IntPtr h)
    {
        if (h == IntPtr.Zero || !IsWindow(h) || IsHungAppWindow(h)) return;
        IntPtr fg = GetForegroundWindow();
        uint fpid; uint ft = fg == IntPtr.Zero ? 0 : GetWindowThreadProcessId(fg, out fpid);
        uint me = GetCurrentThreadId();
        bool att = ft != 0 && ft != me && !IsHungAppWindow(fg) && AttachThreadInput(me, ft, true);
        keybd_event(0x12, 0, 0, UIntPtr.Zero);
        keybd_event(0x12, 0, 2, UIntPtr.Zero);
        if (IsIconic(h)) ShowWindowAsync(h, 9); // SW_RESTORE
        ShowWindowAsync(h, 5);                  // SW_SHOW
        SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040 | 0x4000);
        SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040 | 0x4000);
        SetForegroundWindow(h);
        if (att) AttachThreadInput(me, ft, false);
    }

    // ---- digitacao ao vivo (teclado StarkOS, contrato do 1.42.7) ----
    static void DigitarTexto(string texto)
    {
        foreach (char c in texto)
        {
            if (c == '\n' || c == '\r') { TeclaVk(0x0D); continue; }
            INPUTK[] arr = new INPUTK[2];
            arr[0].type = 1; arr[0].ki.scan = c; arr[0].ki.flags = 0x0004; // UNICODE
            arr[1].type = 1; arr[1].ki.scan = c; arr[1].ki.flags = 0x0004 | 0x0002;
            SendInputK(2, arr, Marshal.SizeOf(typeof(INPUTK)));
        }
    }
    static void TeclaVk(byte vk)
    {
        keybd_event(vk, 0, 0, UIntPtr.Zero);
        keybd_event(vk, 0, 2, UIntPtr.Zero);
    }
    static string Decodificar(string b64)
    {
        try { return Encoding.UTF8.GetString(Convert.FromBase64String(b64)); }
        catch { return ""; }
    }

    static void TratarComando(string cmd)
    {
        if (cmd == "ping") { beat = DateTime.UtcNow.Ticks; Out("VIVO"); }
        else if (cmd == "cursor|on")
        {
            // Unica porta de ligar: comando do main apos acao manual
            // do Joao na Guide. Nenhum evento daqui liga sozinho.
            cursorOn = true;
            aguardarSoltar = true;
            ShowSystemCursor();
            Out("CURSOR|on");
            Out("EMU|" + (Emu() ? "1" : "0"));
        }
        else if (cmd == "cursor|off")
        {
            cursorOn = false;
            SoltarBotoes();
            HideSystemCursor();
            Out("EMU|0");
            Out("CURSOR|off");
        }
        else if (cmd == "overlay|on")
        {
            overlayMode = true; // nao apaga kbdMode: Guide+teclado somam
            SoltarBotoes();
            Out("EMU|0"); // seta propria some com a Guide aberta
        }
        else if (cmd == "overlay|off")
        {
            overlayMode = false;
            aguardarSoltar = true;
            if (Emu()) ShowSystemCursor();
            Out("EMU|" + (Emu() ? "1" : "0"));
        }
        else if (cmd == "kbd|on")
        {
            kbdMode = true;
            SoltarBotoes();
            Out("EMU|0");
        }
        else if (cmd == "kbd|off")
        {
            kbdMode = false;
            aguardarSoltar = true;
            if (Emu()) ShowSystemCursor();
            Out("EMU|" + (Emu() ? "1" : "0"));
        }
        else if (cmd.StartsWith("front|"))
        {
            long h;
            if (long.TryParse(cmd.Substring(6), out h)) Front(new IntPtr(h));
        }
        else if (cmd.StartsWith("estacionar|"))
        {
            string[] p = cmd.Split('|');
            int x, y;
            if (p.Length == 3 && int.TryParse(p[1], out x) && int.TryParse(p[2], out y)
                && x >= -7680 && x <= 7680 && y >= -4320 && y <= 4320)
            {
                SetCursorPos(x, y);
            }
        }
        else if (cmd.StartsWith("type|"))
        {
            string t = Decodificar(cmd.Substring(5));
            if (t.Length > 0 && t.Length <= 4096) DigitarTexto(t);
        }
        else if (cmd.StartsWith("gamerestore-type|"))
        {
            // Coleta: restaura o jogo minimizado e digita nele.
            if (janelaGuardada != IntPtr.Zero) Front(janelaGuardada);
            Thread.Sleep(250);
            string t = Decodificar(cmd.Substring(17));
            if (t.Length > 0 && t.Length <= 4096) DigitarTexto(t);
        }
        else if (cmd.StartsWith("key|"))
        {
            string k = cmd.Substring(4);
            if (k == "enter") TeclaVk(0x0D);
            else if (k == "back") TeclaVk(0x08);
            else if (k == "left") TeclaVk(0x25);
            else if (k == "right") TeclaVk(0x27);
            else if (k == "delete") TeclaVk(0x2E);
            else if (k == "all")
            {
                keybd_event(0x11, 0, 0, UIntPtr.Zero); // Ctrl
                TeclaVk(0x41);                          // A
                keybd_event(0x11, 0, 2, UIntPtr.Zero);
            }
        }
        else if (cmd == "kbdprev")
        {
            IntPtr fg = GetForegroundWindow();
            if (fg != IntPtr.Zero && fg != homeHwnd) janelaGuardada = fg;
        }
        else if (cmd == "kbdfocus" || cmd == "kbdback")
        {
            if (janelaGuardada != IntPtr.Zero) Front(janelaGuardada);
        }
        else if (cmd == "killosk")
        {
            // Fecha o teclado gigante do Windows (quem escreve e o
            // StarkOS). Melhor esforco: TabTip e OSK classico.
            IntPtr h = FindWindow("IPTip_Main_Window", null);
            if (h != IntPtr.Zero) PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero);
            h = FindWindow("OSKMainClass", null);
            if (h != IntPtr.Zero) PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero);
        }
        else if (cmd == "sair") { sair = true; }
        // fora da lista fechada: ignorado (o main ja barra antes)
    }

    public static int Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "--versao")
        {
            Console.WriteLine("StarkOSNovoAjudante 1");
            return 0;
        }
        if (args.Length < 2) return 2;
        long hwnd;
        if (!int.TryParse(args[0], out mainPid) || !long.TryParse(args[1], out hwnd)) return 2;
        homeHwnd = new IntPtr(hwnd);
        beat = DateTime.UtcNow.Ticks;

        // Comandos do main numa thread separada (stdin bloqueante).
        Thread leitor = new Thread(delegate()
        {
            try
            {
                string linha;
                while (!sair && (linha = Console.In.ReadLine()) != null)
                {
                    TratarComando(linha.Trim());
                }
            }
            catch { }
            sair = true; // main fechou o cano: encerra restaurando tudo
        });
        leitor.IsBackground = true;
        leitor.Start();

        Out("PRONTO");

        int xi = 2; // 2 = GetStateEx (botao do meio), 1 = publico, 0 = sem XInput
        int prevBtn = 0;
        bool guideDown = false, emergDone = false;
        long guideSince = 0;
        bool emuSent = false, conectadoSent = false, conectado = false;
        double accX = 0, accY = 0;
        int restX = 0, restY = 0, lastLx = 0, lastLy = 0;
        long paradoDesde = 0;
        int esperaRoda = 0, esperaRodaX = 0;
        long lastPad = 0;
        string frenteChave = "";
        long tick = 0;

        while (!sair)
        {
            try
            {
                long now = DateTime.UtcNow.Ticks;

                // Watchdog: main morreu/travou (sem ping ha 6 s) ou
                // processo sumiu => solta tudo, restaura a seta e sai.
                // Nunca deixa clique preso nem seta escondida p/ tras.
                if (now - beat > 60000000)
                {
                    Out("ERRO|main sem ping (watchdog)");
                    break;
                }
                if (tick % 67 == 0 && mainPid > 0)
                {
                    try { Process.GetProcessById(mainPid); }
                    catch { break; }
                }

                // ---- le ate 4 controles XInput e junta ----
                int btn = 0, lx = 0, ly = 0, rx = 0, ry = 0;
                _ltValor = 0; _rtValor = 0;
                bool algum = false;
                if (xi > 0)
                {
                    for (uint i = 0; i < 4; i++)
                    {
                        XState st; uint r = 1;
                        try { r = xi == 2 ? XInputGetStateEx(i, out st) : XInputGetState(i, out st); }
                        catch { xi = xi == 2 ? 1 : 0; break; }
                        if (r == 0)
                        {
                            algum = true;
                            btn |= st.pad.buttons;
                            if (st.pad.lt > _ltValor) _ltValor = st.pad.lt;
                            if (st.pad.rt > _rtValor) _rtValor = st.pad.rt;
                            if (Math.Abs((int)st.pad.lx) > Math.Abs(lx)) lx = st.pad.lx;
                            if (Math.Abs((int)st.pad.ly) > Math.Abs(ly)) ly = st.pad.ly;
                            if (Math.Abs((int)st.pad.rx) > Math.Abs(rx)) rx = st.pad.rx;
                            if (Math.Abs((int)st.pad.ry) > Math.Abs(ry)) ry = st.pad.ry;
                        }
                    }
                }
                if (algum != conectado)
                {
                    conectado = algum;
                    if (!conectado) SoltarBotoes();
                    Out(conectado ? "PAD|conectado" : "PAD|sem-controle");
                    conectadoSent = true;
                }
                else if (!conectadoSent && algum)
                {
                    Out("PAD|conectado");
                    conectadoSent = true;
                }

                int pressed = btn & ~prevBtn;
                int released = prevBtn & ~btn;
                if (aguardarSoltar)
                {
                    if ((btn & (BTN_A | BTN_B | BTN_X | BTN_Y)) == 0) aguardarSoltar = false;
                    else pressed &= ~(BTN_A | BTN_B | BTN_X | BTN_Y);
                }
                bool padActive = btn != 0 || Math.Abs(lx) > 9000 || Math.Abs(ly) > 9000
                    || Math.Abs(rx) > 9000 || Math.Abs(ry) > 9000;
                if (padActive) lastPad = now;

                // ---- janela em primeiro plano (p/ pausa da interface) ----
                if (tick % 17 == 0)
                {
                    IntPtr fg = GetForegroundWindow();
                    uint fpid = 0;
                    if (fg != IntPtr.Zero) GetWindowThreadProcessId(fg, out fpid);
                    bool meu = (int)fpid == mainPid || fg == homeHwnd;
                    bool cobre = false;
                    RECT r;
                    if (fg != IntPtr.Zero && GetWindowRect(fg, out r))
                    {
                        // Cobre a tela inteira: pode ser borderless ou
                        // fullscreen exclusivo — o Windows nao conta
                        // qual. Quem decide/avisa e o main, sem fingir
                        // deteccao que nao existe.
                        cobre = (r.r - r.l) >= GetSystemMetrics(0)
                            && (r.b - r.t) >= GetSystemMetrics(1);
                    }
                    string chave = fpid + "|" + fg.ToInt64() + "|" + (meu ? 1 : 0) + "|" + (cobre ? 1 : 0);
                    if (chave != frenteChave)
                    {
                        frenteChave = chave;
                        Out("FRENTE|" + fpid + "|" + fg.ToInt64() + "|" + (meu ? 1 : 0) + "|" + (cobre ? 1 : 0));
                    }
                }

                // ---- botao do meio (+ plano B View+Menu) ----
                bool guide = (btn & BTN_GUIDE) != 0 || ((btn & 0x30) == 0x30);
                if (guide && !guideDown)
                {
                    IntPtr fg = GetForegroundWindow();
                    uint fpid = 0;
                    if (fg != IntPtr.Zero) GetWindowThreadProcessId(fg, out fpid);
                    bool meu = (int)fpid == mainPid || fg == homeHwnd;
                    SoltarBotoes(); // Guide abrindo nunca deixa clique preso
                    Out(meu ? "GUIDE" : "COMBO");
                    guideSince = now;
                    emergDone = false;
                }
                if (guide && guideDown && !emergDone && now - guideSince > 100000000)
                {
                    emergDone = true; // segurado 10 s: main decide reiniciar
                    Out("EMERG");
                }
                if (!guide && guideDown)
                {
                    IntPtr fg2 = GetForegroundWindow();
                    uint fpid2 = 0;
                    if (fg2 != IntPtr.Zero) GetWindowThreadProcessId(fg2, out fpid2);
                    bool meu2 = (int)fpid2 == mainPid || fg2 == homeHwnd;
                    Out(meu2 ? "GUIDE|up" : "COMBO|up");
                }
                guideDown = guide;

                // ---- Guide/teclado abertos: controle navega, nao vaza ----
                if (overlayMode || kbdMode)
                {
                    if (emuSent) { emuSent = false; Out("EMU|0"); }
                    string dir = (btn & 0x1) != 0 || ly > 16000 ? "up"
                        : (btn & 0x2) != 0 || ly < -16000 ? "down"
                        : (btn & 0x4) != 0 || lx < -16000 ? "left"
                        : (btn & 0x8) != 0 || lx > 16000 ? "right" : null;
                    // Repeticao provada: primeiro passo na hora,
                    // espera 380 ms e depois repete a cada 120 ms.
                    if (dir != _ultimaDir)
                    {
                        if (_ultimaDir != null) Out("PAD|" + _ultimaDir + "|up");
                        _ultimaDir = dir;
                        if (dir != null) { Out("PAD|" + dir); _dirProxima = now + 3800000; }
                    }
                    else if (dir != null && now > _dirProxima)
                    {
                        Out("PAD|" + dir);
                        _dirProxima = now + 1200000;
                    }
                    // apertar E soltar: segurar X apaga continuo,
                    // RT segurado fixa maiuscula (teclado Xbox)
                    if ((pressed & 0x1000) != 0) Out("PAD|a");
                    if ((released & 0x1000) != 0) Out("PAD|a|up");
                    if ((pressed & 0x2000) != 0) Out("PAD|b");
                    if ((released & 0x2000) != 0) Out("PAD|b|up");
                    if ((pressed & 0x4000) != 0) Out("PAD|x");
                    if ((released & 0x4000) != 0) Out("PAD|x|up");
                    if ((pressed & 0x8000) != 0) Out("PAD|y");
                    if ((released & 0x8000) != 0) Out("PAD|y|up");
                    if ((pressed & 0x0010) != 0) Out("PAD|start");
                    if ((pressed & 0x0020) != 0) Out("PAD|view");
                    if ((pressed & 0x0040) != 0) Out("PAD|l3");
                    if ((pressed & 0x0080) != 0) Out("PAD|r3");
                    if ((pressed & 0x0100) != 0) Out("PAD|lb");
                    if ((released & 0x0100) != 0) Out("PAD|lb|up");
                    if ((pressed & 0x0200) != 0) Out("PAD|rb");
                    if ((released & 0x0200) != 0) Out("PAD|rb|up");
                    bool ltAgora = _ltValor > 100, rtAgora = _rtValor > 100;
                    if (ltAgora && !_ltBaixo) Out("PAD|lt");
                    if (!ltAgora && _ltBaixo && _ltValor < 30) Out("PAD|lt|up");
                    if (ltAgora || _ltValor < 30) _ltBaixo = ltAgora;
                    if (rtAgora && !_rtBaixo) Out("PAD|rt");
                    if (!rtAgora && _rtBaixo && _rtValor < 30) Out("PAD|rt|up");
                    if (rtAgora || _rtValor < 30) _rtBaixo = rtAgora;
                    prevBtn = btn;
                    Thread.Sleep(TICK_MS);
                    tick++;
                    continue;
                }
                _ultimaDir = null;

                bool emu = Emu() && !guide;
                if (emu != emuSent)
                {
                    emuSent = emu;
                    Out("EMU|" + (emu ? "1" : "0"));
                }

                if (emu)
                {
                    // zona morta redonda + centro de repouso (provado)
                    double sx = lx - restX, sy = ly - restY;
                    double mag = Math.Sqrt(sx * sx + sy * sy);
                    if (Math.Abs(lx - lastLx) < REPOUSO_EPS
                        && Math.Abs(ly - lastLy) < REPOUSO_EPS
                        && mag < REPOUSO_MAG_MAX)
                    {
                        if (paradoDesde == 0) paradoDesde = now;
                        else if (now - paradoDesde > (long)REPOUSO_MS * 10000)
                        {
                            restX = lx; restY = ly; sx = 0; sy = 0; mag = 0;
                        }
                    }
                    else paradoDesde = 0;
                    lastLx = lx; lastLy = ly;

                    double vx = 0, vy = 0;
                    if (mag > ZONA_MORTA)
                    {
                        double k = (mag - ZONA_MORTA) / (32767 - ZONA_MORTA) / mag;
                        vx = sx * k; vy = sy * k;
                    }
                    accX += Math.Sign(vx) * vx * vx * TETO_PX_TICK;
                    accY += -Math.Sign(vy) * vy * vy * TETO_PX_TICK;
                    int mx = (int)accX, my = (int)accY;
                    accX -= mx; accY -= my;
                    if (mx != 0 || my != 0) MouseMove(mx, my);

                    if (Math.Abs(ry) > ROLAGEM_ZONA)
                    {
                        if (esperaRoda <= 0)
                        {
                            SendMouse(WHEEL, 0, 0, ry > 0 ? ROLAGEM_UNIDADES : -ROLAGEM_UNIDADES);
                            esperaRoda = Math.Abs(ry) > 25000 ? 2 : 5;
                        }
                        else esperaRoda--;
                    }
                    else esperaRoda = 0;
                    if (Math.Abs(rx) > ROLAGEM_ZONA)
                    {
                        if (esperaRodaX <= 0)
                        {
                            SendMouse(HWHEEL, 0, 0, rx > 0 ? ROLAGEM_UNIDADES : -ROLAGEM_UNIDADES);
                            esperaRodaX = Math.Abs(rx) > 25000 ? 2 : 5;
                        }
                        else esperaRodaX--;
                    }
                    else esperaRodaX = 0;

                    // A = esquerdo, X = direito (segurar arrasta);
                    // B = voltar (Alt+esquerda), nunca clique.
                    if ((pressed & BTN_A) != 0)
                    {
                        esqBaixo = true;
                        SendMouse(LEFT_DOWN, 0, 0, 0);
                    }
                    if ((released & BTN_A) != 0 && esqBaixo)
                    {
                        esqBaixo = false;
                        SendMouse(LEFT_UP, 0, 0, 0);
                    }
                    if ((pressed & BTN_X) != 0)
                    {
                        dirBaixo = true;
                        SendMouse(RIGHT_DOWN, 0, 0, 0);
                    }
                    if ((released & BTN_X) != 0 && dirBaixo)
                    {
                        dirBaixo = false;
                        SendMouse(RIGHT_UP, 0, 0, 0);
                    }
                    if ((pressed & BTN_B) != 0) VoltarAltEsquerda();
                    if ((pressed & BTN_Y) != 0) Out("PAD|y"); // pede teclado
                    ShowSystemCursor();
                }
                else if ((prevBtn & BTN_A) != 0 && cursorOn)
                {
                    SoltarBotoes();
                }

                prevBtn = btn;
            }
            catch (Exception e)
            {
                Out("ERRO|" + e.Message.Replace("|", "-"));
            }
            Thread.Sleep(TICK_MS);
            tick++;
        }

        // Saida limpa em qualquer caminho: sem clique preso, seta do
        // Windows restaurada, Cursor desligado de verdade.
        SoltarBotoes();
        cursorOn = false;
        ShowSystemCursor();
        Out("EMU|0");
        Out("CURSOR|off");
        return 0;
    }

    static string _ultimaDir = null;
    static int _ltValor = 0, _rtValor = 0;
    static bool _ltBaixo = false, _rtBaixo = false;
    static long _dirProxima = 0;
}
