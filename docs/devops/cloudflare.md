# Cloudflare: DNS, HTTPS and Access for the console (after the pilot)

**Not used until the domain is bought after the pilot** (`domain-later.md`). Until then: a DuckDNS hostname with Let's Encrypt for the API, and the console only through Session Manager port forwarding.

Cloudflare (free plan) sits in front of the server for both hosts. The admin console is behind **Cloudflare Access** with an **email one-time PIN for the owner only**, on top of the console's own password and authenticator code. No IP allow-list (Nigerian mobile addresses change often).

**Claude needs this when:** the domain is on Cloudflare (nameservers changed and the zone shows **Active**), and before the server goes public (D4). Nothing here is done without the owner's go-ahead, because it is public-facing.

## 1. Put the domain on Cloudflare (owner)

1. Buy `playgloberush.com`. In Cloudflare: **Add a domain** → `playgloberush.com` → **Free** plan.
2. At the registrar, replace the nameservers with the two Cloudflare gives you. Wait until the zone says **Active** (minutes to a day).
3. **SSL/TLS → Overview:** mode **Full (strict)**. **SSL/TLS → Edge Certificates:** **Always Use HTTPS** on, minimum TLS **1.2**.

## 2. The origin certificate (owner creates it, Claude installs it)

1. **SSL/TLS → Origin Server → Create Certificate**: let Cloudflare generate the key, hostnames `playgloberush.com, *.playgloberush.com`, validity 15 years → **Create**.
2. Don't paste the key anywhere else: save the certificate and the private key as two files in Downloads (`origin.pem`, `origin.key`). Claude puts them in SSM Parameter Store (`/globe-rush/staging/tls/origin.pem`, `.../origin.key`) and deletes the Downloads copies with you.

## 3. DNS records (when the server exists)

| Type | Name | Content | Proxy |
| --- | --- | --- | --- |
| A | `api` | the server's Elastic IP | **Proxied** (orange cloud) |
| A | `admin` | the same IP | **Proxied** |

Both must be proxied: the security group only lets Cloudflare's addresses in, which is what makes Access impossible to bypass.

## 4. Cloudflare Access for the console (owner, ~5 minutes)

1. Cloudflare dashboard → **Zero Trust** (first time: choose a team name, the **Free** plan; it asks for a card only for paid plans: choose Free).
2. **Settings → Authentication → Login methods:** **One-time PIN** is there by default.
3. **Access → Applications → Add an application → Self-hosted.** Name `Globe Rush console`; **Application domain** `admin.playgloberush.com` (path empty); session duration **12 hours**.
4. **Add a policy:** name `Owner only`, action **Allow**, **Include → Emails →** your email address only. Save.
5. Test in a private window: `https://admin.playgloberush.com` asks for your email, sends a PIN, then shows the console's own sign-in (password, then authenticator code). Any other email gets no PIN.
6. `https://api.playgloberush.com/admin-ui` must show **404** (the console is never served on the api host).

## Cloudflare's address ranges

Caddy and the security group list Cloudflare's ranges (from <https://www.cloudflare.com/ips/>). Check every few months with `deploy/scripts/cloudflare-ips.sh`; if they change, update `deploy/caddy/Caddyfile` and the security group (runbook, "Cloudflare ranges").
