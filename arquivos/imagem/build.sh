#!/bin/bash
# Build reproduzível da imagem instalável do StarkOS Sistema.
# Uso: ./build.sh   (precisa root; BUILD_DIR fora do workspace: chown não
# funciona no mount do workspace neste ambiente — padrão /srv/starkos-build)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BUILD_DIR="${BUILD_DIR:-/srv/starkos-build}"
ROOTFS="$BUILD_DIR/rootfs"
OUT_DIR="${OUT_DIR:-$HOME/workspace/your_files/starkos-sistema}"
ISO_NAME="${ISO_NAME:-starkos-os-1.3.0-instalavel-amd64.iso}"
export DEBIAN_FRONTEND=noninteractive
mkdir -p "$BUILD_DIR" "$OUT_DIR"

if [ ! -x "$ROOTFS/bin/bash" ]; then
  echo "== debootstrap Debian 13 (trixie) =="
  debootstrap --arch=amd64 --components=main,contrib,non-free,non-free-firmware \
    trixie "$ROOTFS" http://deb.debian.org/debian
fi
cat > "$ROOTFS/etc/apt/sources.list" <<'EOF'
deb http://deb.debian.org/debian trixie main contrib non-free non-free-firmware
deb http://deb.debian.org/debian trixie-updates main contrib non-free non-free-firmware
deb http://deb.debian.org/debian-security trixie-security main contrib non-free non-free-firmware
EOF
cp /etc/resolv.conf "$ROOTFS/etc/resolv.conf" 2>/dev/null || echo "nameserver 1.1.1.1" > "$ROOTFS/etc/resolv.conf"
# Se o ambiente de build usa proxy (CI/VM), o chroot precisa dele p/ baixar;
# removido antes do squashfs — nunca vai na imagem final.
if [ -n "${http_proxy:-}" ]; then
  grep -i "hatch-egress-proxy" /etc/hosts >> "$ROOTFS/etc/hosts" 2>/dev/null || true
  printf 'Acquire::http::Proxy "%s";\nAcquire::https::Proxy "%s";\n' \
    "$http_proxy" "${https_proxy:-$http_proxy}" > "$ROOTFS/etc/apt/apt.conf.d/99build-proxy"
fi
printf '#!/bin/sh\nexit 101\n' > "$ROOTFS/usr/sbin/policy-rc.d"; chmod +x "$ROOTFS/usr/sbin/policy-rc.d"
# Ambiente em userns: bind de /dev e sysfs são recusados; proc/devpts e
# bind de dispositivos individuais funcionam e bastam para o apt no chroot.
mountpoint -q "$ROOTFS/proc" || mount -t proc proc "$ROOTFS/proc"
mountpoint -q "$ROOTFS/dev/pts" || mount -t devpts devpts "$ROOTFS/dev/pts" -o ptmxmode=666,mode=620
for d in null zero full random urandom tty; do
  touch "$ROOTFS/dev/$d"; mountpoint -q "$ROOTFS/dev/$d" || mount --bind "/dev/$d" "$ROOTFS/dev/$d"
done
mkdir -p "$ROOTFS/dev/shm"; mountpoint -q "$ROOTFS/dev/shm" || mount -t tmpfs tmpfs "$ROOTFS/dev/shm"
cleanup_mounts(){ for d in dev/shm dev/tty dev/urandom dev/random dev/full dev/zero dev/null dev/pts proc; do umount "$ROOTFS/$d" 2>/dev/null || true; done; }
trap cleanup_mounts EXIT
chroot "$ROOTFS" apt-get update -qq

echo "== pacotes principais =="
chroot "$ROOTFS" apt-get install -y --no-install-recommends \
  linux-image-amd64 live-boot live-config systemd-sysv dbus seatd cage \
  firefox-esr mpv foot network-manager bluez bluetooth wpasupplicant \
  pipewire pipewire-pulse wireplumber alsa-utils pipewire-alsa rtkit \
  pulseaudio-utils \
  mesa-vulkan-drivers mesa-va-drivers libgl1-mesa-dri vulkan-tools xwayland \
  firmware-linux-free firmware-amd-graphics firmware-realtek firmware-iwlwifi \
  intel-microcode amd64-microcode \
  grub-pc os-prober ntfs-3g exfatprogs dosfstools e2fsprogs parted \
  rsync squashfs-tools curl ca-certificates python3 sudo polkitd locales \
  keyboard-configuration console-setup fonts-dejavu-core pciutils usbutils \
  retroarch flatpak bubblewrap libcap2-bin gamemode 7zip unzip zip grim wf-recorder xdotool \
  openssh-server nftables \

  wlopm \
  firefox-esr-l10n-pt-br dbus-user-session xdg-desktop-portal \
  xdg-desktop-portal-wlr
