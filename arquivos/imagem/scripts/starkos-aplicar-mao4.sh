#!/bin/sh
# Correções mão 4 (2026-12-18) para imagem JÁ INSTALADA, sem reinstalar:
# replay de verdade (wf-recorder + grim), permissão do Cursor
# (/dev/uinput p/ o usuário joao, grupo input) e Steam/flatpak
# ("ldconfig failed, exit status 256" = sandbox bwrap bloqueado antes
# de a Steam abrir). Idempotente; rodar de novo nao quebra nada.
# Uso (root): sh starkos-aplicar-mao4.sh
set -eu
if [ "$(id -u)" != 0 ]; then
  echo "Rode como root: sudo sh $0" >&2; exit 1
fi
export DEBIAN_FRONTEND=noninteractive
if ! command -v wf-recorder >/dev/null 2>&1 || ! command -v grim >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y --no-install-recommends wf-recorder grim
fi
mkdir -p /etc/udev/rules.d /etc/modules-load.d
cat > /etc/udev/rules.d/99-starkos-uinput.rules <<'EOF'
KERNEL=="uinput", SUBSYSTEM=="misc", GROUP="input", MODE="0660", TAG+="uaccess"
EOF
echo uinput > /etc/modules-load.d/starkos-uinput.conf
modprobe uinput 2>/dev/null || true
getent group input >/dev/null || groupadd input
id joao >/dev/null 2>&1 && usermod -aG input joao || true
udevadm control --reload-rules 2>/dev/null || true
udevadm trigger --subsystem-match=misc --sysname-match=uinput 2>/dev/null || true
if [ -e /dev/uinput ]; then
  chgrp input /dev/uinput || true
  chmod 0660 /dev/uinput || true
fi
mkdir -p /home/joao/Imagens/Capturas
chown -R joao:joao /home/joao/Imagens 2>/dev/null || true
echo "MAO4_APLICADO wf-recorder=$(command -v wf-recorder || echo FALTA) grim=$(command -v grim || echo FALTA)"
ls -l /dev/uinput 2>/dev/null || echo "/dev/uinput ainda nao existe (modulo carrega no boot)"

# --- Steam / flatpak: sandbox (bubblewrap) precisa de user namespace
# sem privilegio. Sem isso o flatpak morre no passo do ldconfig com
# "exit status 256" e a Steam nem abre (teste real 2026-12-18).
# NUNCA chmod u+s no bwrap: alem do risco, a Steam dentro do flatpak
# precisa de userns aninhado e setuid quebra isso.
FALTAM=""
for pacote in flatpak bubblewrap dbus-user-session xdg-desktop-portal; do
  dpkg -s "$pacote" >/dev/null 2>&1 || FALTAM="$FALTAM $pacote"
done
if [ -n "$FALTAM" ]; then
  apt-get update -qq
  # shellcheck disable=SC2086
  apt-get install -y --no-install-recommends $FALTAM
fi
# Backend de portal p/ wlroots/cage (screencast/screenshot); sem ele o
# xdg-desktop-portal sobe sem backend util. Falha aqui nao condena o
# resto: avisa e segue.
dpkg -s xdg-desktop-portal-wlr >/dev/null 2>&1 || \
  apt-get install -y --no-install-recommends xdg-desktop-portal-wlr \
  || echo "AVISO: xdg-desktop-portal-wlr nao instalou (portal limitado)"
# Debian: o pacote bubblewrap ja traz 50-bubblewrap.conf ligando o
# userns; o 99- garante que nenhum outro sysctl desligue depois.
# (Trade-off assumido: userns sem privilegio aumenta superficie do
# kernel, mas e o requisito do flatpak/Steam; a alternativa setuid e
# pior e quebra a Steam.)
if [ -e /proc/sys/kernel/unprivileged_userns_clone ]; then
  mkdir -p /etc/sysctl.d
  echo "kernel.unprivileged_userns_clone=1" \
    > /etc/sysctl.d/99-starkos-userns.conf
  sysctl -w kernel.unprivileged_userns_clone=1 || \
    echo "AVISO: sysctl unprivileged_userns_clone=1 recusado agora (vale no boot)"
