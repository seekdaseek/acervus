#!/usr/bin/env bash
# Runs inside the emulator runner. Fails (exit 1) if the app does not install, dies, or logs a native-library or fatal error.
set -u
PKG=app.ochinimus.acervus
APK=$(ls out/*.apk | head -1)
R=out/report.txt
: > "$R"
say() { echo "$*" | tee -a "$R"; }
fail=0

say "device abi: $(adb shell getprop ro.product.cpu.abi | tr -d '\r')  api: $(adb shell getprop ro.build.version.sdk | tr -d '\r')"
say "apk: $APK"
say "native libraries in the apk by abi:"
for abi in arm64-v8a x86_64 x86 armeabi-v7a; do say "  $abi: $(unzip -l "$APK" | grep -c "lib/$abi/")"; done

adb install -r "$APK" 2>&1 | tee -a "$R"
adb shell pm list packages | grep -q "$PKG" || { say "FAIL: package not installed"; fail=1; }
say "installed: $(adb shell dumpsys package $PKG | grep -E 'versionName|versionCode' | head -2 | tr -s ' ' | tr '\n' ' ')"
say "primaryCpuAbi: $(adb shell dumpsys package $PKG | grep -m1 primaryCpuAbi | tr -d '\r ')"

adb logcat -c
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 20
PID=$(adb shell pidof "$PKG" | tr -d '\r')
if [ -n "$PID" ]; then say "process alive after 20 s: pid $PID"; else say "FAIL: process not running after 20 s"; fail=1; fi

adb logcat -d > out/logcat.txt
if grep -E "UnsatisfiedLinkError|FATAL EXCEPTION" out/logcat.txt > out/logcat-errors.txt; then
  say "FAIL: UnsatisfiedLinkError or FATAL EXCEPTION in logcat:"; head -20 out/logcat-errors.txt | tee -a "$R"; fail=1
else
  say "logcat: no UnsatisfiedLinkError, no FATAL EXCEPTION"
fi
say "logcat lines mentioning the app: $(grep -c "$PKG" out/logcat.txt)"
adb exec-out screencap -p > out/screenshot.png
say "screenshot bytes: $(wc -c < out/screenshot.png)"
[ "$fail" -eq 0 ] && say "RESULT: PASS" || say "RESULT: FAIL"
exit $fail
