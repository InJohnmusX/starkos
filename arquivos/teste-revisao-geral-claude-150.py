#!/usr/bin/env python3
"""Revisao geral Claude 1.5.0: origem/host, excecao noticias, CAP2 log."""
import contextlib, importlib.util, io, os, pathlib, tempfile, time
os.environ["HOME"] = tempfile.mkdtemp(prefix="starkos-150-origem-")
os.environ["STARKOS_LOJA_SEM_REDE"] = "1"
AQUI = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location(
    "backend", AQUI / "integrada/imagem/scripts/starkos-backend.py")
B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
falhas = []
def ok(c, n, d=""):
    print(("OK   " if c else "FALHA") + " " + n + (" | " + str(d) if d else ""))
    if not c: falhas.append(n)

tok = lambda t: t == "segredo"
casos = [
 ("POST", "/api/desinstalar", {"Host": "127.0.0.1:8765",
  "Origin": "https://site.example"}, False, "site de fora POST recusado"),
 ("POST", "/api/acesso-remoto", {"Host": "127.0.0.1:8765",
  "Origin": "http://localhost:9911"}, False, "outra porta local recusada"),
 ("GET", "/api/arquivos", {"Host": "evil.example:8765"}, False,
  "rebinding Host recusado no GET"),
 ("POST", "/api/launch", {"Host": "evil.example:8765",
  "Origin": "http://evil.example:8765"}, False, "rebinding POST recusado"),
 ("POST", "/api/launch", {"Host": "127.0.0.1:8765",
  "Origin": "http://127.0.0.1:8765"}, True, "shell mesma origem passa"),
 ("POST", "/api/launch", {"Host": "localhost:8765",
  "Origin": "http://localhost:8765"}, True, "shell localhost passa"),
 ("POST", "/api/launch", {"Host": "127.0.0.1:8765"}, True,
  "programa local sem Origin passa"),
 ("POST", "/api/youtube-diag", {"Host": "127.0.0.1:8765",
  "Origin": "https://www.youtube.com"}, True, "youtube-diag passa"),
 ("POST", "/api/teclado-web", {"Host": "127.0.0.1:8765",
  "Origin": "moz-extension://abc",
  "X-StarkOS-Navegador": "segredo"}, True, "extensao com token passa"),
 ("POST", "/api/desinstalar", {"Host": "127.0.0.1:8765",
  "Origin": "moz-extension://abc"}, False,
  "extensao sem token NAO basta"),
 ("POST", "/api/desinstalar", {"Host": "127.0.0.1:8765",
  "Origin": "https://site.example",
  "X-StarkOS-Navegador": "errado"}, False, "token errado recusado"),
 ("GET", "/api/status", {"Host": "127.0.0.1:8765",
  "Origin": "https://site.example"}, True,
  "GET local (sem leitura cross-origin) passa"),
]
for metodo, caminho, cab, esperado, nome in casos:
    passou, _ = B._requisicao_confiavel(metodo, caminho, cab, _token_ok=tok)
    ok(passou is esperado, nome, passou)

# excecao em _noticias_jogos_buscar marca falha_t (nao redispara)
B._noticias_jogos_mem.update(t=0, v=[], falha_t=0, rodando=False)
orig = B._noticias_jogos_buscar
B._noticias_jogos_buscar = lambda: (_ for _ in ()).throw(RuntimeError("rede"))
try:
    r = B.noticias_jogos()
finally:
    B._noticias_jogos_buscar = orig
ok(r == {"ok": False, "noticias": [], "fonte": "Steam", "cache": False}
   and B._noticias_jogos_mem["falha_t"] > 0
   and not B._noticias_jogos_mem["rodando"],
   "excecao noticias marca cache de falha e solta trava", r)

# CAP2-SEM-TEMPO: 1a lenta + quadro suspeito -> log, sem 2a captura
B._dono_frente = lambda: "steam:1677740"
B._menu_na_frente = lambda: False
B._reusar_quadro_ao_vivo = lambda dono: False
destino = pathlib.Path(B._fundo_guide["arquivo"])
destino.parent.mkdir(parents=True, exist_ok=True)
B._fundo_guide.update(quando=0, dono=None, segura=False, bloco=False)
chamadas = []
def grim_lento(tmp, _runner=None, _which=None, _timeout_total=None,
               _espera_lock=None):
    chamadas.append(_timeout_total)
    time.sleep(1.35)
    pathlib.Path(tmp).write_bytes(b"\xff\xd8\xff\xe0" + b"P" * 3000 + b"\xff\xd9")
    return {"ok": True}
orig_grim = B._grim_capturar
B._grim_capturar = grim_lento
buf = io.StringIO()
try:
    with contextlib.redirect_stdout(buf):
        B._capturar_fundo_guide(_dormir=lambda s: None)
finally:
    B._grim_capturar = orig_grim
ok("CAP2-SEM-TEMPO" in buf.getvalue() and len(chamadas) == 1,
   "2a captura pulada gera log CAP2-SEM-TEMPO", buf.getvalue().strip())

print("FALHAS:", falhas or "nenhuma")
raise SystemExit(1 if falhas else 0)
