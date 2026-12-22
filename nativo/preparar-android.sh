#!/usr/bin/env bash
# Prepara o projeto Android (pasta android/, que não vai para o git) a partir da app web.
# Usado pelo GitHub Actions; também funciona num PC com o Android Studio instalado.
set -euo pipefail
cd "$(dirname "$0")/.."

npm run web
[ -d android ] || npx cap add android
# Ícones da app (gerados a partir de icons/icon-512.png).
cp -r nativo/android-res/. android/app/src/main/res/
npx cap sync android

# Versão: o nome vem do package.json; o número tem de subir sempre, para o Android aceitar a atualização.
VERSAO=$(node -p "require('./package.json').version")
CODIGO=${GITHUB_RUN_NUMBER:-1}
GRADLE=$(ls android/app/build.gradle android/app/build.gradle.kts 2>/dev/null | head -1)
sed -i -E "s/(versionCode( =)?) [0-9]+/\1 $CODIGO/; s/(versionName( =)?) \"[^\"]*\"/\1 \"$VERSAO\"/" "$GRADLE"
grep -E "versionCode|versionName" "$GRADLE"
