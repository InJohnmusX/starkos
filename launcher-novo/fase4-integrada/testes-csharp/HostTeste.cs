// Ajudante de TESTE: a mesma regra do StarkOSInvisivel (classe
// Invisivel), com o mesmo laço do Programa (stdin + tique + launcher
// vivo), mas num Windows de mentira (FakeWin). Serve para o teste de
// uso (testes-uso/uso-invisivel.mjs) conversar com ele pelo
// InvisivelMain de verdade, por processo e pipe de verdade.
// Linhas que começam com "!" mexem no mundo de mentira (só existem
// neste arquivo de teste; o ajudante real nem conhece).
//   mcs -define:TESTE -out:host.exe ../ajudante/StarkOSInvisivel.cs FakeWin.cs HostTeste.cs
//   mono host.exe <pidLauncher> <hwndCasa> <arquivoEstado> [escondido]
using System;
using System.Threading;
using StarkOSNovo;

static class HostTeste
{
    static readonly object trava = new object();
    static void Sai(string s) { lock (typeof(HostTeste)) { Console.Out.WriteLine(s); Console.Out.Flush(); } }

    static int Main(string[] a)
    {
        var w = new FakeWin();
        w.reg[@"HKCU\Software\Microsoft\Windows\CurrentVersion\PushNotifications|ToastEnabled"] = "1";
        if (a.Length > 3 && a[3] == "escondido")
        {   // mundo como o ajudante anterior deixou (atualização/queda)
            w.barra = false; w.area = w.mon; w.papel = ""; w.cor = 0; w.icones = false; w.foco = 2;
            w.reg[@"HKCU\Software\Microsoft\Windows\CurrentVersion\PushNotifications|ToastEnabled"] = "0";
            w.reg[@"HKCU\Software\Microsoft\GameBar|UseNexusForGameBarEnabled"] = "0";
        }
        int pai = int.Parse(a[0]); long casa = long.Parse(a[1]);
        var inv = new Invisivel(w, Sai, Estado.Ler(a[2]));
        inv.paiPid = pai; inv.casa = casa; inv.meus.Add(pai);
        w.vivos.Add(pai); w.J(casa, pai, "starkosnovo"); w.frente = w.janelas[casa];
        long t0 = Environment.TickCount;
        bool fim = false, assumir = false;
        var leitor = new Thread(() =>
        {
            string l;
            while ((l = Console.In.ReadLine()) != null)
            {
                lock (trava)
                {
                    if (l.StartsWith("!")) { if (Mundo(w, inv, l.Substring(1).Split(' '))) assumir = true; }
                    else { inv.Comando(l); if (l.Trim() == "sair") { fim = true; return; } }
                }
            }
            lock (trava) { inv.FimDaEntrada(); if (!inv.ativo) fim = true; }
        });
        leitor.IsBackground = true; leitor.Start();
        Sai("PRONTO");
        while (!fim)
        {
            Thread.Sleep(50);
            lock (trava)
            {
                w.agora = 100000 + (Environment.TickCount - t0);
                if (assumir) { inv.Assumido(); break; }
                if (!inv.Tique()) break;
            }
        }
        lock (trava) { Sai(Foto(w)); }
        return 0;
    }

    static string Foto(FakeWin w)
    {
        string t; w.reg.TryGetValue(@"HKCU\Software\Microsoft\Windows\CurrentVersion\PushNotifications|ToastEnabled", out t);
        string g; w.reg.TryGetValue(@"HKCU\Software\Microsoft\GameBar|UseNexusForGameBarEnabled", out g);
        return "MUNDO|barra=" + (w.barra ? 1 : 0) + "|area=" + w.area + "|papel=" + (w.papel == "" ? "nenhum" : "original")
            + "|cor=" + w.cor + "|icones=" + (w.icones ? 1 : 0) + "|toast=" + (t ?? "ausente") + "|gamebar=" + (g ?? "ausente")
            + "|foco=" + w.foco + "|frente=" + w.frente.h + "|feito=" + string.Join(",", w.feito.ToArray());
    }

    static bool Mundo(FakeWin w, Invisivel inv, string[] p)
    {
        switch (p[0])
        {
            case "janela": // h pid proc classe [dono]
                w.frente = w.J(long.Parse(p[1]), int.Parse(p[2]), p[3], p.Length > 4 ? p[4] : "Chrome_WidgetWin_1", true, p.Length > 5 && p[5] == "dono");
                inv.FrenteMudou(); break;
            case "pai": w.pais[int.Parse(p[1])] = int.Parse(p[2]); break;
            case "fecha": w.janelas.Remove(long.Parse(p[1])); w.vivos.Remove(int.Parse(p[2])); break;
            case "desktop": w.frente = w.J(1, 4, "explorer", "Progman"); inv.FrenteMudou(); break;
            case "explorer": w.barra = true; w.icones = true; w.area = new Ret(0, 0, 1920, 1040); inv.ExplorerReiniciou(); break;
            case "barra": w.barra = true; break;
            case "paimorreu": w.vivos.Remove(inv.paiPid); break;
            case "assumir": return true;
            case "estado": Sai(Foto(w)); w.feito.Clear(); break;
        }
        return false;
    }
}
