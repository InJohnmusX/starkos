// Windows de mentira para os testes do StarkOSInvisivel (mono).
using System;
using System.Collections.Generic;
using StarkOSNovo;

public class FakeWin : IWin
{
    public long agora = 100000;
    public Janela frente;
    public Dictionary<long, Janela> janelas = new Dictionary<long, Janela>();
    public HashSet<int> vivos = new HashSet<int>();
    public Dictionary<int, int> pais = new Dictionary<int, int>();
    public bool barra = true; public Ret area = new Ret(0, 0, 1920, 1040); public Ret mon = new Ret(0, 0, 1920, 1080);
    public string papel = @"C:\Users\joao\Pictures\fundo.jpg"; public int cor = 0x3A6EA5; public bool icones = true;
    public Dictionary<string, string> reg = new Dictionary<string, string>();
    public int foco = 0; public bool focoLeitura = true;
    public List<string> feito = new List<string>();
    public Janela Frente() { return frente; }
    public Janela Info(long h) { return janelas[h]; }
    public bool Existe(long h) { return janelas.ContainsKey(h); }
    public bool ProcessoVivo(int pid) { return vivos.Contains(pid); }
    public int Pai(int pid) { int p; return pais.TryGetValue(pid, out p) ? p : 0; }
    public List<Janela> JanelasDe(int pid) { var l = new List<Janela>(); foreach (var j in janelas.Values) if (j.pid == pid) l.Add(j); return l; }
    public void Trazer(long h) { feito.Add("trazer:" + h); if (janelas.ContainsKey(h)) frente = janelas[h]; }
    public void Minimizar(long h) { feito.Add("minimizar:" + h); }
    public void TelaCheiaSemBorda(long h) { feito.Add("telacheia:" + h); }
    public Ret Monitor() { return mon; }
    public bool BarraVisivel() { return barra; }
    public void Barra(bool m) { barra = m; feito.Add("barra:" + m); }
    public Ret AreaTrabalho() { return area; }
    public void AreaTrabalho(Ret r) { area = r; }
    public string Papel() { return papel; }
    public void Papel(string c) { papel = c; }
    public int CorFundo() { return cor; }
    public void CorFundo(int c) { cor = c; }
    public bool IconesVisiveis() { return icones; }
    public void Icones(bool m) { icones = m; }
    public string Reg(string k, string v) { string x; return reg.TryGetValue(k + "|" + v, out x) ? x : null; }
    public void Reg(string k, string v, string d) { if (d == null) reg.Remove(k + "|" + v); else reg[k + "|" + v] = d; }
    public int Foco() { return focoLeitura ? foco : -1; }
    public bool Foco(int p) { foco = p; feito.Add("foco:" + p); return true; }
    public long Agora() { return agora; }
    public void Log(string s) { }
    public Janela J(long h, int pid, string proc, string cls = "Chrome_WidgetWin_1", bool vis = true, bool dono = false)
    { var j = new Janela { h = h, pid = pid, proc = proc, classe = cls, visivel = vis, dono = dono, ret = mon }; janelas[h] = j; vivos.Add(pid); return j; }
}

