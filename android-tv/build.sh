#!/usr/bin/env bash
# Builds and signs public/tv.apk with the plain Android SDK tools (no Gradle).
# Needs: JDK 17+, ANDROID_HOME (default C:/Android/Sdk), and the signing key in android-release/
# (git-ignored). Keep that key: without it, installed TVs cannot update to a new APK.
# For each release, raise versionCode in AndroidManifest.xml.
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-C:/Android/Sdk}"
BT="$SDK/build-tools/35.0.0"
JAR="$SDK/platforms/android-34/android.jar"
KEYS=../android-release
export MSYS2_ARG_CONV_EXCL='CN='

if [ ! -f "$KEYS/tv.keystore" ]; then
  mkdir -p "$KEYS"
  (umask 077; node -e 'process.stdout.write(require("crypto").randomBytes(24).toString("hex"))' > "$KEYS/tv.password")
  keytool -genkeypair -keystore "$KEYS/tv.keystore" -storetype PKCS12 -alias tv -keyalg RSA -keysize 2048 \
    -validity 10000 -dname "CN=DJ Console TV" -storepass:file "$KEYS/tv.password"
fi

rm -rf build && mkdir -p build/classes build/dex
"$BT/aapt2.exe" compile --dir res -o build/res.zip
"$BT/aapt2.exe" link build/res.zip -I "$JAR" --manifest AndroidManifest.xml -o build/base.apk
javac --release 11 -encoding UTF-8 -Xlint:-options -cp "$JAR" -d build/classes $(find src -name '*.java')
java -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 21 --lib "$JAR" --output build/dex $(find build/classes -name '*.class')
(cd build/dex && jar uf ../base.apk classes.dex)
"$BT/zipalign.exe" -f 4 build/base.apk build/aligned.apk
java -jar "$BT/lib/apksigner.jar" sign --ks "$KEYS/tv.keystore" --ks-pass "file:$KEYS/tv.password" --out ../public/tv.apk build/aligned.apk
rm -f ../public/tv.apk.idsig
echo "OK public/tv.apk"
