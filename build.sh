#!/bin/bash
# Monta o StarkOS e o instalador. Uso: ./build.sh
set -e
cd "$(dirname "$0")"
V=$(node -p 'require("./package.json").version')
rm -rf dist
npx electron-builder --win dir --x64 --publish never >/dev/null
printf "owner: InJohnmusX\nrepo: starkos\nprovider: github\nupdaterCacheDirName: starkos-updater\n" > dist/win-unpacked/resources/app-update.yml
N=~/.cache/electron-builder/nsis/nsis-3.0.4.1
chmod +x $N/linux/makensis
cd installer && NSISDIR=$N $N/linux/makensis -V2 -DVERSION=$V starkos.nsi && cd ..
F=StarkOS-Instalador-$V.exe
SHA=$(openssl dgst -sha512 -binary dist/$F | base64 -w0)
SIZE=$(stat -c%s dist/$F)
cat > dist/latest.yml <<YML
version: $V
files:
  - url: $F
    sha512: $SHA
    size: $SIZE
path: $F
sha512: $SHA
releaseDate: '$(date -u +%Y-%m-%dT%H:%M:%S.000Z)'
YML
ls -la dist/$F dist/latest.yml