# mao 3: firefox pt-BR + barramento/portal p/ flatpak (Steam); wf-recorder
# (replay, mao 4) ja esta na lista acima -- nao duplicar.
# mao 4-steam: bubblewrap explicito + portal-wlr (backend wlroots/cage);
# sem userns sem privilegio o flatpak morre em "ldconfig failed, exit
# status 256" antes de a Steam abrir (teste real 2026-12-18).

echo "== pacotes opcionais (emuladores/extras; falha não para o build) =="
for p in dolphin-emu ppsspp mednafen gamescope mangohud \
         libretro-nestopia libretro-genesisplusgx libretro-mgba \
         libretro-gambatte libretro-beetle-psx libretro-mupen64plus \
         libretro-desmume libretro-snes9x; do
  chroot "$ROOTFS" apt-get install -y --no-install-recommends "$p" >/dev/null 2>&1 \
    && echo "  ok: $p" || echo "  PULADO (não disponível): $p"
done

echo "== PCSX2 oficial (AppImage extraído, sem FUSE) =="
if [ ! -x "$ROOTFS/usr/lib/starkos/pcsx2/AppRun" ]; then
  URL=$(curl -s https://api.github.com/repos/PCSX2/pcsx2/releases/latest \
        | grep -o '"browser_download_url": "[^"]*"' | cut -d'"' -f4 \
        | grep -iE 'linux.*(appimage|tar\.xz)' | head -1 || true)
  echo "  asset: ${URL:-nenhum}"
  if [ -n "${URL:-}" ] && curl -sL "$URL" -o "$BUILD_DIR/pcsx2.pkg"; then
    mkdir -p "$ROOTFS/usr/lib/starkos/pcsx2"
    if echo "$URL" | grep -qi appimage; then
      chmod +x "$BUILD_DIR/pcsx2.pkg"
      (cd "$BUILD_DIR" && rm -rf squashfs-root && ./pcsx2.pkg --appimage-extract >/dev/null 2>&1 || true)
      [ -d "$BUILD_DIR/squashfs-root" ] && cp -a "$BUILD_DIR/squashfs-root/." "$ROOTFS/usr/lib/starkos/pcsx2/"
    else
      tar -xf "$BUILD_DIR/pcsx2.pkg" -C "$ROOTFS/usr/lib/starkos/pcsx2" --strip-components=1 2>/dev/null || true
    fi
    ls "$ROOTFS/usr/lib/starkos/pcsx2" | head -5 || true
  else
    echo "  AVISO: PCSX2 não baixado; tile mostrará 'não instalado'."
  fi
fi

echo "== PPSSPP oficial (AppImage extraido; nao ha pacote no Debian 13) =="
if [ ! -x "$ROOTFS/usr/lib/starkos/ppsspp/AppRun" ]; then
  URL=$(curl -s https://api.github.com/repos/hrydgard/ppsspp/releases/latest \
        | grep -o '"browser_download_url": "[^"]*"' | cut -d'"' -f4 \
        | grep -iE 'anylinux-x86_64\.AppImage$' | head -1 || true)
  echo "  asset: ${URL:-nenhum}"
  if [ -n "${URL:-}" ] && curl -sL "$URL" -o "$BUILD_DIR/ppsspp.AppImage"; then
    chmod +x "$BUILD_DIR/ppsspp.AppImage"
    (cd "$BUILD_DIR" && rm -rf squashfs-root && ./ppsspp.AppImage --appimage-extract >/dev/null 2>&1 || true)
    mkdir -p "$ROOTFS/usr/lib/starkos/ppsspp"
    [ -d "$BUILD_DIR/squashfs-root" ] && cp -a "$BUILD_DIR/squashfs-root/." "$ROOTFS/usr/lib/starkos/ppsspp/"
    ls "$ROOTFS/usr/lib/starkos/ppsspp" | head -5 || true
  else
    echo "  AVISO: PPSSPP nao baixado."
  fi
fi

echo "== StarkOS: shell, sessão, backend, instalador, perfil, abertura =="
mkdir -p "$ROOTFS/usr/lib/starkos/shell" "$ROOTFS/usr/lib/starkos/perfis" \
         "$ROOTFS/etc/systemd/system/serial-getty@ttyS0.service.d"
