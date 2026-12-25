#!/usr/bin/env bash
# Lädt die Bauwerkzeuge nach android-sdk/ (etwa 130 MB) und prüft die Prüfsummen.
# Mit der Nutzung nimmst du Googles Android-SDK-Lizenz an: https://developer.android.com/studio/terms
set -euo pipefail
S="$(cd "$(dirname "$0")/.." && pwd)/android-sdk"; B=https://dl.google.com/android/repository
mkdir -p "$S/zip" "$S/npm" "$S/platforms" "$S/build-tools"; cd "$S/zip"
hol() { [ -f "$1" ] || curl -fL --retry 3 -o "$1" "$2"; echo "$3  $1" | sha256sum -c -; }
hol platform-35_r02.zip $B/platform-35_r02.zip 0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0
hol build-tools_r35_linux.zip $B/build-tools_r35_linux.zip bd3a4966912eb8b30ed0d00b0cda6b6543b949d5ffe00bea54c04c81e1561d88
hol three-0.170.0.tgz https://registry.npmjs.org/three/-/three-0.170.0.tgz 4a608a355dcaba72e0e5383cdc814303f5b6060b43c238cdf6932dceb699238d
unzip -q -o platform-35_r02.zip -d "$S/platforms"
[ -d "$S/build-tools/35.0.0" ] || { unzip -q build-tools_r35_linux.zip -d "$S/build-tools"; mv "$S/build-tools/android-15" "$S/build-tools/35.0.0"; }
tar xzf three-0.170.0.tgz -C "$S/npm"
echo "Fertig. Jetzt: ./android/bauen.sh"
