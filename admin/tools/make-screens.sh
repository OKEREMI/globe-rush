#!/usr/bin/env bash
# Renders the admin console pages to PNGs with sample data (tools/mock.js),
# using Chrome on Windows in headless mode. Dev-only; nothing here ships.
# Usage: admin/tools/make-screens.sh <output folder under /mnt/c/...>
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
admin="$(dirname "$here")"
out="${1:?output folder}"
chrome="/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"
stage_linux="/mnt/c/Users/okere/AppData/Local/Temp/gr-admin-screens"
stage_win='C:\Users\okere\AppData\Local\Temp\gr-admin-screens'

mkdir -p "$stage_linux" "$out"
cp "$admin/app.js" "$admin/style.css" "$here/mock.js" "$stage_linux/"
sed -e 's#/admin-ui/style.css#style.css#' \
    -e 's#<script src="/admin-ui/app.js"></script>#<script src="mock.js"></script>\n  <script src="app.js"></script>#' \
    "$admin/index.html" > "$stage_linux/index.html"

out_win="$(wslpath -w "$out")"
shot() {
  local name="$1" query="$2" hash="$3" height="${4:-900}"
  "$chrome" --headless=new --disable-gpu --hide-scrollbars --window-size=1280,"$height" \
    --virtual-time-budget=3000 --screenshot="$out_win\\admin_$name.png" \
    "file:///${stage_win//\\//}/index.html?screen=$query#$hash" >/dev/null 2>&1
  echo "admin_$name.png"
}

shot 01_sign_in login '' 600
shot 02_code code '' 600
shot 03_withdrawals x withdrawals
shot 04_player x "users/77777777-aaaa-4bbb-8ccc-777777777777" 1250
shot 05_prize_pools x pools 1150
shot 06_pool_standings x "pools/22222222-aaaa-4bbb-8ccc-222222222222"
shot 07_money x finance 1150
shot 08_adjustments x adjustments 600
shot 09_staff x staff 900
shot 10_config x config 900
shot 11_payout_provider x payouts 800
shot 12_audit x audit 700
shot 13_money_edit editincome finance 1500
