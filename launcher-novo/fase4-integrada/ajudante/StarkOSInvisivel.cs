// StarkOS Novo — Fase 4 "Windows invisível" (Claude, 19/12/2026).
//
// Ajudante PRÓPRIO, separado do StarkOSNovoAjudante (que lê o
// controle). Este só cuida do que o Windows mostra em volta do
// launcher, e sempre guarda o original antes para devolver igual:
//   - barra de tarefas escondida SEM matar o Explorer (ShowWindow
//     nas janelas da barra + área de trabalho de tela inteira),
//     re-escondida quando o Explorer reinicia (TaskbarCreated);
//   - avisos do Windows segurados (Assistente de foco "só alarmes"
//     + ToastEnabled=0, o mesmo do 1.42.7) e Game Bar fora do botão
//     do meio (UseNexusForGameBarEnabled=0, o mesmo do 1.42.7);
//   - tela de permissão do Windows (UAC) na área de trabalho normal
//     (PromptOnSecureDesktop=0, decisão do João em 19/12/2026, igual
//     ao 1.42.7): o Sim/Não continua aparecendo e perguntando igual,
//     só não escurece a tela — assim o Cursor do controle clica nele.
//     O UAC NÃO é desligado (EnableLUA intocado);
//   - área de trabalho que nunca aparece: fundo preto e ícones
//     escondidos SEM gravar no perfil (reinício/sair da conta já
//     volta o original sozinho) + área de trabalho/barra na frente
//     -> home do StarkOS na frente;
//   - foco: app/jogo aberto vem pra frente (app em tela cheia sem
//     borda; jogo só vem pra frente, estilo nunca é mexido); ao
//     fechar, volta pra home e janela estranha que pular atrás
//     nos primeiros segundos é minimizada;
//   - tecla Windows (Iniciar) segurada enquanto o StarkOS manda;
//   - o que ele NUNCA faz: matar Explorer, desligar UAC, mexer no
//     consent.exe em si (só onde a tela dele aparece, acima), na
//     tela de bloqueio, em processo de jogo (nada de suspender/ler
//     memória).
//
// Segurança contra queda: os originais ficam num arquivo de estado
// ANTES de qualquer mudança. Ajudante novo com estado "ativo=1" herda
// os originais (não grava "escondido" como se fosse original).
// Launcher morreu / stdin fechou -> restaura tudo e sai, a menos que
// o launcher tenha pedido "segurar|<s>" (atualização/reinício): aí
// espera um ajudante novo assumir; ninguém assumiu no prazo ->
// restaura. "--restaurar" restaura pelo arquivo, de uma vez.
//
// Compilar (Windows, csc do .NET Framework, igual ao outro):
//   csc /nologo /target:winexe /platform:x64 /optimize+
//       /out:StarkOSInvisivel.exe StarkOSInvisivel.cs
// Uso:
//   StarkOSInvisivel.exe --versao
//   StarkOSInvisivel.exe <pidDoLauncher> <hwndDaHome> [pastaEstado]
//   StarkOSInvisivel.exe --restaurar [pastaEstado]
//
// Lista FECHADA de comandos (stdin, uma linha cada) e eventos
// (stdout): ver src/invisivel-protocolo.js — os dois lados conferem.

