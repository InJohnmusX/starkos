#!/usr/bin/env python3
"""Revisao Claude 1.4.9 -> base 1.5.0: 3 achados.
1) teto TOTAL 1,6s nas 2 capturas do fundo da Guide
2) foto reaproveitada <=3s (nao 15s)
3) noticias: cache de falha 5min + uma busca por vez"""
import importlib.util, os, pathlib, tempfile, threading, time
os.environ["HOME"] = tempfile.mkdtemp(prefix="starkos-150-")
os.environ["STARKOS_LOJA_SEM_REDE"] = "1"
AQUI = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location(
    "backend", AQUI / "integrada/imagem/scripts/starkos-backend.py")
B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
falhas = []
def ok(c, n, d=""):
    print(("OK   " if c else "FALHA") + " " + n + (" | " + str(d) if d else ""))
    if not c: falhas.append(n)

JPEG_PEQUENO = b"\xff\xd8\xff\xe0" + b"P" * 3000 + b"\xff\xd9"  # suspeito <12KB
JPEG_GRANDE = b"\xff\xd8\xff\xe0" + b"G" * 20000 + b"\xff\xd9"

# --- preparo fundo guide ---
B._dono_frente = lambda: "steam:1677740"
B._menu_na_frente = lambda: False
B._reusar_quadro_ao_vivo = lambda dono: False
B._dono_tela_cheia = lambda dono: True
destino = pathlib.Path(B._fundo_guide["arquivo"])
destino.parent.mkdir(parents=True, exist_ok=True)

# Achado 2: foto de 10s atras NAO reaproveita; de 2s reaproveita
destino.write_bytes(JPEG_GRANDE)
B._fundo_guide.update(quando=int(time.time()) - 10, dono="steam:1677740",
                      segura=True, bloco=True)
chamadas = []
def grim_ok(cmd, **kw):
    chamadas.append(cmd)
    pathlib.Path(cmd[-1]).write_bytes(JPEG_GRANDE)
    class R: returncode = 0; stdout = b""; stderr = b""
    return R()
ok(B._capturar_fundo_guide(_runner=grim_ok, _which=lambda n: "/usr/bin/grim",
                           _dormir=lambda s: None) is True
   and len(chamadas) >= 1,
   "achado2: foto 10s nao reaproveita, captura de novo", len(chamadas))
chamadas.clear()
B._fundo_guide.update(quando=int(time.time()) - 2, dono="steam:1677740",
                      segura=True, bloco=True)
ok(B._capturar_fundo_guide(_runner=grim_ok, _which=lambda n: "/usr/bin/grim",
                           _dormir=lambda s: None) is True
   and not chamadas,
   "achado2: foto 2s reaproveita sem grim")

# Achado 1: 1a captura lenta (1,4s simulados via runner dormindo) +
# quadro suspeito -> 2a so com o resto do teto (<=0,2s+folga) ou nem roda.
# Medimos o timeout passado: monkeypatch _grim_capturar.
timeouts = []
def grim_lento(tmp, _runner=None, _which=None, _timeout_total=None,
               _espera_lock=None):
    timeouts.append(_timeout_total)
    if len(timeouts) == 1:
        time.sleep(1.35)
        pathlib.Path(tmp).write_bytes(JPEG_PEQUENO)
    else:
        pathlib.Path(tmp).write_bytes(JPEG_GRANDE)
    return {"ok": True}
orig = B._grim_capturar
B._grim_capturar = grim_lento
B._fundo_guide.update(quando=0, dono=None, segura=False, bloco=False)
t0 = time.monotonic()
r = B._capturar_fundo_guide(_dormir=lambda s: time.sleep(s))
dt = time.monotonic() - t0
B._grim_capturar = orig
ok(r is True and dt < 1.9, "achado1: total <1,9s (teto 1,6+folga)", round(dt, 2))
ok(len(timeouts) == 1 or timeouts[1] <= 0.35,
   "achado1: 2a captura so com resto do teto", timeouts)

# Achado 3: falha cacheada 5min + uma busca por vez
B._noticias_jogos_mem.update(t=0, v=[], falha_t=0, rodando=False)
buscas = []
def buscar_vazio():
    buscas.append(1)
    return {"ok": False, "noticias": [], "fonte": "Steam"}
orig_buscar = B._noticias_jogos_buscar
B._noticias_jogos_buscar = buscar_vazio
r1 = B.noticias_jogos(); r2 = B.noticias_jogos()
ok(len(buscas) == 1 and not r1["ok"] and not r2["ok"],
   "achado3: 2a abertura em falha nao busca de novo (cache 5min)", len(buscas))
# concorrencia: busca lenta, segunda chamada nao dispara outro lote
B._noticias_jogos_mem.update(t=0, v=[], falha_t=0, rodando=False)
lentas = []
def buscar_lento():
    lentas.append(1); time.sleep(0.6)
    return {"ok": True, "noticias": [{"titulo": "x"}], "fonte": "Steam"}
B._noticias_jogos_buscar = buscar_lento
res = []
fio = threading.Thread(target=lambda: res.append(B.noticias_jogos()))
fio.start(); time.sleep(0.1)
r_conc = B.noticias_jogos()
fio.join()
ok(len(lentas) == 1 and r_conc["noticias"] == [],
   "achado3: abertura concorrente nao dispara 2o lote", len(lentas))
B._noticias_jogos_buscar = orig_buscar

print("\n%d falhas" % len(falhas))
raise SystemExit(1 if falhas else 0)
