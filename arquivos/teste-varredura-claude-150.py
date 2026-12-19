#!/usr/bin/env python3
"""Varredura geral Claude 1.5.0: avisos por cima + cache polling."""
import importlib.util, os, pathlib, tempfile
os.environ["HOME"] = tempfile.mkdtemp(prefix="starkos-150-varredura-")
os.environ["STARKOS_LOJA_SEM_REDE"] = "1"
AQUI = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location(
    "backend", AQUI / "integrada/imagem/scripts/starkos-backend.py")
B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
falhas = []
def ok(c, n, d=""):
    print(("OK   " if c else "FALHA") + " " + n + (" | " + str(d) if d else ""))
    if not c: falhas.append(n)

# --- avisos (toasts) descem do topo com teclado/Guide abertos ---
html = (AQUI / "integrada/imagem/shell/index.html").read_text(
    encoding="utf-8", errors="ignore")
ok("body:has(#teclado.aberto) #toasts" in html,
   "aviso nao tampa tecla com teclado aberto")
ok("body.janelaMenu #toasts" in html,
   "aviso nao tampa menu na janela da Guide")
ok("body:has(#menuMeio.aberto) #toasts" in html,
   "aviso nao tampa dock da Guide na home")
ok("{top:3vh;bottom:auto}" in html,
   "avisos vao para o topo (bottom solto)")

# --- cache de 100 ms da frente no polling de eventos ---
chamadas = []
orig = B._frente_externa
B._frente_externa = lambda: (chamadas.append(1),
                             ("app", "steam", "Steam"))[1]
try:
    B._frente_polling_cache.update(quando=0.0, valor=None)
    v1 = B._frente_externa_polling(_agora=1000.0)
    v2 = B._frente_externa_polling(_agora=1000.05)
    v3 = B._frente_externa_polling(_agora=1000.099)
    ok(v1 == v2 == v3 == ("app", "steam", "Steam")
       and len(chamadas) == 1,
       "polling dentro de 100 ms reaproveita a frente", len(chamadas))
    B._frente_externa = lambda: (chamadas.append(1), None)[1]
    v4 = B._frente_externa_polling(_agora=1000.101)
    ok(v4 is None and len(chamadas) == 2,
       "passou de 100 ms recalcula (frente nova entra)", len(chamadas))
finally:
    B._frente_externa = orig

# endpoint usa o cache; trava de abertura continua sem cache
backend = (AQUI / "integrada/imagem/scripts/starkos-backend.py").read_text(
    encoding="utf-8", errors="ignore")
ok("frente = _frente_externa_polling()" in backend,
   "endpoint /api/isolamento/eventos usa cache")
trecho_trava = backend.split("def _trava_abertura", 1)[1][:400]
ok("frente = _frente_externa()" in trecho_trava
   and "_frente_externa_polling" not in trecho_trava,
   "trava de abertura decide sem cache")

print("FALHAS:", falhas or "nenhuma")
raise SystemExit(1 if falhas else 0)
