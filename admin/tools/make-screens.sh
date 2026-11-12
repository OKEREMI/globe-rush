#!/usr/bin/env bash
# Renders the admin console pages to PNGs with sample data (tools/mock.js),
# using Chrome on Windows in headless mode, with the real Fredoka and Inter
# fonts. Dev-only; nothing here ships.
# Usage: admin/tools/make-screens.sh <output folder under /mnt/c/...>
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
admin="$(dirname "$here")"
out="${1:?output folder}"
chrome="/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"
stage_linux="/mnt/c/Users/okere/AppData/Local/Temp/gr-admin-screens"
stage_win='C:\Users\okere\AppData\Local\Temp\gr-admin-screens'

mkdir -p "$stage_linux" "$out"
cp "$admin/core.js" "$admin/table.js" "$admin/app.js" "$here/mock.js" "$admin/fonts/Inter.ttf" "$admin/fonts/Fredoka.ttf" "$stage_linux/"
sed -e "s#url('/admin-ui/#url('#g" "$admin/style.css" > "$stage_linux/style.css"
sed -e 's#/admin-ui/style.css#style.css#' \
    -e 's#<script src="/admin-ui/core.js"></script>#<script src="mock.js"></script>\n  <script src="core.js"></script>#' \
    -e 's#/admin-ui/table.js#table.js#' \
    -e 's#/admin-ui/app.js#app.js#' \
    "$admin/index.html" > "$stage_linux/index.html"

# Phone views: a 390-point frame inside a wider window (headless Chrome won't make a window that narrow).
cat > "$stage_linux/phone.html" <<'HTML'
<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:#2a2f4a}iframe{display:block;margin:0 auto;border:0;background:#fff;width:390px}
</style></head><body><iframe id="f"></iframe><script>
var q = location.search, h = location.hash, f = document.getElementById('f');
f.style.height = (window.innerHeight) + 'px';
f.src = 'index.html' + q + h;
</script></body></html>
HTML

out_win="$(wslpath -w "$out")"
# shot <file name> <mock screen> <page> [height] [phone]
shot() {
  local name="$1" query="$2" hash="$3" height="${4:-900}" phone="${5:-}"
  local file="index.html" width=1280
  if [ -n "$phone" ]; then file="phone.html"; width=600; fi
  "$chrome" --headless=new --disable-gpu --hide-scrollbars --window-size="$width","$height" \
    --virtual-time-budget=4000 --screenshot="$out_win\\admin_$name.png" \
    "file:///${stage_win//\\//}/$file?screen=$query#$hash" >/dev/null 2>&1
  echo "admin_$name.png"
}

shot 01_sign_in login '' 600
shot 02_code code '' 600
shot 03_overview x overview 1100
shot 04_withdrawals x 'withdrawals?status=in_review' 900
shot 05_approve_confirm approve withdrawals 900
shot 06_players x users 900
shot 07_player x "users/77777777-aaaa-4bbb-8ccc-777777777777" 2350
shot 08_prize_pools x pools 1500
shot 09_pool_live x "pools/22222222-aaaa-4bbb-8ccc-222222222222" 1100
shot 10_pool_settled settled "pools/22222222-aaaa-4bbb-8ccc-222222222222" 1000
shot 11_sponsors x sponsors 1050
shot 12_sponsor x "sponsors/22222222-aaaa-4bbb-8ccc-222222222222" 1000
shot 13_money x finance 1350
shot 14_money_edit editincome finance 1650
shot 15_adjustments x adjustments 650
shot 16_config x config 900
shot 17_daily x daily 700
shot 18_provider x payouts 800
shot 19_audit export audit 900
shot 20_staff x staff 900
shot 21_idle_warning idle overview 800
shot 22_risk_review x risk 900
shot 23_player_risk x "users/77777777-aaaa-4bbb-8ccc-777777777777" 3300
shot 24_clear_confirm clear "users/77777777-aaaa-4bbb-8ccc-777777777777" 900
shot 25_login_codes x login-codes 700

# Phone width (390 points)
shot p01_overview x overview 1900 phone
shot p02_menu menu overview 900 phone
shot p03_withdrawals x withdrawals 1700 phone
shot p04_player x "users/77777777-aaaa-4bbb-8ccc-777777777777" 3400 phone
shot p05_approve_confirm approve withdrawals 844 phone
shot p06_login_codes x login-codes 900 phone
shot p06_prize_pools x pools 2300 phone
shot p07_risk_review x risk 1800 phone