using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace StarkOSNovo
{
    // ------------------------------------------------------------------
    // O que o Invisivel precisa do Windows. Real: Win32 (abaixo). Teste:
    // FakeWin em testes/InvisivelTeste.cs (roda com mono, sem Windows).
    // ------------------------------------------------------------------
    public struct Ret { public int l, t, r, b; public Ret(int l, int t, int r, int b) { this.l = l; this.t = t; this.r = r; this.b = b; } public override string ToString() { return l + "," + t + "," + r + "," + b; } }
    public struct Janela
    {
        public long h; public int pid; public string proc; public string classe;
        public bool visivel; public bool dono; // tem dono (janela filha/diálogo do app)
        public Ret ret;
    }
    public interface IWin
    {
        Janela Frente();
        Janela Info(long h);
        bool Existe(long h);
        bool ProcessoVivo(int pid);
        int Pai(int pid);
        List<Janela> JanelasDe(int pid);
        void Trazer(long h);
        void Minimizar(long h);
        void TelaCheiaSemBorda(long h);
        Ret Monitor();
        bool BarraVisivel();
        void Barra(bool mostrar);
        Ret AreaTrabalho();
        void AreaTrabalho(Ret r);
        string Papel();
        void Papel(string caminho);
        int CorFundo();
        void CorFundo(int rgb);
        bool IconesVisiveis();
        void Icones(bool mostrar);
        string Reg(string chave, string valor);      // null = não existe
        void Reg(string chave, string valor, string dword); // null = apagar
        int Foco();                                  // Assistente de foco: 0/1/2, -1 = não deu p/ ler
        bool Foco(int perfil);
        long Agora();                                // ms
        void Log(string s);
    }

    // ------------------------------------------------------------------
    // Estado salvo: chave=valor, gravado atômico (tmp + troca).
    // ------------------------------------------------------------------
    public class Estado
    {
        public Dictionary<string, string> v = new Dictionary<string, string>();
        public string caminho;
        public Estado(string caminho) { this.caminho = caminho; }
        public static Estado Ler(string caminho)
        {
            var e = new Estado(caminho);
            try
            {
                foreach (var l in File.ReadAllLines(caminho))
                {
                    int i = l.IndexOf('=');
                    if (i > 0) e.v[l.Substring(0, i)] = l.Substring(i + 1);
                }
            }
            catch { }
            return e;
        }
        public bool Ativo { get { string a; return v.TryGetValue("ativo", out a) && a == "1"; } }
        public string Pega(string k) { string a; return v.TryGetValue(k, out a) ? a : null; }
        public void Gravar()
        {
            try
            {
                var sb = new StringBuilder();
                foreach (var kv in v) sb.Append(kv.Key).Append('=').Append(kv.Value).Append('\n');
                string tmp = caminho + ".tmp";
                File.WriteAllText(tmp, sb.ToString());
                if (File.Exists(caminho)) File.Delete(caminho);
                File.Move(tmp, caminho);
            }
            catch { }
        }
        public void Apagar() { try { File.Delete(caminho); } catch { } v.Clear(); }
        public static string B64(string s) { return s == null ? "-" : Convert.ToBase64String(Encoding.UTF8.GetBytes(s)); }
        public static string DeB64(string s) { if (s == null || s == "-") return null; try { return Encoding.UTF8.GetString(Convert.FromBase64String(s)); } catch { return null; } }
    }

    // ------------------------------------------------------------------
    // A regra (sem P/Invoke): comandos, eventos e o que fazer em cada
    // mudança de janela. Tudo aqui é testado no mono com FakeWin.
    // ------------------------------------------------------------------
    public class Invisivel
    {
        public const string VERSAO = "StarkOSInvisivel 1";
        const string K_TOAST = @"HKCU\Software\Microsoft\Windows\CurrentVersion\PushNotifications";
        const string K_GAMEBAR = @"HKCU\Software\Microsoft\GameBar";
        // PromptOnSecureDesktop: o Windows le HKLM (igual ao 1.42.7,
        // ajudante administrador). Aqui NAO se grava HKCU (seria
        // inerte): quem grava e' o one-shot elevado --uac-normal /
        // --uac-restaurar (Programa), guardando o original antes.
        // EnableLUA nunca é tocado: o UAC segue ligado e perguntando.
        const string K_UAC = @"HKCU\Software\Microsoft\Windows\CurrentVersion\Policies\System";
        // Processos/janelas do Windows que o foco NUNCA briga:
        // permissão (UAC), bloqueio, Iniciar/pesquisa/teclado de toque,
        // alt-tab. Aparecem por um instante e somem sozinhos.
        static readonly string[] NUNCA_BRIGA_PROC = { "consent", "lockapp", "logonui", "credentialuibroker",
            "startmenuexperiencehost", "searchapp", "searchui", "searchhost", "shellexperiencehost",
            "textinputhost", "starkosnovoajudante", "starkosinvisivel" };
        static readonly string[] NUNCA_BRIGA_CLASSE = { "MultitaskingViewFrame", "TaskSwitcherWnd",
            "ForegroundStaging", "XamlExplorerHostIslandWindow", "Windows.UI.Core.CoreWindow" };
        // Lojas/launchers: aparecem ANTES do jogo ("Iniciando...",
        // atualização, DirectX). Nunca viram "o jogo" da espera e
        // nunca são minimizados durante a espera (podem pedir algo).
        static readonly string[] LANCADOR_PROC = { "steam", "steamwebhelper", "epicgameslauncher", "epicwebhelper",
            "galaxyclient", "eadesktop", "eabackgroundservice", "ubisoftconnect", "upc", "battle.net",
            "riotclientux", "riotclientservices", "rockstarlauncher", "heroic", "lutris", "playnite.desktopapp" };
        static readonly string[] CLASSE_DESKTOP = { "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd" };

        readonly IWin w; readonly Action<string> sai; readonly Estado est;
        public int paiPid; public long casa;
        public long overlay; // Guide/teclado abertos: ninguem puxa home/jogo por cima
        public HashSet<int> meus = new HashSet<int>();
        public bool ativo, teclaWin = true;
        // app acompanhado
        public int appPid; public long appH; public string appTipo = "app";
        public long esperaAte; string esperaTipo = "app";
        long fechouEm = -1000000;          // quando o app fechou (janela estranha atrás)
        public long segurarAte = 0;
        bool uacAvisado;
        string ultimaFrente = "";
        long ultimoDesktopFront = -1000000;
        public const int JANELA_ESTRANHA_MS = 3000;

        public Invisivel(IWin w, Action<string> sai, Estado est) { this.w = w; this.sai = sai; this.est = est; }

        // ---------------- comandos ----------------
        public bool Comando(string linha)
        {
            if (linha == null) return false;
            string c = linha.Trim();
            string[] p = c.Split('|');
            int n; long h;
            switch (p[0])
            {
                case "ping": if (p.Length == 1) { sai("VIVO"); return true; } break;
                case "ligar": if (p.Length == 1) { Ligar(); return true; } break;
                case "desligar": if (p.Length == 1) { Restaurar("pedido"); return true; } break;
                case "casa":
                    if (p.Length == 2 && long.TryParse(p[1], out h) && h > 0) { casa = h; return true; }
                    break;
                case "overlay":
                    if (p.Length == 2 && long.TryParse(p[1], out h) && h >= 0) { overlay = h; return true; }
                    break;
                case "meu":
                    if (p.Length == 2 && int.TryParse(p[1], out n) && n > 0) { meus.Add(n); return true; }
                    break;
                case "espera":
                    if (p.Length == 3 && int.TryParse(p[1], out n) && n >= 1 && n <= 180 && (p[2] == "app" || p[2] == "jogo"))
                    { esperaAte = w.Agora() + n * 1000L; esperaTipo = p[2]; appPid = 0; appH = 0; return true; }
                    break;
                case "app":
                    if (p.Length == 3 && int.TryParse(p[1], out n) && n > 0 && (p[2] == "app" || p[2] == "jogo"))
                    { appPid = n; appH = 0; appTipo = p[2]; esperaAte = 0; AcharJanelaApp(); return true; }
                    break;
                case "voltar":
                    if (p.Length == 1) { appPid = 0; appH = 0; esperaAte = 0; TrazerCasa("voltar"); return true; }
                    break;
                case "segurar":
                    if (p.Length == 2 && int.TryParse(p[1], out n) && n >= 5 && n <= 120)
                    { segurarAte = w.Agora() + n * 1000L; sai("SEGURANDO|" + n); return true; }
                    break;
                case "tecla_win":
                    if (p.Length == 2 && (p[1] == "on" || p[1] == "off")) { teclaWin = p[1] == "on"; return true; }
                    break;
                case "sair": if (p.Length == 1) { Restaurar("sair"); return true; } break;
            }
            sai("ERRO|comando-recusado");
            return false;
        }

        // ---------------- ligar / restaurar ----------------
        public void Ligar()
        {
            if (!est.Ativo)
            {
                // Guarda TUDO antes de mudar qualquer coisa.
                est.v.Clear();
                est.v["area"] = w.AreaTrabalho().ToString();
                est.v["papel"] = Estado.B64(w.Papel());
                est.v["cor"] = w.CorFundo().ToString();
                est.v["icones"] = w.IconesVisiveis() ? "1" : "0";
                est.v["toast"] = w.Reg(K_TOAST, "ToastEnabled") ?? "-";
                est.v["gamebar"] = w.Reg(K_GAMEBAR, "UseNexusForGameBarEnabled") ?? "-";
                est.v["foco"] = w.Foco().ToString();
                est.v["ativo"] = "1";
                est.Gravar();
            }
            else
            {
                w.Log("estado ativo encontrado: herdando os originais (nao regrava)");
            }
            ativo = true;
            EsconderBarra();
            w.Papel("");
            w.CorFundo(0);
            w.Icones(false);
            w.Reg(K_TOAST, "ToastEnabled", "0");
            w.Reg(K_GAMEBAR, "UseNexusForGameBarEnabled", "0");
            // Só mexe no Assistente de foco se deu p/ ler o original
            // (senão não teria como devolver).
            bool focoOk = est.Pega("foco") != "-1" && w.Foco(2);
            sai("ESTADO|barra=0|avisos=0|fundo=preto|gamebar=0|foco=" + (focoOk ? "alarmes" : "falhou"));
        }
        public void EsconderBarra()
        {
            w.Barra(false);
            Ret m = w.Monitor(), a = w.AreaTrabalho();
            if (a.l != m.l || a.t != m.t || a.r != m.r || a.b != m.b) w.AreaTrabalho(m);
        }
        public void Restaurar(string motivo)
        {
            Estado e = est.Ativo ? est : Estado.Ler(est.caminho);
            w.Barra(true);
            if (e.Ativo)
            {
                Ret r; if (ParseRet(e.Pega("area"), out r)) w.AreaTrabalho(r);
                string papel = Estado.DeB64(e.Pega("papel")); if (papel != null) w.Papel(papel);
                int cor; if (int.TryParse(e.Pega("cor"), out cor)) w.CorFundo(cor);
                w.Icones(e.Pega("icones") != "0");
                string t = e.Pega("toast"); w.Reg(K_TOAST, "ToastEnabled", t == "-" ? null : t);
                string g = e.Pega("gamebar"); w.Reg(K_GAMEBAR, "UseNexusForGameBarEnabled", g == "-" ? null : g);
                // "uac" ausente = estado de versão que nunca mexeu nisso:
                // não inventa valor. "-" = não existia, volta a não existir.
                string u = e.Pega("uac"); if (u != null) w.Reg(K_UAC, "PromptOnSecureDesktop", u == "-" ? null : u);
                int f; if (int.TryParse(e.Pega("foco"), out f) && f >= 0) w.Foco(f);
                e.Apagar();
            }
            else
            {
                // Sem arquivo (nunca ligou ou já restaurou): só garante a
                // barra e os ícones à vista. Não inventa valores.
                w.Icones(true);
            }
            est.v.Clear();
            ativo = false;
            sai("RESTAURADO|" + motivo);
        }
        static bool ParseRet(string s, out Ret r)
        {
            r = new Ret();
            if (s == null) return false;
            var p = s.Split(',');
            if (p.Length != 4) return false;
            return int.TryParse(p[0], out r.l) && int.TryParse(p[1], out r.t) && int.TryParse(p[2], out r.r) && int.TryParse(p[3], out r.b)
                && r.r > r.l && r.b > r.t;
        }

        // ---------------- Explorer reiniciou ----------------
        public void ExplorerReiniciou()
        {
            if (!ativo) return;
            EsconderBarra(); w.Icones(false);
            sai("EXPLORER");
        }

        // ---------------- tecla Windows ----------------
        public bool SegurarTeclaWin() { return ativo && teclaWin; }

        // ---------------- foco ----------------
        bool EhMeu(Janela j) { return j.h == casa || (overlay != 0 && j.h == overlay) || meus.Contains(j.pid) || (paiPid > 0 && j.pid == paiPid); }
        static bool Em(string[] lista, string s) { foreach (var x in lista) if (string.Equals(x, s, StringComparison.OrdinalIgnoreCase)) return true; return false; }
        bool NuncaBriga(Janela j) { return Em(NUNCA_BRIGA_PROC, j.proc) || Em(NUNCA_BRIGA_CLASSE, j.classe) || j.classe == "#32770" && j.dono; }
        bool DoApp(Janela j)
        {
            if (appPid <= 0) return false;
            if (j.pid == appPid) return true;
            int p = j.pid;
            for (int i = 0; i < 6 && p > 0; i++) { p = w.Pai(p); if (p == appPid) return true; }
            return false;
        }
        void TrazerCasa(string motivo)
        {
            // Guide/teclado abertos vencem (arbitro de foco): mantem o
            // overlay na frente; a home volta quando ele fechar (main).
            if (overlay != 0 && w.Existe(overlay)) { w.Trazer(overlay); sai("FOCO|overlay|" + motivo); return; }
            if (casa == 0) return;
            w.Trazer(casa);
            sai("FOCO|casa|" + motivo);
        }
        void AdotarApp(Janela j, string tipo)
        {
            appH = j.h; appPid = j.pid; appTipo = tipo; esperaAte = 0;
            if (tipo == "app") w.TelaCheiaSemBorda(j.h);
            w.Trazer(j.h);
            sai("APP|" + j.pid + "|" + j.h + "|" + tipo);
        }
        void AcharJanelaApp()
        {
            foreach (var j in w.JanelasDe(appPid))
                if (j.visivel && !j.dono) { AdotarApp(j, appTipo); return; }
        }

        // Chamado quando a janela da frente muda (gancho do Windows) e
        // no tique (reserva, caso o gancho perca um aviso).
        public void FrenteMudou()
        {
            if (!ativo) return;
            Janela j = w.Frente();
            long agora = w.Agora();
            string chave = j.h + "|" + j.pid;
            bool nova = chave != ultimaFrente; ultimaFrente = chave;

            if (Em(new[] { "consent", "credentialuibroker" }, j.proc))
            {
                if (!uacAvisado) { uacAvisado = true; sai("AVISO|uac"); }
                return; // tela de permissão: nunca briga, nunca mexe
            }
            if (uacAvisado) { uacAvisado = false; sai("AVISO|uac-saiu"); }
            if (j.h == 0 || Em(CLASSE_DESKTOP, j.classe))
            {
                // Área de trabalho/barra na frente: home na frente. Com
                // app aberto e vivo, volta o app (ex.: Win+D, clique fora).
                if (agora - ultimoDesktopFront < 400) return; // sem martelar
                ultimoDesktopFront = agora;
                if (overlay != 0 && w.Existe(overlay)) { w.Trazer(overlay); sai("FOCO|overlay|desktop"); }
                else if (appH != 0 && w.Existe(appH)) { w.Trazer(appH); sai("FOCO|app|desktop"); }
                else TrazerCasa("desktop");
                return;
            }
            if (NuncaBriga(j) || EhMeu(j)) return;

            // Esperando o app que acabou de ser aberto: a 1a janela de
            // fora, visível e sem dono, é ele (Steam/Epic abrem o jogo
            // por outro processo, por isso não dá para exigir o pid).
            if (esperaAte > agora && Em(LANCADOR_PROC, j.proc)) { if (nova) sai("FRENTE|" + j.pid + "|" + j.proc); return; }
            if (esperaAte > agora && overlay == 0 && j.visivel && !j.dono) { AdotarApp(j, esperaTipo); return; }
            if (DoApp(j)) { if (appH == 0 && j.visivel && !j.dono) AdotarApp(j, appTipo); return; }

            // App acabou de fechar e uma janela qualquer pulou atrás
            // (Steam principal, Explorer...): minimiza e volta a home.
            if (nova && overlay == 0 && agora - fechouEm < JANELA_ESTRANHA_MS && j.visivel && !j.dono)
            {
                w.Minimizar(j.h);
                TrazerCasa("janela-estranha");
                sai("FRENTE_ESTRANHA|" + j.proc);
                return;
            }
            if (nova) sai("FRENTE|" + j.pid + "|" + j.proc);
        }

        // Tique de ~250 ms: reservas e prazos.
        public bool Tique()
        {
            long agora = w.Agora();
            if (ativo)
            {
                if (w.BarraVisivel()) { EsconderBarra(); w.Log("barra reapareceu: escondida de novo"); }
                if (appPid > 0 && appH != 0 && !w.Existe(appH))
                {
                    // A janela do app sumiu. Jogo às vezes troca de janela
                    // (launcher -> jogo): se o processo vive e tem outra
                    // janela, segue com ela; senão, fechou.
                    long antes = appH; appH = 0;
                    if (w.ProcessoVivo(appPid)) AcharJanelaApp();
                    if (appH == 0)
                    {
                        int pid = appPid; appPid = 0; fechouEm = agora;
                        sai("FECHOU|" + pid + "|" + antes);
                        TrazerCasa("app-fechou");
                    }
                }
                if (appPid > 0 && appH == 0 && esperaAte == 0 && !w.ProcessoVivo(appPid))
                { int pid = appPid; appPid = 0; fechouEm = agora; sai("FECHOU|" + pid + "|0"); TrazerCasa("app-fechou"); }
                if (esperaAte != 0 && agora > esperaAte) { esperaAte = 0; sai("ESPERA|venceu"); TrazerCasa("espera-venceu"); }
                FrenteMudou();
            }
            // Launcher sumiu: restaura e sai, a não ser que esteja segurando.
            if (paiPid > 0 && !w.ProcessoVivo(paiPid))
            {
                if (segurarAte > agora) return true;
                Restaurar(segurarAte != 0 ? "segurar-venceu" : "launcher-morreu");
                return false;
            }
            return true;
        }
        public void FimDaEntrada()
        {
            // stdin fechou: o launcher saiu. Segurando = espera o novo.
            if (segurarAte > w.Agora()) return;
            Restaurar("entrada-fechou");
        }
        public void Assumido()
        {
            // Ajudante novo assumiu (atualização): sai SEM restaurar;
            // o novo herda os originais pelo arquivo de estado.
            sai("ASSUMIDO");
        }
    }

#if !TESTE
    // ------------------------------------------------------------------
    // Windows de verdade.
    // ------------------------------------------------------------------
    public class Win32 : IWin
    {
        [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
        [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public RECT rcMonitor, rcWork; public uint dwFlags; }
        delegate bool EnumProc(IntPtr h, IntPtr l);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder b, int n);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
        [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int cmd);
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
        [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr extra);
        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] static extern IntPtr SetWindowLongPtr(IntPtr h, int i, IntPtr v);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
        [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string t);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr after, string c, string t);
        [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
        [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")] static extern bool SPIRect(uint a, uint b, ref RECT r, uint f);
        [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW", CharSet = CharSet.Unicode)] static extern bool SPIStr(uint a, uint b, StringBuilder s, uint f);
        [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW", CharSet = CharSet.Unicode)] static extern bool SPISet(uint a, uint b, string s, uint f);
        [DllImport("user32.dll")] static extern uint GetSysColor(int i);
        [DllImport("user32.dll")] static extern bool SetSysColors(int n, int[] el, uint[] cor);
        [DllImport("ntdll.dll")] static extern int NtQueryWnfStateData(ref ulong nome, IntPtr tipo, IntPtr escopo, out uint carimbo, byte[] buf, ref uint tam);
        [DllImport("ntdll.dll")] static extern int NtUpdateWnfStateData(ref ulong nome, byte[] buf, uint tam, IntPtr tipo, IntPtr escopo, uint carimbo, uint conferir);

        // WNF_SHEL_QUIETHOURS_ACTIVE_PROFILE_CHANGED: perfil do
        // Assistente de foco (0 desligado, 1 prioridade, 2 só alarmes).
        // Não é API documentada: se o Windows recusar, fica "falhou" no
        // ESTADO e os avisos seguem só pelo ToastEnabled (como 1.42.7).
        const ulong WNF_FOCO = 0x0D83063EA3BF1C75UL;

        public Action<string> log = s => { };
        public void Log(string s) { log(s); }
        public long Agora() { return Environment.TickCount & 0x7fffffffL; }
        static string Cls(IntPtr h) { var b = new StringBuilder(256); GetClassName(h, b, 256); return b.ToString(); }
        // Processos pela foto do sistema (Toolhelp): NENHUM handle é
        // aberto no processo (jogo com anti-cheat vê só o que o
        // Gerenciador de Tarefas vê). Foto reaproveitada por 200 ms.
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct PE32 { public uint tam, uso, pid; public IntPtr heap; public uint modulo, fios, pai; public int prio; public uint flags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe; }
        [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint f, uint pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr s, ref PE32 e);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr s, ref PE32 e);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        Dictionary<int, KeyValuePair<int, string>> foto = new Dictionary<int, KeyValuePair<int, string>>();
        long fotoEm = -1000;
        Dictionary<int, KeyValuePair<int, string>> Foto()
        {
            long t = Agora();
            if (t - fotoEm < 200 && t >= fotoEm) return foto;
            var d = new Dictionary<int, KeyValuePair<int, string>>();
            IntPtr s = CreateToolhelp32Snapshot(2 /*TH32CS_SNAPPROCESS*/, 0);
            if (s != new IntPtr(-1))
            {
                var e = new PE32(); e.tam = (uint)Marshal.SizeOf(typeof(PE32));
                if (Process32FirstW(s, ref e))
                    do
                    {
                        string n = (e.exe ?? "").ToLowerInvariant();
                        if (n.EndsWith(".exe")) n = n.Substring(0, n.Length - 4);
                        d[(int)e.pid] = new KeyValuePair<int, string>((int)e.pai, n);
                    } while (Process32NextW(s, ref e));
                CloseHandle(s);
                foto = d; fotoEm = t;
            }
            return foto;
        }
        string Nome(int pid) { KeyValuePair<int, string> x; return pid > 0 && Foto().TryGetValue(pid, out x) ? x.Value : ""; }
        Janela Ler(IntPtr h)
        {
            var j = new Janela { h = h.ToInt64(), proc = "", classe = "" };
            if (h == IntPtr.Zero || !IsWindow(h)) { j.h = 0; return j; }
            uint pid; GetWindowThreadProcessId(h, out pid);
            j.pid = (int)pid; j.proc = Nome(j.pid); j.classe = Cls(h);
            j.visivel = IsWindowVisible(h) && !IsIconic(h);
            j.dono = GetWindow(h, 4 /*GW_OWNER*/) != IntPtr.Zero;
            RECT r; if (GetWindowRect(h, out r)) j.ret = new Ret(r.l, r.t, r.r, r.b);
            return j;
        }
        public Janela Frente() { return Ler(GetForegroundWindow()); }
        public Janela Info(long h) { return Ler(new IntPtr(h)); }
        public bool Existe(long h) { var p = new IntPtr(h); return h != 0 && IsWindow(p) && IsWindowVisible(p); }
        public bool ProcessoVivo(int pid) { return pid > 0 && Foto().ContainsKey(pid); }
        public int Pai(int pid) { KeyValuePair<int, string> x; return Foto().TryGetValue(pid, out x) ? x.Key : 0; }
        public List<Janela> JanelasDe(int pid)
        {
            var l = new List<Janela>();
            EnumWindows((h, x) => { uint p; GetWindowThreadProcessId(h, out p); if ((int)p == pid) l.Add(Ler(h)); return true; }, IntPtr.Zero);
            return l;
        }
        // Igual ao Front do 1.42.7: nada aqui espera janela travada.
        public void Trazer(long hl)
        {
            IntPtr h = new IntPtr(hl);
            if (h == IntPtr.Zero || !IsWindow(h) || IsHungAppWindow(h)) return;
            IntPtr fg = GetForegroundWindow(); uint fpid;
            uint ft = fg == IntPtr.Zero ? 0 : GetWindowThreadProcessId(fg, out fpid), me = GetCurrentThreadId();
            bool att = ft != 0 && ft != me && !IsHungAppWindow(fg) && AttachThreadInput(me, ft, true);
            keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero); // ALT: libera o SetForegroundWindow
            if (IsIconic(h)) ShowWindowAsync(h, 9);
            ShowWindowAsync(h, 5);
            SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040 | 0x4000);
            SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040 | 0x4000);
            SetForegroundWindow(h);
            if (att) AttachThreadInput(me, ft, false);
        }
        public void Minimizar(long h) { ShowWindowAsync(new IntPtr(h), 7 /*SW_SHOWMINNOACTIVE*/); }
        public void TelaCheiaSemBorda(long hl)
        {
            IntPtr h = new IntPtr(hl);
            if (IsHungAppWindow(h)) return;
            long st = GetWindowLongPtr(h, -16).ToInt64();
            st &= ~(0x00C00000L /*CAPTION*/ | 0x00040000L /*THICKFRAME*/ | 0x00020000L | 0x00010000L /*MIN/MAX*/);
            SetWindowLongPtr(h, -16, new IntPtr(st));
            var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(mi);
            GetMonitorInfo(MonitorFromWindow(h, 2), ref mi);
            SetWindowPos(h, IntPtr.Zero, mi.rcMonitor.l, mi.rcMonitor.t, mi.rcMonitor.r - mi.rcMonitor.l, mi.rcMonitor.b - mi.rcMonitor.t,
                0x0020 /*FRAMECHANGED*/ | 0x0040 | 0x0004 /*NOZORDER*/ | 0x4000);
        }
        public Ret Monitor() { return new Ret(0, 0, GetSystemMetrics(0), GetSystemMetrics(1)); }
        static IEnumerable<IntPtr> Barras()
        {
            IntPtr t = FindWindow("Shell_TrayWnd", null); if (t != IntPtr.Zero) yield return t;
            IntPtr s = IntPtr.Zero;
            while ((s = FindWindowEx(IntPtr.Zero, s, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) yield return s;
        }
        public bool BarraVisivel() { foreach (var b in Barras()) if (IsWindowVisible(b)) return true; return false; }
        public void Barra(bool mostrar) { foreach (var b in Barras()) ShowWindowAsync(b, mostrar ? 5 : 0); }
        public Ret AreaTrabalho() { var r = new RECT(); SPIRect(0x30, 0, ref r, 0); return new Ret(r.l, r.t, r.r, r.b); }
        // 0x2F SPI_SETWORKAREA com SPIF_SENDCHANGE (2), sem gravar no perfil.
        public void AreaTrabalho(Ret a) { var r = new RECT { l = a.l, t = a.t, r = a.r, b = a.b }; SPIRect(0x2F, 0, ref r, 2); }
        public string Papel() { var b = new StringBuilder(1024); return SPIStr(0x73 /*GETDESKWALLPAPER*/, 1024, b, 0) ? b.ToString() : ""; }
        // Sem SPIF_UPDATEINIFILE: não grava no perfil (reinício volta o original).
        public void Papel(string c) { SPISet(0x14 /*SETDESKWALLPAPER*/, 0, c ?? "", 2); }
        public int CorFundo() { return (int)GetSysColor(1 /*COLOR_DESKTOP*/); }
        public void CorFundo(int rgb) { SetSysColors(1, new[] { 1 }, new[] { (uint)rgb }); } // não persiste
        static IntPtr ListaIcones()
        {
            IntPtr dv = FindWindowEx(FindWindow("Progman", null), IntPtr.Zero, "SHELLDLL_DefView", null);
            IntPtr ww = IntPtr.Zero;
            while (dv == IntPtr.Zero && (ww = FindWindowEx(IntPtr.Zero, ww, "WorkerW", null)) != IntPtr.Zero)
                dv = FindWindowEx(ww, IntPtr.Zero, "SHELLDLL_DefView", null);
            return dv == IntPtr.Zero ? IntPtr.Zero : FindWindowEx(dv, IntPtr.Zero, "SysListView32", null);
        }
        public bool IconesVisiveis() { var l = ListaIcones(); return l == IntPtr.Zero || IsWindowVisible(l); }
        public void Icones(bool m) { var l = ListaIcones(); if (l != IntPtr.Zero) ShowWindowAsync(l, m ? 5 : 0); }
        static Microsoft.Win32.RegistryKey Abrir(string chave, bool escrever)
        {
            if (!chave.StartsWith(@"HKCU\")) return null; // só o usuário atual, nunca HKLM
            string sub = chave.Substring(5);
            return escrever ? Microsoft.Win32.Registry.CurrentUser.CreateSubKey(sub) : Microsoft.Win32.Registry.CurrentUser.OpenSubKey(sub);
        }
        public string Reg(string chave, string valor)
        {
            try { using (var k = Abrir(chave, false)) { if (k == null) return null; var o = k.GetValue(valor); return o == null ? null : Convert.ToString(o); } }
            catch { return null; }
        }
        public void Reg(string chave, string valor, string dword)
        {
            try
            {
                using (var k = Abrir(chave, true))
                {
                    if (k == null) return;
                    if (dword == null) k.DeleteValue(valor, false);
                    else k.SetValue(valor, int.Parse(dword), Microsoft.Win32.RegistryValueKind.DWord);
                }
            }
            catch (Exception e) { log("registro " + valor + ": " + e.Message); }
        }
        public int Foco()
        {
            try { ulong n = WNF_FOCO; uint c; var b = new byte[4]; uint t = 4; if (NtQueryWnfStateData(ref n, IntPtr.Zero, IntPtr.Zero, out c, b, ref t) == 0 && t >= 4) return BitConverter.ToInt32(b, 0); }
            catch { }
            return -1;
        }
        public bool Foco(int perfil)
        {
            try { ulong n = WNF_FOCO; var b = BitConverter.GetBytes(perfil); return NtUpdateWnfStateData(ref n, b, 4, IntPtr.Zero, IntPtr.Zero, 0, 0) == 0; }
            catch { return false; }
        }
    }

    // ------------------------------------------------------------------
    // Programa: thread de janela (gancho de foco, TaskbarCreated, tecla
    // Windows) + leitura do stdin + tique.
    // ------------------------------------------------------------------
    public static class Programa
    {
        delegate void WinEventProc(IntPtr hook, uint ev, IntPtr h, int obj, int child, uint th, uint t);
        delegate IntPtr HookProc(int code, IntPtr wp, IntPtr lp);
        delegate IntPtr WndProc(IntPtr h, uint msg, IntPtr wp, IntPtr lp);
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct WNDCLASS { public uint style; public WndProc proc; public int ce, we; public IntPtr inst, icon, cursor, fundo; public string menu, nome; }
        [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint msg; public IntPtr wp, lp; public uint t; public int x, y; }
        [StructLayout(LayoutKind.Sequential)] struct KBD { public uint vk, sc, flags, time; public IntPtr extra; }
        [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventProc f, uint pid, uint th, uint flags);
        [DllImport("user32.dll")] static extern IntPtr SetWindowsHookEx(int id, HookProc f, IntPtr mod, uint th);
        [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr wp, IntPtr lp);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint RegisterWindowMessage(string s);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern ushort RegisterClass(ref WNDCLASS c);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateWindowEx(uint ex, string cls, string t, uint st, int x, int y, int w, int h, IntPtr p, IntPtr m, IntPtr i, IntPtr a);
        [DllImport("user32.dll")] static extern IntPtr DefWindowProc(IntPtr h, uint msg, IntPtr wp, IntPtr lp);
        [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
        [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG m);
        [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG m);
        [DllImport("user32.dll")] static extern bool PostThreadMessage(uint th, uint msg, IntPtr wp, IntPtr lp);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);

        static Invisivel inv; static Win32 win; static readonly object trava = new object();
        static uint msgTaskbar, fioJanela;
        static WinEventProc ganchoFoco; static HookProc ganchoTecla; static WndProc proc;
        const uint WM_APP_FRENTE = 0x8001, WM_APP_SAIR = 0x8002;

        static void Sai(string s) { try { lock (typeof(Programa)) { Console.Out.WriteLine(s); Console.Out.Flush(); } } catch { } }
        static string PastaEstado(string[] a, int i)
        {
            string d = a.Length > i ? a[i] : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StarkOSNovo");
            try { Directory.CreateDirectory(d); } catch { }
            return Path.Combine(d, "invisivel-estado.txt");
        }

        [STAThread]
        public static int Main(string[] args)
        {
            if (args.Length == 1 && args[0] == "--versao") { Console.Out.WriteLine(Invisivel.VERSAO); return 0; }
            win = new Win32(); win.log = s => Sai("LOG|" + s);
            if (args.Length >= 1 && (args[0] == "--uac-normal" || args[0] == "--uac-restaurar"))
            {
                // Sim/Nao clicavel com o controle (decisao do Joao,
                // igual 1.42.7): PromptOnSecureDesktop=0 em HKLM, so
                // com elevacao (o main chama com RunAs). Original
                // guardado ANTES em uac-original.txt; restaurar devolve
                // igual (inclusive "nao existia"). EnableLUA intocado.
                string pasta = args.Length > 1 ? args[1] : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StarkOSNovo");
                try { Directory.CreateDirectory(pasta); } catch { }
                string arq = Path.Combine(pasta, "uac-original.txt");
                const string sub = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System";
                try
                {
                    using (var rk = Microsoft.Win32.Registry.LocalMachine.CreateSubKey(sub))
                    {
                        if (args[0] == "--uac-normal")
                        {
                            object cur = rk.GetValue("PromptOnSecureDesktop");
                            if (cur != null && Convert.ToInt32(cur) == 0 && !File.Exists(arq)) { Console.Out.WriteLine("UAC-JA-0"); return 0; }
                            if (!File.Exists(arq)) File.WriteAllText(arq, cur == null ? "-" : Convert.ToString(cur));
                            rk.SetValue("PromptOnSecureDesktop", 0, Microsoft.Win32.RegistryValueKind.DWord);
                            Console.Out.WriteLine("UACOK"); return 0;
                        }
                        if (!File.Exists(arq)) { Console.Out.WriteLine("UAC-SEM-ORIGINAL"); return 0; }
                        string orig = File.ReadAllText(arq).Trim();
                        if (orig == "-") rk.DeleteValue("PromptOnSecureDesktop", false);
                        else rk.SetValue("PromptOnSecureDesktop", int.Parse(orig), Microsoft.Win32.RegistryValueKind.DWord);
                        File.Delete(arq);
                        Console.Out.WriteLine("UAC-RESTAURADO"); return 0;
                    }
                }
                catch (Exception e) { Console.Out.WriteLine("UACFAIL|" + e.Message); return 4; }
            }
            if (args.Length >= 1 && args[0] == "--restaurar")
            {
                var e = Estado.Ler(PastaEstado(args, 1));
                new Invisivel(win, Sai, e).Restaurar("restaurar");
                return 0;
            }
            int pai; long casa;
            if (args.Length < 2 || !int.TryParse(args[0], out pai) || !long.TryParse(args[1], out casa)) return 2;

            // Um só por sessão. Já existe um (atualização)? Pede para ele
            // sair sem restaurar e espera a vez (até 5 s).
            bool novo; var mutex = new Mutex(false, @"Local\StarkOSInvisivel", out novo);
            var assumir = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\StarkOSInvisivel-assumir");
            bool tem = false;
            try { tem = mutex.WaitOne(0); } catch (AbandonedMutexException) { tem = true; }
            if (!tem) { assumir.Set(); try { tem = mutex.WaitOne(5000); } catch (AbandonedMutexException) { tem = true; } }
            if (!tem) { Sai("ERRO|outro-ajudante-nao-saiu"); return 3; }

            inv = new Invisivel(win, Sai, Estado.Ler(PastaEstado(args, 2)));
            inv.paiPid = pai; inv.casa = casa; inv.meus.Add(pai);

            var fio = new Thread(FioJanela); fio.IsBackground = true; fio.SetApartmentState(ApartmentState.STA); fio.Start();
            bool fim = false;
            var leitor = new Thread(() =>
            {
                string l;
                try { while ((l = Console.In.ReadLine()) != null) { lock (trava) { inv.Comando(l); } if (l.Trim() == "sair") { fim = true; return; } } } catch { }
                lock (trava) { inv.FimDaEntrada(); if (!inv.ativo) fim = true; }
            });
            leitor.IsBackground = true; leitor.Start();
            Sai("PRONTO");
            while (!fim)
            {
                if (assumir.WaitOne(250)) { lock (trava) { inv.Assumido(); } break; } // novo ajudante: sai sem restaurar
                lock (trava) { if (!inv.Tique()) break; }
                if (inv.segurarAte != 0 && !inv.ativo) break;
            }
            if (fioJanela != 0) PostThreadMessage(fioJanela, WM_APP_SAIR, IntPtr.Zero, IntPtr.Zero);
            try { mutex.ReleaseMutex(); } catch { }
            return 0;
        }

        static void FioJanela()
        {
            fioJanela = GetCurrentThreadId();
            msgTaskbar = RegisterWindowMessage("TaskbarCreated");
            // Janela de topo ESCONDIDA (não "message-only"): só assim o
            // aviso TaskbarCreated (Explorer reiniciou) chega.
            proc = (h, m, wp, lp) =>
            {
                if (m == msgTaskbar && msgTaskbar != 0) { lock (trava) { inv.ExplorerReiniciou(); } }
                return DefWindowProc(h, m, wp, lp);
            };
            var c = new WNDCLASS { proc = proc, inst = GetModuleHandle(null), nome = "StarkOSInvisivelJanela" };
            RegisterClass(ref c);
            CreateWindowEx(0x80 /*TOOLWINDOW*/, c.nome, "StarkOS Invisivel", 0, 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, c.inst, IntPtr.Zero);
            ganchoFoco = (hk, ev, h, o, ch, th, t) => PostThreadMessage(fioJanela, WM_APP_FRENTE, IntPtr.Zero, IntPtr.Zero);
            SetWinEventHook(3 /*EVENT_SYSTEM_FOREGROUND*/, 3, IntPtr.Zero, ganchoFoco, 0, 0, 0 /*OUTOFCONTEXT*/);
            ganchoTecla = (code, wp, lp) =>
            {
                if (code >= 0)
                {
                    var k = (KBD)Marshal.PtrToStructure(lp, typeof(KBD));
                    bool teclaWin = k.vk == 0x5B || k.vk == 0x5C;
                    if (teclaWin && inv.SegurarTeclaWin()) return new IntPtr(1); // Iniciar não abre por cima do StarkOS
                }
                return CallNextHookEx(IntPtr.Zero, code, wp, lp);
            };
            SetWindowsHookEx(13 /*WH_KEYBOARD_LL*/, ganchoTecla, GetModuleHandle(null), 0);
            MSG msg;
            while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
            {
                if (msg.msg == WM_APP_SAIR) break;
                if (msg.msg == WM_APP_FRENTE) { lock (trava) { inv.FrenteMudou(); } continue; }
                TranslateMessage(ref msg); DispatchMessage(ref msg);
            }
        }
    }
#endif
}
