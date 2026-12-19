// Teste da regra do StarkOSInvisivel SEM Windows (roda no mono):
//   mcs -define:TESTE -out:t.exe ../ajudante/StarkOSInvisivel.cs FakeWin.cs InvisivelTeste.cs && mono t.exe
// FakeWin imita o Windows (janelas, barra, registro, papel de parede,
// Assistente de foco, processos) e registra o que o ajudante fez.
// O que só o Windows de verdade prova (gancho, SetForegroundWindow,
// WNF, TaskbarCreated) fica "a testar no PC" no relatório.
using System;
using System.Collections.Generic;
using System.IO;
using StarkOSNovo;

static class Teste
{
    static int ok, falhou;
    static void C(bool c, string m) { if (c) ok++; else falhou++; Console.WriteLine((c ? "OK      " : "FALHOU  ") + m); }
    const string TOAST = @"HKCU\Software\Microsoft\Windows\CurrentVersion\PushNotifications|ToastEnabled";
    const string GAMEBAR = @"HKCU\Software\Microsoft\GameBar|UseNexusForGameBarEnabled";
    const string UAC = @"HKCU\Software\Microsoft\Windows\CurrentVersion\Policies\System|PromptOnSecureDesktop";
    const long CASA = 500;
    static string arq;
    static Invisivel Novo(FakeWin w, List<string> ev)
    {
        var i = new Invisivel(w, s => ev.Add(s), Estado.Ler(arq));
        i.paiPid = 10; i.casa = CASA; i.meus.Add(10);
        w.vivos.Add(10); w.J(CASA, 10, "starkosnovo");
        return i;
    }
    static bool Tem(List<string> ev, string pre) { foreach (var e in ev) if (e.StartsWith(pre)) return true; return false; }