cp "$HERE/shell/index.html" "$ROOTFS/usr/lib/starkos/shell/"
# mao 3: pagina inicial escura pt-BR do Navegador (backend serve estatico)
cp "$HERE/shell/inicio-navegador.html" "$ROOTFS/usr/lib/starkos/shell/"
# Dashboards trocaveis (mao 1): index.html = Xbox One; shell-starkos.html
# = igual a foto do PC, quando existir no projeto. Backend escolhe pela
# config do usuario (~/.config/starkos/dashboard), padrao Xbox One.
for f in shell-xbox.html shell-starkos.html; do
  [ -f "$HERE/shell/$f" ] && cp "$HERE/shell/$f" "$ROOTFS/usr/lib/starkos/shell/"
done
cp "$HERE/../assets/abertura-oficial.mp4" "$HERE/../assets/logo-oficial-transparente.png" \
   "$HERE/../assets/stark-store.jpg" \
   "$ROOTFS/usr/lib/starkos/shell/"
cp "$HERE/../perfis/joao-pc-v1.json" "$ROOTFS/usr/lib/starkos/perfis/"
cp "$HERE/../scripts/detectar-perfil.py" "$ROOTFS/usr/lib/starkos/"
cp "$HERE/scripts/starkos-backend.py" "$ROOTFS/usr/lib/starkos/"
# Mao 8: atualizacao do sistema. Helper privilegiado (copia p/ /usr como
# root, revalidando destinos) + sudo sem senha SO p/ ele. A pasta
# atualizacao/ fica na raiz do projeto (manifest mora no repo do Joao).
install -m755 "$HERE/../atualizacao/starkos-aplicar-atualizacao" \
  "$ROOTFS/usr/lib/starkos/starkos-aplicar-atualizacao"
mkdir -p "$ROOTFS/etc/sudoers.d"
install -m440 "$HERE/../atualizacao/sudoers-starkos-atualizacao" \
  "$ROOTFS/etc/sudoers.d/starkos-atualizacao"
# Sandbox Flatpak/Steam (1.4.2, itens 15/21): helper + regra sudoers SO
# p/ ele na imagem nova tambem -- antes so a atualizacao levava o helper
# e a regra dependia de script manual como root (Steam nao abria).
install -m755 "$HERE/scripts/starkos-corrigir-sandbox" \
  "$ROOTFS/usr/lib/starkos/starkos-corrigir-sandbox"
install -m440 "$HERE/scripts/sudoers-starkos-sandbox" \
  "$ROOTFS/etc/sudoers.d/starkos-sandbox"
# Boot unico no Windows 10 (mao 1, 1.4.3): helper + regra sudoers SO
# p/ ele na imagem nova (na atualizacao 1.4.3 a regra entra pelo
# bootstrap do starkos-aplicar-atualizacao; ver empacotar-atualizacao).
install -m755 "$HERE/scripts/starkos-reiniciar-windows" \
  "$ROOTFS/usr/lib/starkos/starkos-reiniciar-windows"
install -m440 "$HERE/scripts/sudoers-starkos-windows" \
  "$ROOTFS/etc/sudoers.d/starkos-windows"

# Pasta compartilhada C:\StarkOS (mao 2, 1.4.3, item 2): helper de
# montagem + servico systemd (monta no boot) + sudoers so p/ ele.
# Na imagem nova ja nasce tudo; em PC atualizado p/ 1.4.3 quem instala
# unit/sudoers e o proprio helper (pacote nao pode levar destino novo).
install -m755 "$HERE/scripts/starkos-montar-compartilhada" \
  "$ROOTFS/usr/lib/starkos/starkos-montar-compartilhada"
install -m644 "$HERE/systemd/starkos-compartilhada.service" \
  "$ROOTFS/etc/systemd/system/starkos-compartilhada.service"
install -m440 "$HERE/scripts/sudoers-starkos-compartilhada" \
  "$ROOTFS/etc/sudoers.d/starkos-compartilhada"

# Acesso remoto (mao 3, 1.4.3): helper + chave publica do Muse + regra
# sudoers na imagem nova. O Tailscale em si baixa no 1o boot pelo
# helper (repo oficial Debian), igual ao Chrome; o login e do Joao,
# uma vez, em Ajustes > Sistema > Acesso remoto.
install -m755 "$HERE/scripts/starkos-acesso-remoto" \
  "$ROOTFS/usr/lib/starkos/starkos-acesso-remoto"
