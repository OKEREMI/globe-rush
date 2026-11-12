# Runbook: first setup, deploy, rollback, secrets, alerts

Everything runs on one server (`architecture.md`). Commands on the server are run through **SSM Session Manager** (EC2 → instance → **Connect → Session Manager**); there is no SSH. Secrets are never printed: commands below write or read them from files or SSM only.

## First setup (once per environment, after the owner approves D2)

1. **AWS (Claude prepares, owner approves):** an S3 bucket for backups (block all public access, default encryption, lifecycle: `dumps/` expire after 35 days), an ECR repository, an SNS topic with the owner's email, an instance role (SSM core, read `/globe-rush/<env>/*` parameters, write to the backup bucket, publish to the SNS topic, pull from ECR), the GitHub OIDC deploy role (push to ECR, `ssm:SendCommand` to instances tagged `globe-rush=<env>`), and the server: **t4g.small, Amazon Linux 2023, 30 GB gp3, IMDSv2 with hop limit 2** (so containers can use the instance role), tag `globe-rush=<env>`, an Elastic IP, a security group allowing **443 from Cloudflare's ranges only** (no SSH).
2. **Secrets into SSM** (SecureString, `/globe-rush/<env>/...`): `api.env/*` (every key from `server/.env.example` with production values; keys made with `openssl rand -base64 32`), `postgres.env/*` (three passwords), `pgbackrest.conf` (from `deploy/postgres/pgbackrest.conf.example`, with a new cipher passphrase), `dump-passphrase`, `ops.env/*` (`BACKUP_BUCKET`, `ALERT_TOPIC_ARN`, `AWS_REGION`), `tls/origin.pem`, `tls/origin.key`. Generate values straight into SSM (`aws ssm put-parameter --type SecureString --value "$(openssl rand -base64 32)"`), so they are never shown.
3. **On the server:** follow `first-deploy.md` (first-boot checks, the read-only deploy key, cloning the right branch, config, deploy, backups). In short: run `deploy/scripts/render-config.sh <env>`; `docker compose -f deploy/docker-compose.yml build postgres`; `docker compose ... up -d postgres redis`; `docker compose ... exec -u postgres postgres pgbackrest --stanza=globerush stanza-create`; first full backup (`deploy/scripts/backup.sh full`); install the systemd units (`cp deploy/systemd/* /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now globe-rush-backup-{full,diff,dump,check}.timer`).
4. **First deploy** from GitHub (below); then create the first admin with `docker compose ... run --rm --user root -v /root:/out api node dist/cli/staff-create.js <email> admin --out /out/first-admin.txt` (the temporary password and authenticator key go only into that root-only file, never to the screen); read it with the owner, then delete it.
5. **Cloudflare** DNS and Access (`cloudflare.md`).

## Deploy

**Normal way: pull deploys (option A).** From your computer, in the repository folder:

```bash
./deploy/scripts/release.sh patch    # fixes:        v0.1.0 -> v0.1.1
./deploy/scripts/release.sh minor    # new features: v0.1.1 -> v0.2.0
./deploy/scripts/release.sh major    # big changes:  v0.2.0 -> v1.0.0
```

It checks that you are on `main` with nothing unsaved, exactly up to date with GitHub, and that CI passed on that commit; then it shows the next version (the first is always **v0.1.0**), asks "push?", pushes the tag and prints how to watch the deploy. It refuses anything else and says why.

Within 5 minutes the server (`globe-rush-pull-deploy.timer`) sees the newest `v*` tag and runs that tag's `deploy.sh`: fresh config from SSM, build, migrations (forward-only), swap the API, refresh Caddy, wait for `/health`, record the release. If the new version isn't healthy within a minute, it goes back to the previous image by itself and you get an email. Watch it: `journalctl -u globe-rush-pull-deploy -f` on the server.

**By hand (option C):** on the server, `/opt/globe-rush/deploy/scripts/deploy.sh <tag, branch or commit>`.

Check afterwards: `https://playgloberush.duckdns.org/health` shows `{"status":"ok",...}`; the console signs in through the tunnel.