    static int Main()
    {
        arq = Path.Combine(Path.GetTempPath(), "inv-teste-" + Guid.NewGuid().ToString("N") + ".txt");
        // ---------- 1. ligar guarda o original e esconde ----------
        var w = new FakeWin(); var ev = new List<string>();
        w.reg[TOAST] = "1"; w.reg[UAC] = "1"; // GameBar ausente de propósito (tem que voltar ausente)
        var inv = Novo(w, ev);
        inv.Ligar();
        var e = Estado.Ler(arq);
        C(e.Ativo && e.Pega("area") == "0,0,1920,1040" && Estado.DeB64(e.Pega("papel")) == @"C:\Users\joao\Pictures\fundo.jpg"
          && e.Pega("toast") == "1" && e.Pega("gamebar") == "-" && e.Pega("foco") == "0" && e.Pega("icones") == "1",
          "ligar: originais gravados no arquivo ANTES de mudar (barra, papel, cor, ícones, avisos, Game Bar, permissão UAC, foco)");
        C(!w.barra && w.area.b == 1080 && w.papel == "" && w.cor == 0 && !w.icones && w.Reg(TOAST.Split('|')[0], "ToastEnabled") == "0"
          && w.reg[GAMEBAR] == "0" && w.reg[UAC] == "1" && w.foco == 2, "ligar: barra some, área tela cheia, fundo preto, ícones fora, avisos e Game Bar fora, foco só alarmes; PromptOnSecureDesktop NÃO é gravado em HKCU (inerte, é HKLM elevado)");
        C(!w.feito.Exists(f => f.Contains("explorer")), "nunca mata o Explorer (só esconde as janelas da barra)");
        C(!new List<string>(w.reg.Keys).Exists(k => k.Contains("EnableLUA")), "UAC continua ligado: EnableLUA nunca é tocado");
        inv.Ligar();
        C(Estado.Ler(arq).Pega("papel") == e.Pega("papel") && Estado.Ler(arq).Pega("area") == "0,0,1920,1040"
          , "ligar 2x: não troca o original pelo 'escondido'");

        // ---------- 2. Explorer reinicia: barra volta, ajudante esconde ----------
        w.barra = true; w.area = new Ret(0, 0, 1920, 1040); w.icones = true;
        inv.ExplorerReiniciou();
        C(!w.barra && w.area.b == 1080 && !w.icones && Tem(ev, "EXPLORER"), "Explorer reiniciou (TaskbarCreated): barra e ícones escondidos de novo");
        w.barra = true; inv.Tique();
        C(!w.barra, "reserva do tique: barra reapareceu sem aviso -> escondida");

        // ---------- 3. queda: ajudante novo herda, --restaurar devolve ----------
        var w2 = w; var ev2 = new List<string>();
        var herdeiro = Novo(w2, ev2); // processo novo lendo o mesmo arquivo
        herdeiro.Ligar();
        C(Estado.Ler(arq).Pega("toast") == "1" && Estado.Ler(arq).Pega("foco") == "0", "ajudante novo depois de queda/atualização herda os originais (não grava ToastEnabled=0 como original)");
        var rest = new Invisivel(w, s => ev2.Add(s), Estado.Ler(arq));
        rest.Restaurar("restaurar");
        C(w.barra && w.area.b == 1040 && w.papel == @"C:\Users\joao\Pictures\fundo.jpg" && w.cor == 0x3A6EA5 && w.icones
          && w.reg[TOAST] == "1" && !w.reg.ContainsKey(GAMEBAR) && w.reg[UAC] == "1" && w.foco == 0 && !File.Exists(arq),
          "--restaurar: tudo volta igual ao original (Game Bar ausente volta ausente, PromptOnSecureDesktop volta 1) e o arquivo some");
        rest.Restaurar("restaurar");
        C(w.barra && w.icones && w.papel != "", "--restaurar sem arquivo: não inventa valor, só garante barra e ícones");

        // ---------- 3b. UAC HKCU legado: ligar não mexe; restaurar limpa ----------
        w = new FakeWin(); ev = new List<string>(); inv = Novo(w, ev); inv.Ligar();
        C(!w.reg.ContainsKey(UAC), "ligar não grava PromptOnSecureDesktop em HKCU (Windows le HKLM; one-shot elevado cuida)");
        inv.Restaurar("teste");
        w = new FakeWin(); ev = new List<string>(); w.reg[UAC] = "0";
        File.WriteAllText(arq, "ativo=1\ntoast=1\nuac=1\n");
        new Invisivel(w, s => ev.Add(s), Estado.Ler(arq)).Restaurar("restaurar");
        C(w.reg[UAC] == "1", "estado legado com uac HKCU guardado: restaurar devolve e limpa");

        // ---------- 4. foco: área de trabalho na frente -> home ----------
        w = new FakeWin(); ev = new List<string>(); inv = Novo(w, ev); inv.Ligar();
        w.frente = w.J(1, 4, "explorer", "Progman"); w.feito.Clear();
        inv.FrenteMudou();
        C(w.feito.Contains("trazer:" + CASA) && Tem(ev, "FOCO|casa|desktop"), "área de trabalho na frente: home do StarkOS vem pra frente");
        w.frente = w.J(2, 4, "explorer", "Shell_TrayWnd"); w.feito.Clear(); w.agora += 100;
        inv.FrenteMudou();
        C(!w.feito.Contains("trazer:" + CASA), "não martela: 2a vez em <400 ms não briga de novo");
        w.agora += 500; inv.FrenteMudou();
        C(w.feito.Contains("trazer:" + CASA), "barra de tarefas na frente (depois do intervalo): home na frente");

        // ---------- 5. app abre: vem pra frente em tela cheia ----------
        inv.Comando("espera|30|app");
        w.frente = w.J(70, 777, "spotify"); w.feito.Clear(); ev.Clear();
        inv.FrenteMudou();
        C(w.feito.Contains("telacheia:70") && w.feito.Contains("trazer:70") && Tem(ev, "APP|777|70|app"), "app aberto: tela cheia sem borda e na frente");
        // jogo: nunca mexe no estilo
        inv.Comando("espera|60|jogo");
        w.frente = w.J(79, 300, "steamwebhelper"); w.feito.Clear(); ev.Clear();
        inv.FrenteMudou();
        C(w.feito.Count == 0 && inv.appH != 79, "Steam aparece antes do jogo ('Iniciando...'): não vira o jogo e não é minimizada");
        w.frente = w.J(80, 888, "stumbleguys", "UnityWndClass"); w.feito.Clear(); ev.Clear();
        inv.FrenteMudou();
        C(!w.feito.Contains("telacheia:80") && w.feito.Contains("trazer:80") && Tem(ev, "APP|888|80|jogo"), "jogo aberto: só vem pra frente, estilo da janela intocado");
        // Win+D / clique na área de trabalho com jogo aberto: volta o jogo
        w.frente = w.J(1, 4, "explorer", "WorkerW"); w.feito.Clear(); w.agora += 1000;
        inv.FrenteMudou();
        C(w.feito.Contains("trazer:80") && !w.feito.Contains("trazer:" + CASA), "área de trabalho com jogo aberto: o JOGO volta pra frente (não a home)");
        // jogo troca de janela (launcher -> jogo) no mesmo processo
        w.janelas.Remove(80); w.J(81, 888, "stumbleguys", "UnityWndClass"); w.feito.Clear(); ev.Clear();
        inv.Tique();
        C(!Tem(ev, "FECHOU") && inv.appH == 81, "jogo trocou de janela com o processo vivo: segue com a nova, não 'fechou'");
        // processo filho do app (ex.: launcher do jogo abre o .exe)
        w.pais[889] = 888; w.frente = w.J(82, 889, "game-x64"); ev.Clear(); w.feito.Clear();
        inv.FrenteMudou();
        C(!w.feito.Exists(f => f.StartsWith("minimizar")) && !Tem(ev, "FRENTE_ESTRANHA"), "janela de processo filho do app conta como o app");

        // ---------- 6. app fecha: home volta, janela estranha atrás some ----------
        w.janelas.Remove(81); w.janelas.Remove(82); w.vivos.Remove(888); w.vivos.Remove(889); ev.Clear(); w.feito.Clear();
        w.frente = w.janelas[CASA];
        inv.Tique();
        C(Tem(ev, "FECHOU|888") && w.feito.Contains("trazer:" + CASA), "jogo fechou: FECHOU e a home volta pra frente");
        w.agora += 800; w.frente = w.J(90, 300, "steamwebhelper"); ev.Clear(); w.feito.Clear();
        inv.FrenteMudou();
        C(w.feito.Contains("minimizar:90") && w.feito.Contains("trazer:" + CASA) && Tem(ev, "FRENTE_ESTRANHA|steamwebhelper"), "janela aleatória que pulou atrás logo depois de fechar (Steam): minimizada, home na frente");
        w.agora += 5000; w.frente = w.J(91, 301, "discord"); ev.Clear(); w.feito.Clear();
        inv.FrenteMudou();
        C(!w.feito.Exists(f => f.StartsWith("minimizar")) && Tem(ev, "FRENTE|301|discord"), "depois de 3 s não minimiza nada sozinho (só avisa o main)");

        // ---------- 7. nunca briga com UAC, bloqueio, Iniciar, diálogo ----------
        foreach (var x in new[] { new[] { "consent", "Credential Dialog Xaml Host" }, new[] { "lockapp", "Windows.UI.Core.CoreWindow" },
                                   new[] { "startmenuexperiencehost", "Windows.UI.Core.CoreWindow" }, new[] { "explorer", "MultitaskingViewFrame" } })
        {
            w.agora += 5000; inv.Comando("espera|30|app");
            w.frente = w.J(95, 600, x[0], x[1]); w.feito.Clear();
            inv.FrenteMudou();
            C(w.feito.Count == 0, "não mexe em " + x[0] + "/" + x[1] + " (nem traz, nem minimiza, nem adota como app)");
            w.janelas.Remove(95);
        }
        C(ev.FindAll(s => s == "AVISO|uac").Count == 1, "tela de permissão (UAC): avisa o main uma vez só");
        inv.Comando("voltar");
        w.frente = w.J(96, 777, "spotify", "#32770", true, true); w.feito.Clear();
        inv.FrenteMudou();
        C(w.feito.Count == 0, "diálogo com dono (salvar/abrir arquivo do app) não é brigado");

        // ---------- 8. espera vence: volta a home ----------
        inv.Comando("espera|5|jogo"); ev.Clear(); w.feito.Clear(); w.frente = w.janelas[CASA];
        w.agora += 6000; inv.Tique();
        C(Tem(ev, "ESPERA|venceu") && w.feito.Contains("trazer:" + CASA), "jogo não abriu no prazo: home volta (sem ficar esperando para sempre)");

        // ---------- 9. tecla Windows ----------
        C(inv.SegurarTeclaWin(), "tecla Windows segurada com o StarkOS ligado");
        inv.Comando("tecla_win|off"); C(!inv.SegurarTeclaWin(), "tecla_win|off: tecla Windows volta a abrir o Iniciar");
        inv.Comando("tecla_win|on");

        // ---------- 10. launcher morreu / segurar (atualização) ----------
        w.vivos.Remove(10); ev.Clear();
        C(!inv.Tique() && Tem(ev, "RESTAURADO|launcher-morreu") && w.barra && w.papel != "" && w.icones, "launcher morreu: restaura tudo e sai");
        w = new FakeWin(); ev = new List<string>(); inv = Novo(w, ev); inv.Ligar();
        inv.Comando("segurar|30"); w.vivos.Remove(10); ev.Clear();
        C(inv.Tique() && !w.barra && !Tem(ev, "RESTAURADO"), "atualizando (segurar|30) e o launcher saiu: NÃO restaura (sem área de trabalho piscando)");
        inv.FimDaEntrada();
        C(!w.barra && !Tem(ev, "RESTAURADO"), "stdin fechou segurando: continua escondido");
        inv.Assumido();
        C(Tem(ev, "ASSUMIDO") && !w.barra && Estado.Ler(arq).Ativo, "ajudante novo assumiu: sai sem restaurar, arquivo ativo fica p/ ele herdar");
        w.agora += 31000; ev.Clear();
        C(!inv.Tique() && Tem(ev, "RESTAURADO|segurar-venceu") && w.barra, "ninguém assumiu em 30 s: restaura (Windows normal, não tela preta para sempre)");

        // ---------- 11. Assistente de foco que não deu p/ ler: não mexe ----------
        w = new FakeWin(); ev = new List<string>(); w.focoLeitura = false; inv = Novo(w, ev); inv.Ligar();
        C(!w.feito.Contains("foco:2") && Tem(ev, "ESTADO|") && ev.Find(s => s.StartsWith("ESTADO|")).EndsWith("foco=falhou"), "sem ler o perfil original do Assistente de foco: não muda (não teria como devolver)");
        inv.Restaurar("teste");

        // ---------- 11b. arbitro: Guide/teclado (overlay) vencem ----------
        w = new FakeWin(); ev = new List<string>(); inv = Novo(w, ev); inv.Ligar();
        w.J(600, 10, "starkosnovo"); inv.Comando("overlay|600");
        w.frente = w.J(1, 4, "explorer", "Progman"); w.feito.Clear(); ev.Clear(); w.agora += 1000;
        inv.FrenteMudou();
        C(w.feito.Contains("trazer:600") && !w.feito.Contains("trazer:" + CASA), "Win+D com Guide aberta: Guide continua na frente, home nao puxa por cima");
        inv.Comando("overlay|0"); w.feito.Clear(); w.agora += 1000; inv.FrenteMudou();
        C(w.feito.Contains("trazer:" + CASA), "Guide fechou: Win+D volta a trazer a home");

        // ---------- 12. lista fechada ----------
        int rec = 0;
        foreach (var c in new[] { "espera|999|app", "espera|10|navegador", "casa|abc", "casa|0", "segurar|1", "segurar|500", "app|-3|app",
                                  "reg|HKLM|x", "taskkill|explorer", "ping|x", "", "tecla_win|talvez", "meu|0" })
            if (!inv.Comando(c)) rec++;
        C(rec == 13, "comandos fora da lista fechada recusados (" + rec + "/13)");
        C(inv.Comando("ping") && inv.Comando("casa|12345") && inv.Comando("espera|180|jogo") && inv.Comando("segurar|120") && inv.Comando("app|4321|app"), "comandos válidos aceitos");

        try { File.Delete(arq); } catch { }
        Console.WriteLine(ok + " passou, " + falhou + " falhou");
        return falhou == 0 ? 0 : 1;
    }
}