install -m644 "$HERE/scripts/chave-muse.pub" \
  "$ROOTFS/usr/lib/starkos/chave-muse.pub"
install -m440 "$HERE/scripts/sudoers-starkos-acesso-remoto" \
  "$ROOTFS/etc/sudoers.d/starkos-acesso-remoto"
# Desinstalar pelo Start (2026-12-19): helper de Flatpak --system +
# regra sudoers so p/ ele na imagem nova (na atualizacao 1.4.4 a regra
# entra pelo bootstrap do starkos-aplicar-atualizacao).
install -m755 "$HERE/scripts/starkos-desinstalar-sistema" \
  "$ROOTFS/usr/lib/starkos/starkos-desinstalar-sistema"
install -m440 "$HERE/scripts/sudoers-starkos-desinstalar" \
  "$ROOTFS/etc/sudoers.d/starkos-desinstalar"
# Polkit reiniciar/desligar sem senha p/ joao (mao 2, 1.4.7): na
# imagem nova ja nasce; em PC atualizado ela entra no 1o boot pelo
# bootstrap --instalar-polkit-reiniciar (pacote 1.4.7 nao pode levar
# o destino novo). Sem ela, backend fora da sessao local (SSH) nao
# reinicia: "Interactive authentication required" (bug 1.4.6).
mkdir -p "$ROOTFS/etc/polkit-1/rules.d"
install -m644 "$HERE/polkit/10-starkos-reiniciar.rules" \
  "$ROOTFS/etc/polkit-1/rules.d/10-starkos-reiniciar.rules"
# YouTube cara StarkOS (mao 6, 1.4.5): extensao/politica de referencia
# na imagem (o backend materializa a extensao das constantes dele;
# estes arquivos sao a copia inspecionavel + exemplos de politica).
mkdir -p "$ROOTFS/usr/lib/starkos/youtube-cara-starkos/extensao/css" \
         "$ROOTFS/usr/lib/starkos/youtube-cara-starkos/firefox" \
         "$ROOTFS/usr/lib/starkos/youtube-cara-starkos/politica"
cp "$HERE/youtube-cara-starkos/README.md" \
   "$ROOTFS/usr/lib/starkos/youtube-cara-starkos/"
cp "$HERE/youtube-cara-starkos/extensao/manifest.json" \
   "$ROOTFS/usr/lib/starkos/youtube-cara-starkos/extensao/"
cp "$HERE/youtube-cara-starkos/extensao/css/cara-starkos.css" \
   "$ROOTFS/usr/lib/starkos/youtube-cara-starkos/extensao/css/"
cp "$HERE/youtube-cara-starkos/firefox/userContent.css" \
   "$ROOTFS/usr/lib/starkos/youtube-cara-starkos/firefox/"
cp "$HERE/youtube-cara-starkos/politica/"*.json \
   "$ROOTFS/usr/lib/starkos/youtube-cara-starkos/politica/"
# Mao 13: reporter de comentarios do YouTube removido a pedido
# do Joao; nada dele na imagem.
install -m755 "$HERE/scripts/starkos-session" "$ROOTFS/usr/bin/starkos-session"
install -m755 "$HERE/scripts/starkos-install" "$ROOTFS/usr/bin/starkos-install"
cp "$HERE/systemd/starkos.service" "$ROOTFS/etc/systemd/system/"
# Mao 4: Cursor sem erro 13 (regra udev grupo input + modulo no boot) e
# script aplicavel na imagem ja instalada (replay + uinput, sem reinstalar)
mkdir -p "$ROOTFS/etc/udev/rules.d" "$ROOTFS/etc/modules-load.d"
cp "$HERE/udev/99-starkos-uinput.rules" "$ROOTFS/etc/udev/rules.d/"
cp "$HERE/modules-load.d/starkos-uinput.conf" "$ROOTFS/etc/modules-load.d/"
install -m755 "$HERE/scripts/starkos-aplicar-mao4.sh" "$ROOTFS/usr/lib/starkos/"
# replay/captura tem que existir de verdade na imagem (nunca "nao instalado")
chroot "$ROOTFS" sh -c 'command -v wf-recorder && command -v grim' >/dev/null \
  || { echo "ERRO: wf-recorder/grim faltando na imagem"; exit 1; }
# Steam/flatpak tem que existir de verdade na imagem (idem replay)
chroot "$ROOTFS" sh -c 'command -v flatpak && command -v bwrap' >/dev/null \
  || { echo "ERRO: flatpak/bwrap faltando na imagem"; exit 1; }
