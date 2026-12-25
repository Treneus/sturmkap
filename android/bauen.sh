#!/usr/bin/env bash
# Baut Sturmkap.apk ohne Gradle: Ressourcen, Java, Dex, Signatur
set -euo pipefail
H="$(cd "$(dirname "$0")/.." && pwd)"; A="$H/android"; S="$H/android-sdk"; T="$S/build-tools/35.0.0"; P="$S/platforms/android-35/android.jar"; O="$A/bau"
rm -rf "$O"; mkdir -p "$O/res" "$O/gen" "$O/klassen" "$O/dex" "$O/assets/spiel/three/addons/utils" "$O/assets/spiel/fonts"
G="$O/assets/spiel"; cp -r "$H/js" "$H/models" "$G/"; cp "$S/npm/package/build/three.module.min.js" "$G/three/"; cp "$S/npm/package/examples/jsm/utils/BufferGeometryUtils.js" "$G/three/addons/utils/"; cp "$S/npm/package/LICENSE" "$G/three/LICENSE.txt"; cp "$A"/schriften/* "$G/fonts/"
python3 - "$H/index.html" "$G/index.html" <<'PY'
import re,sys
s=open(sys.argv[1]).read()
s,a=re.subn(r'<link rel="preconnect"[^>]*>','',s); s,b=re.subn(r'<link rel="stylesheet" href="https://fonts[^>]*>','<link rel="stylesheet" href="fonts/schriften.css">',s)
s,c=re.subn(r'https://cdn\.jsdelivr\.net/npm/three@0\.170\.0/build/three\.module\.js','./three/three.module.min.js',s); s,d=re.subn(r'https://cdn\.jsdelivr\.net/npm/three@0\.170\.0/examples/jsm/','./three/addons/',s)
s=s.replace('<script>if(window.STURMKAP_APP','<script>window.STURMKAP_APP=1;if(window.STURMKAP_APP',1); assert 'STURMKAP_APP=1' in s
assert b==c==d==1 and 'https://' not in s,(a,b,c,d)
open(sys.argv[2],'w').write(s)
PY
"$T/aapt2" compile --dir "$A/res" -o "$O/res.zip"
"$T/aapt2" link -o "$O/roh.apk" -I "$P" --manifest "$A/AndroidManifest.xml" -A "$O/assets" --java "$O/gen" --auto-add-overlay -0 jpg -0 woff2 "$O/res.zip"
javac --release 11 -nowarn -Xlint:-options -cp "$P" -d "$O/klassen" $(find "$A/src" "$O/gen" -name '*.java')
"$T/d8" --release --lib "$P" --min-api 26 --output "$O/dex" $(find "$O/klassen" -name '*.class')
(cd "$O/dex" && zip -q "$O/roh.apk" classes.dex)
"$T/zipalign" -f -P 16 4 "$O/roh.apk" "$O/gerade.apk"
K="$A/schluessel.jks"; W="$A/schluessel.passwort"
if [ ! -f "$K" ]; then (umask 077; head -c 24 /dev/urandom | base64 | tr -d '/+=' > "$W"); keytool -genkeypair -keystore "$K" -storepass:file "$W" -keypass:file "$W" -alias sturmkap -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Sturmkap" 2>/dev/null; chmod 600 "$K"; fi
"$T/apksigner" sign --ks "$K" --ks-pass "file:$W" --out "$H/Sturmkap.apk" "$O/gerade.apk"; rm -f "$H/Sturmkap.apk.idsig"
"$T/apksigner" verify --print-certs "$H/Sturmkap.apk" | head -2; "$T/aapt2" dump badging "$H/Sturmkap.apk" | grep -E "^package|sdkVersion|targetSdk|launchable"; ls -lh "$H/Sturmkap.apk"