(The GitHub Actions deploy workflow needs GitHub OIDC, which this free-plan account doesn't allow; it stays for after a possible move to the paid plan with advanced features.)

## What reaches players (server) and what needs a new APK (app)

**Reaches players by itself with a release tag** (within 5 minutes, nobody updates anything). These live on the server:

- Scoring and the rules of play: how rounds, the Daily Puzzle, prizes and streaks are scored and checked.
- Money: Reward Points, caps, the review window, withdrawals, payouts, fraud checks.
- The admin console (it is served by the server).
- Database changes (migrations) and fixes to anything the server does.
- **Country config** (rates, caps, minimum payouts, feature flags): this doesn't even need a release; change it in the console under **Country config** and it applies at once.
- The Daily Puzzle of each day, prize pools and sponsors (set in the console).

**Needs a new APK** (build it, then players install it; through Play once the app is there). These live inside the app on the phone:

- Anything players see on a screen: layouts, colours, icons, animations, sounds.
- App text and translations, including the wallet and help screens.
- How puzzles are drawn and how a round feels to play (the server still decides the score).
- The server address the app talks to (for example the switch to `api.playgloberush.com` after the pilot).
- New phone features or plugins (notifications, ads SDK changes, Play Integrity).
- The app's version number and name.

**Careful with changes that need both.** A new kind of puzzle, or a change to how puzzles are generated, needs both (each round records its `generator_version`, so old and new apps can be scored side by side). If a server change removes or renames something the app uses, phones with the old APK break. Ship the server change so it still accepts the old app, release the new APK, and remove the old way only once players have updated.

**Test-only values on staging** (lawyer demo): `staging-test-values.md` lists them and how to put them back.

## Rollback

- **Code:** on the server, `/opt/globe-rush/deploy/scripts/rollback.sh` puts the previous image back (seconds). Or rerun **Deploy** from an older commit.
- **Data:** migrations don't roll back. To undo bad data, use `recovery.md` (point-in-time restore). Never edit ledger rows: corrections are reversal entries.

## Rotating secrets

| Secret | How | Effect |
| --- | --- | --- |
| Database passwords | New value into SSM → `ALTER ROLE ... PASSWORD` (from `psql` in the postgres container, reading the value from the rendered file) → `render-config.sh` → `docker compose up -d api` | None for players |
| `JWT_SECRET` | New value into SSM → `render-config.sh` → restart api | Every player signs in again with a code |
| `STAFF_SECRET_KEY` | Not rotatable in place (it encrypts authenticator secrets): rotate only with a re-enrolment of every staff authenticator (`staff:reset --2fa`) | Staff set up their authenticator again |
| `PAYOUT_ENCRYPTION_KEY`, `PHONE_ENCRYPTION_KEY`, `PHONE_HASH_KEY` | **Don't rotate in place**: they protect stored data. Needs a planned re-encryption migration; ask Claude first | — |
| Flutterwave, Infobip keys | New key in the vendor's dashboard → SSM → `render-config.sh` → restart api → revoke the old key | None |
| pgBackRest cipher passphrase | Only with a new full backup into a new repository path; keep the old passphrase until old backups expire | None |
| Cloudflare origin certificate | New certificate in Cloudflare → SSM `tls/*` → `render-config.sh` → `docker compose restart caddy` | None |
| AWS access | The server and GitHub use roles (nothing to rotate). enoch-admin's setup key: delete once OIDC deploys work, rotate every 30 days until then (`aws-access.md`). Claude uses only the short-lived `claude-readonly` role | — |

After any rotation: check `/health`, a sign-in, and the hourly backup check.

## Alerts (email through SNS)

- A backup or check job fails (systemd → `alert.sh`).
- CloudWatch alarms: `/health` failing (Route 53 isn't used; a small CloudWatch Synthetics or `curl` check from the server's timer), CPU over 80% for 15 minutes, disk over 80%, memory low (CloudWatch agent).
- From the launch checklist: payout failures, callback rejections, payout coverage (the console's overview shows them; alerts added with the pilot).

## Cloudflare ranges

Every few months: `deploy/scripts/cloudflare-ips.sh`. If the list changed, update `trusted_proxies` in `deploy/caddy/Caddyfile` and the security group's rules, then `docker compose restart caddy`.