# ntfs-3g e quem monta a pasta compartilhada com o Windows (mao 2)
chroot "$ROOTFS" sh -c 'command -v ntfs-3g && command -v lsblk && command -v visudo' >/dev/null \
  || { echo "ERRO: ntfs-3g/lsblk/visudo faltando na imagem"; exit 1; }
# polkitd + regra de reiniciar tem que existir de verdade (mao 2,
# 1.4.7): sem o daemon a regra e papel, e o reboot volta a depender
# da sessao local ativa.
chroot "$ROOTFS" sh -c 'test -x /usr/lib/polkit-1/polkitd && test -f /etc/polkit-1/rules.d/10-starkos-reiniciar.rules' >/dev/null \
  || { echo "ERRO: polkitd/regra de reiniciar faltando na imagem"; exit 1; }
# Acesso remoto: sshd + nft tem que existir de verdade na imagem
chroot "$ROOTFS" sh -c 'test -x /usr/sbin/sshd && command -v nft' >/dev/null \
  || { echo "ERRO: openssh-server/nftables faltando na imagem"; exit 1; }
# Audio (mao 1, item 7 da 1.4.1: sem som em tudo): pilha completa tem que
# existir na imagem -- pipewire-alsa (ALSA->PipeWire) e pulseaudio-utils
# (pactl/paplay) faltavam; sem eles Firefox/SDL caiam no ALSA mudo.
chroot "$ROOTFS" sh -c 'command -v pipewire && command -v wireplumber && command -v pipewire-pulse && command -v wpctl && command -v pw-play && command -v pw-dump && command -v pactl && command -v paplay && command -v aplay && command -v amixer' >/dev/null \
  || { echo "ERRO: pilha de audio incompleta na imagem"; exit 1; }