fi
# Kernel com restricao AppArmor de userns (padrao Ubuntu, nao Debian):
# perfil minimo so p/ o bwrap poder criar namespace, sem desligar a
# restricao p/ o resto do sistema. Sem o sysctl, nada e escrito.
if [ -e /proc/sys/kernel/apparmor_restrict_unprivileged_userns ] && \
   [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns)" = 1 ] && \
   [ ! -e /etc/apparmor.d/bwrap ]; then
  mkdir -p /etc/apparmor.d/local
  cat > /etc/apparmor.d/bwrap <<'PERFIL'
abi <abi/4.0>,
include <tunables/global>
profile bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,
  include if exists <local/bwrap>
}
PERFIL
  if ! apparmor_parser -r /etc/apparmor.d/bwrap; then
    echo "AVISO: apparmor_parser recusou o perfil do bwrap (saida acima)"
    systemctl reload apparmor || \
      echo "AVISO: systemctl reload apparmor tambem falhou"
  fi
fi
# Sessao do usuario de verdade no boot (systemd --user, /run/user/1000,
# bus e portal) mesmo com a sessao grafica vindo de servico de sistema.
loginctl enable-linger joao || echo "AVISO: loginctl enable-linger joao falhou"
# Pastas do flatpak do usuario nao podem ser do root (instalacao feita
# uma vez como root trava todo lancamento --user depois).
for d in /home/joao/.local/share/flatpak /home/joao/.var/app; do
  if [ -d "$d" ]; then
    chown joao:joao "$d" || echo "AVISO: chown $d falhou"
  fi
done
# Remote da Loja nos dois escopos (instalar --user e o caminho da Loja;
# --system e onde a imagem ja trazia). Como joao p/ o escopo dele.
# mao 6: remote-add com ambient limpo (prctl) e erro dito, nao engolido
runuser -u joao -- python3 -c '
import ctypes, os
ctypes.CDLL("libc.so.6").prctl(47, 4, 0, 0, 0)
os.execvp("flatpak", ["flatpak", "remote-add", "--if-not-exists",
                      "--user", "flathub",
                      "https://dl.flathub.org/repo/flathub.flatpakrepo"])
' || echo "AVISO: flatpak remote-add --user falhou (saida acima)"
flatpak remote-add --if-not-exists --system flathub \
  https://dl.flathub.org/repo/flathub.flatpakrepo || \
  echo "AVISO: flatpak remote-add --system falhou (saida acima)"
# Reparo de deployment/cache so quando pedido (pode baixar de novo):
#   STEAM_REPARAR=1 sh starkos-aplicar-mao4.sh
if [ "${STEAM_REPARAR:-0}" = 1 ]; then
  runuser -u joao -- python3 -c '
import ctypes, os
ctypes.CDLL("libc.so.6").prctl(47, 4, 0, 0, 0)
os.execvp("flatpak", ["flatpak", "repair", "--user"])
' || echo "AVISO: flatpak repair --user falhou (ver saida acima)"
fi
# Mao 5 (item 35): correcao automatica futura. Instala o helper
# privilegiado + regra sudoers SO p/ ele (sem argumentos), p/ o backend
# corrigir o sandbox sozinho na 1a abertura — o Joao nunca roda script.
AQUI=$(dirname "$0")
if [ -f "$AQUI/starkos-corrigir-sandbox" ]; then
  mkdir -p /usr/lib/starkos
  install -m 0755 "$AQUI/starkos-corrigir-sandbox" \
    /usr/lib/starkos/starkos-corrigir-sandbox
  echo "HELPER_SANDBOX instalado em /usr/lib/starkos/"
else
  echo "AVISO: starkos-corrigir-sandbox nao estava ao lado deste script"
