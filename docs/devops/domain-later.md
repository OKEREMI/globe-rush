# No domain until after the pilot: the free hostname, opening 443, and the later switch

The owner buys `playgloberush.com` **after the pilot**. Until then:

| Who | Reaches what | How |
| --- | --- | --- |
| Players' and testers' phones | The API only | `https://playgloberush.duckdns.org` → the Elastic IP `13.51.192.233`, HTTPS from Caddy with a Let's Encrypt certificate |
| The owner's laptop | The admin console and the API | **Session Manager port forwarding** only (below). The console is never public |

## The free hostname: DuckDNS (recommended) vs sslip.io

| | DuckDNS (`playgloberush.duckdns.org`) | sslip.io (`13-51-192-233.sslip.io`) |
| --- | --- | --- |
| Sign-up | Free account (sign in with GitHub or Google), choose the name, type the IP once | None |
| If the server's IP ever changes | Change it in DuckDNS; **the app keeps working** | The hostname changes; **the app must be rebuilt** |
| Looks like | A name | The IP address |
| Let's Encrypt | Works (DuckDNS is its own registered domain for rate limits) | Works, but every sslip.io user shares the same rate limits |
| Risks | A small free service (occasional outages); the account must stay active | Also a small free service |

**Recommendation: DuckDNS.** The name stays the same even if the server moves, so the app is built once for the whole pilot. The Elastic IP is fixed, so no updater runs on the server and no DuckDNS token is stored anywhere.

**Owner, once (5 minutes):** go to <https://www.duckdns.org>, sign in with GitHub or Google, add the subdomain `playgloberush` (done 12 Nov 2026), set **current ip** to `13.51.192.233`, **update ip**. Tell Claude the name. Keep the DuckDNS account; nothing else is needed.

## The admin console from the laptop: Session Manager port forwarding

Nothing is opened in the firewall: the laptop talks to AWS, AWS talks to the server's own localhost.

1. Once, install the Session Manager plugin where you run the AWS CLI. You use the CLI in **Ubuntu on WSL**, so install it there (most laptops are x86_64; `uname -m` says `aarch64` on an Arm laptop: then use `ubuntu_arm64` in the address):

   ```bash
   curl -fsSLo /tmp/session-manager-plugin.deb "https://s3.amazonaws.com/session-manager-downloads/plugin/latest/ubuntu_64bit/session-manager-plugin.deb"
   sudo dpkg -i /tmp/session-manager-plugin.deb && rm /tmp/session-manager-plugin.deb
   session-manager-plugin --version
   ```

   (If you ever run the AWS CLI in Windows itself instead, install the Windows plugin from AWS's "Install the Session Manager plugin on Windows" page.) Ports forwarded inside WSL open on Windows too, so the browser on Windows reaches `localhost:3300`.
2. **The shortcut: `gr-admin`.** Once, add it to your shell (the plugin from step 1 must be installed):

   ```bash
   echo "alias gr-admin='/root/apps/globe-rush/deploy/scripts/gr-admin.sh'" >> ~/.zshrc
   source ~/.zshrc
   ```

   Then each time just type **`gr-admin`**. It opens the tunnel with your `globerush` profile, waits until the console answers on port 3300, opens <http://localhost:3300/admin-ui> in your Windows browser, and stays open until you press **Ctrl+C**, which closes the tunnel. If something is wrong (expired keys, port 3300 already used by another tunnel, plugin missing) it says so in one line. Steps 3 to 5 below are the same thing by hand.

3. By hand, each time, start the tunnel (leave it running):

   ```bash
   aws ssm start-session --profile globerush --region eu-north-1 --target i-0e16817a8ed5b9ec9 \
     --document-name AWS-StartPortForwardingSession --parameters '{"portNumber":["3000"],"localPortNumber":["3300"]}'
   ```
4. In the browser on the laptop: **<http://localhost:3300/admin-ui>** (the console: password, then authenticator code). The API's health is at <http://localhost:3300/health>.
5. Close the tunnel with **Ctrl+C**. Only someone with the owner's AWS access can open it.

## Opening 443 for phone testing (only when the owner says yes)

**Opened on 12 Nov 2026 with the owner's yes:** Caddy running with `API_HOST=playgloberush.duckdns.org`, security group `globe-rush-web` allows TCP 443 from 0.0.0.0/0 and ::/0. Checked: `/health` 200 over a Let's Encrypt certificate (valid to 10 Feb 2027, renewed by Caddy), `/admin-ui` and `/admin/*` 404, ports 80 and 3000 closed.

Until then the security group allows 443 from Cloudflare only (unused), so nothing on the server is reachable from the internet. When the owner approves:

1. The DuckDNS name resolves to `13.51.192.233` (`getent hosts playgloberush.duckdns.org`).
2. On the server: `cd /opt/globe-rush/deploy && API_HOST=playgloberush.duckdns.org docker compose --profile public up -d caddy`. Caddy requests the certificate on first use (TLS-ALPN on 443, so **port 80 stays closed**).
3. Claude adds to `globe-rush-web`: **TCP 443 from 0.0.0.0/0 and ::/0** (the Cloudflare rules can stay; they cover a subset). Nothing else is opened.
4. Check from a phone on mobile data: `https://playgloberush.duckdns.org/health` shows `{"status":"ok"}`, and `https://playgloberush.duckdns.org/admin-ui` shows **404**.
5. Check real addresses: in the server's API log (`docker compose logs api | tail`), requests show the phone's carrier address, not Caddy's (172.28.0.x) and not a made-up `X-Forwarded-For`.

Rate limits stay on (Redis, per player and per address). TRUST_PROXY is the Docker network, so the API trusts only Caddy, and Caddy (which trusts no one in this mode) always takes the address of the real connection.

To close it again: Claude removes the 0.0.0.0/0 and ::/0 rules; Caddy can keep running.

## The app

The app's API address is set at build time (`--dart-define=API_BASE_URL=https://playgloberush.duckdns.org`). Build the pilot APK/bundle with that; it never changes during the pilot.

## After the pilot: the domain switch (one step, in this order)

1. Buy `playgloberush.com`, put it on Cloudflare (`cloudflare.md`, steps 1–2), create the origin certificate into SSM.
2. DNS: `api` and `admin` A records → `13.51.192.233`, **proxied**.
3. Cloudflare Access for `admin.playgloberush.com` (owner's email, one-time PIN) (`cloudflare.md`, step 4).
4. On the server: `render-config.sh staging`, then `CADDYFILE=Caddyfile docker compose --profile public up -d caddy` (Cloudflare mode: origin certificate, real address from Cloudflare only).
5. Security group: remove 0.0.0.0/0 and ::/0; keep 443 from Cloudflare's ranges only.
6. Flutterwave dashboard: webhook URL → `https://api.playgloberush.com/v1/callbacks/payouts/flutterwave`. AdMob SSV callback URL → `https://api.playgloberush.com/v1/callbacks/ads/admob`.
7. App: a new build with `API_BASE_URL=https://api.playgloberush.com`, released through Play. Keep the DuckDNS name pointing at the server for a month so phones that haven't updated keep working (add `playgloberush.duckdns.org` back as a second site in the Cloudflare-mode Caddyfile for that month).
8. Support email on the domain (`support@playgloberush.com`), and the privacy page on the domain if wanted.