ls "$ROOTFS"/usr/lib/*/alsa-lib/libasound_module_pcm_pipewire.so >/dev/null 2>&1 \
  || { echo "ERRO: plugin ALSA do PipeWire (pipewire-alsa) faltando"; exit 1; }
# userns sem privilegio ligado (requisito do sandbox do flatpak/Steam;
# o 99- vence qualquer sysctl que desligue) + sessao do usuario no boot
# (systemd --user/bus/portal mesmo com sessao grafica via servico).
mkdir -p "$ROOTFS/etc/sysctl.d" "$ROOTFS/var/lib/systemd/linger"
echo "kernel.unprivileged_userns_clone=1" \
  > "$ROOTFS/etc/sysctl.d/99-starkos-userns.conf"
touch "$ROOTFS/var/lib/systemd/linger/joao"
# versao da fonte unica (integracao 1.4.2: antes hardcoded 1.3.0,
# ISO nova nascia se achando antiga e a atualizacao confundia)
cp "$HERE/scripts/versao" "$ROOTFS/usr/lib/starkos/versao"
cp "$HERE/systemd/serial-getty-override.conf" \
   "$ROOTFS/etc/systemd/system/serial-getty@ttyS0.service.d/override.conf"

chroot "$ROOTFS" /bin/bash -c '
  set -e
  echo "pt_BR.UTF-8 UTF-8" > /etc/locale.gen; locale-gen >/dev/null
  echo "LANG=pt_BR.UTF-8" > /etc/default/locale
  ln -sf /usr/share/zoneinfo/America/Sao_Paulo /etc/localtime
  echo "America/Sao_Paulo" > /etc/timezone
  # Mao 3 (1.4.7): dual boot com Windows 10 -- RTC guarda hora
  # local; sem adjtime LOCAL o Linux le como UTC e o relogio nasce
  # 3h atras mesmo com o fuso certo (provado no PC na 1.4.6).
  printf '0.0 0 0.0\n0\nLOCAL\n' > /etc/adjtime
  echo "XKBLAYOUT=\"br\"" > /etc/default/keyboard
  echo starkos > /etc/hostname
  id joao >/dev/null 2>&1 || useradd -m -u 1000 -s /bin/bash joao
  for g in sudo video render input audio seat bluetooth plugdev netdev; do
    getent group $g >/dev/null && usermod -aG $g joao || true; done
  echo "joao:starkos" | chpasswd
  mkdir -p /home/joao/Compartilhada /home/joao/Jogos/PS2 /home/joao/Jogos/PSP /home/joao/Jogos/GameCube-Wii /home/joao/Jogos/GBA /home/joao/Jogos/SNES /home/joao/Jogos/Saves /home/joao/Jogos/Backups /home/joao/Downloads /home/joao/Imagens/Capturas /home/joao/Capturas
  chown -R joao:joao /home/joao
  echo "joao ALL=(ALL) NOPASSWD: ALL" > /etc/sudoers.d/joao-live; chmod 440 /etc/sudoers.d/joao-live
  flatpak remote-add --if-not-exists flathub https://dl.flathub.org/repo/flathub.flatpakrepo || echo "AVISO: flatpak remote-add no build falhou (saida acima); backend/helper garantem no 1o uso"
  systemctl enable starkos.service starkos-compartilhada.service NetworkManager bluetooth seatd >/dev/null 2>&1 || true
  systemctl set-default graphical.target >/dev/null 2>&1 || true
  systemctl --global enable pipewire pipewire-pulse wireplumber >/dev/null 2>&1 || true
  update-initramfs -u >/dev/null 2>&1 || true
  ldconfig
  apt-get clean
'
rm -f "$ROOTFS/usr/sbin/policy-rc.d" "$ROOTFS/etc/apt/apt.conf.d/99build-proxy"
printf '127.0.0.1 localhost\n127.0.1.1 starkos\n::1 localhost ip6-localhost ip6-loopback\n' > "$ROOTFS/etc/hosts"
echo "nameserver 1.1.1.1" > "$ROOTFS/etc/resolv.conf"
cleanup_mounts; trap - EXIT
rm -rf "$ROOTFS/var/cache/apt/archives"/*.deb "$ROOTFS/tmp"/* 2>/dev/null || true
du -sh "$ROOTFS"

echo "== ISO live (GRUB BIOS/MBR + UEFI) =="
ISO_TREE="$BUILD_DIR/iso"; rm -rf "$ISO_TREE"
mkdir -p "$ISO_TREE/live" "$ISO_TREE/boot/grub"
KVER=$(ls "$ROOTFS/boot" | sed -n 's/^vmlinuz-//p' | sort -V | tail -1)
echo "kernel: $KVER"
cp "$ROOTFS/boot/vmlinuz-$KVER" "$ISO_TREE/live/vmlinuz"
cp "$ROOTFS/boot/initrd.img-$KVER" "$ISO_TREE/live/initrd.img"
mksquashfs "$ROOTFS" "$ISO_TREE/live/filesystem.squashfs" -comp zstd -Xcompression-level 3 -b 1M -noappend -quiet
python3 - "$HERE/../assets/logo-oficial-transparente.png" "$ISO_TREE/boot/logo-grub.png" <<'PY' || true
import sys
from PIL import Image
logo = Image.open(sys.argv[1]); bg = Image.new("RGB",(1024,768),(0,0,0))
logo.thumbnail((500,500)); bg.paste(logo,((1024-logo.width)//2,50),logo); bg.save(sys.argv[2])
PY
cat > "$ISO_TREE/boot/grub/grub.cfg" <<'EOF'
set default=0
set timeout=20
insmod part_msdos
insmod png
background_image /boot/logo-grub.png
menuentry "StarkOS" {
  linux /live/vmlinuz boot=live components username=joao hostname=starkos locales=pt_BR.UTF-8 keyboard-layouts=br timezone=America/Sao_Paulo quiet loglevel=3 console=ttyS0,115200 console=tty1
  initrd /live/initrd.img
}
menuentry "StarkOS - instalar no disco (dual boot)" {
  linux /live/vmlinuz boot=live components username=joao hostname=starkos locales=pt_BR.UTF-8 keyboard-layouts=br timezone=America/Sao_Paulo quiet loglevel=3 console=ttyS0,115200 console=tty1
  initrd /live/initrd.img
}
menuentry "Windows 10 (se existir neste PC)" {
  insmod part_msdos
  insmod ntfs
  search --file --set=root /bootmgr
  chainloader +1
}
menuentry "StarkOS - teste VM (serial)" {
  linux /live/vmlinuz boot=live components username=joao hostname=starkos locales=pt_BR.UTF-8 keyboard-layouts=br starkos.serial=1 console=ttyS0,115200 console=tty1
  initrd /live/initrd.img
}
EOF
grub-mkrescue -o "$OUT_DIR/$ISO_NAME" "$ISO_TREE" 2>/dev/null
ls -lh "$OUT_DIR/$ISO_NAME"
(cd "$OUT_DIR" && sha256sum "$ISO_NAME" | tee "$ISO_NAME.sha256")
echo "BUILD_OK $OUT_DIR/$ISO_NAME"