fi
mkdir -p /etc/sudoers.d
printf '%s\n' 'joao ALL=(root) NOPASSWD: /usr/lib/starkos/starkos-corrigir-sandbox ""' \
  > /etc/sudoers.d/starkos-sandbox.tmp
chmod 0440 /etc/sudoers.d/starkos-sandbox.tmp
if visudo -cf /etc/sudoers.d/starkos-sandbox.tmp >/dev/null 2>&1; then
  mv /etc/sudoers.d/starkos-sandbox.tmp /etc/sudoers.d/starkos-sandbox
  echo "SUDOERS_SANDBOX instalado (so o helper, sem argumentos)"
else
  rm -f /etc/sudoers.d/starkos-sandbox.tmp
  echo "AVISO: sudoers do sandbox recusado pelo visudo; nao instalado"
fi
# Diagnostico honesto no fim, COMO JOAO (root mascararia o bloqueio):
echo "STEAM_DIAG userns_clone=$(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null || echo ausente) apparmor_userns=$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null || echo ausente) max_user_ns=$(cat /proc/sys/user/max_user_namespaces 2>/dev/null || echo ausente) CapAmb_root=$(grep '^CapAmb:' /proc/self/status | awk '{print $2}')"
# Prova COM ambient limpo (mao 6): ambient capability faz o bwrap
# recusar com "Unexpected capabilities but not setuid" (SBX-CAP).
if runuser -u joao -- python3 -c '
import ctypes, os, sys
libc = ctypes.CDLL("libc.so.6", use_errno=True)
def capamb():
    for linha in open("/proc/self/status"):
        if linha.startswith("CapAmb:"):
            return linha.split()[1]
    return "?"
print("STEAM_DIAG prova CapAmb antes=%s" % capamb(), file=sys.stderr)
libc.prctl(47, 4, 0, 0, 0)
print("STEAM_DIAG prova CapAmb depois=%s" % capamb(), file=sys.stderr)
os.execvp("bwrap", ["bwrap", "--unshare-user", "--ro-bind", "/", "/",
                    "--proc", "/proc", "--dev", "/dev", "/usr/bin/true"])
' 2>/tmp/starkos-bwrap-diag.log; then
  cat /tmp/starkos-bwrap-diag.log
  echo "STEAM_BWRAP_OK sandbox do flatpak funciona como joao (ambient limpo)"
else
  if grep -qi 'unexpected capabilities' /tmp/starkos-bwrap-diag.log; then CODIGO=SBX-CAP
  elif grep -qiE 'creating new namespace|no permissions to create|setting up uid map' /tmp/starkos-bwrap-diag.log; then CODIGO=SBX-USERNS
  else CODIGO=SBX-BWRAP; fi
  echo "STEAM_BWRAP_FALHOU sandbox ainda bloqueado como joao (codigo $CODIGO):"
  cat /tmp/starkos-bwrap-diag.log
  echo "AppArmor DENIED recentes:"
  dmesg 2>/dev/null | grep -i 'apparmor.*denied' | tail -8 || \
    echo "(dmesg indisponivel ou nenhum DENIED)"
  echo "Reinicie e rode de novo; se persistir, guarde esta saida."
fi
if runuser -u joao -- python3 -c '
import ctypes, os
ctypes.CDLL("libc.so.6").prctl(47, 4, 0, 0, 0)
os.execvp("flatpak", ["flatpak", "list", "--user", "--app",
                      "--columns=application"])
' 2>/tmp/starkos-flatpak-list-erro.log | grep -qx com.valvesoftware.Steam; then
  echo "STEAM_INSTALADA escopo=user"
elif flatpak list --system --app --columns=application 2>/dev/null \
     | grep -qx com.valvesoftware.Steam; then
  echo "STEAM_INSTALADA escopo=system"
else
  echo "STEAM_NAO_INSTALADA instalar pela Stark Store (Loja > Apps)"
fi
