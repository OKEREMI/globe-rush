#!/usr/bin/env bash
# Release smoke test: installs an APK on the connected device or emulator,
# opens it, and fails if the app crashes or dies at startup. Catches crashes
# that only happen in release builds (code shrinking, missing keep rules,
# start-up providers), which unit and widget tests can't see.
#
#   app/tool/release_smoke.sh build/app/outputs/flutter-apk/app-release.apk
#
# Needs adb and one device (CI boots an emulator first). Prints only our
# app's crash lines, never the whole log.
set -euo pipefail

apk="${1:?usage: release_smoke.sh <apk>}"
package="com.globerush.app"
wait_seconds="${SMOKE_WAIT_SECONDS:-25}"
adb="${ADB:-adb}"

"$adb" wait-for-device
"$adb" uninstall "$package" >/dev/null 2>&1 || true
"$adb" install "$apk" >/dev/null
"$adb" logcat -c
"$adb" logcat -b crash -c 2>/dev/null || true
"$adb" shell am start -W -n "$package/.MainActivity" >/dev/null
sleep "$wait_seconds"

crash=$("$adb" logcat -d -b crash | grep -A40 "Process: $package" || true)
# Only real Dart errors (the engine also logs harmless GPU lines under "flutter").
dart=$("$adb" logcat -d -s flutter:E | grep -A12 "Unhandled Exception" || true)
pid=$("$adb" shell pidof "$package" | tr -d '\r' || true)

if [ -n "$crash" ]; then
  echo "release smoke test FAILED: the app crashed at startup" >&2
  echo "$crash" >&2
  exit 1
fi
if [ -z "$pid" ]; then
  echo "release smoke test FAILED: the app isn't running ${wait_seconds} s after opening (no crash report)" >&2
  exit 1
fi
if [ -n "$dart" ]; then
  echo "release smoke test FAILED: unhandled Dart error at startup" >&2
  echo "$dart" >&2
  exit 1
fi
focus=$("$adb" shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp" | grep -c "$package" || true)
[ "$focus" -gt 0 ] || { echo "release smoke test FAILED: the app isn't on screen" >&2; exit 1; }
echo "release smoke test passed: $(basename "$apk") opened and kept running for ${wait_seconds} s"
