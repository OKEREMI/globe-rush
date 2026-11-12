# Globe Rush DevOps summary (staging, November 2026)

**Where it runs:** one server in AWS Stockholm (eu-north-1), a t4g.small (2 vCPU, 2 GB) running Docker: the API, PostgreSQL 17, Redis 7 and Caddy. About **$20 a month**, paid by the free-plan credits; the account's spend limit is $30.

**How phones reach it:** `https://playgloberush.duckdns.org`, a free hostname pointing at a fixed IP, with a Let's Encrypt certificate that renews by itself. Only HTTPS (port 443) is open; no SSH, no port 80. The domain `playgloberush.com` and Cloudflare come after the pilot, as one documented switch.

**The admin console is never public.** Staff reach it only through an encrypted AWS Session Manager tunnel from their laptop, then sign in with a password and an authenticator code. One word on the laptop (`gr-admin`) opens the tunnel and the console.

**Data safety for the money ledger:**
- Every database change is copied to S3 within about **a minute** (continuous WAL archiving), plus weekly full and daily backups, and a separate daily encrypted dump. All encrypted, in a private, versioned bucket.
- **Restores are tested:** a point-in-time restore and a dump restore run on every CI build, and were run against the real S3 bucket on the server.
- A plain-English recovery runbook covers mistakes, a lost server and the last-resort dump.

**Security:**
- Secrets live in AWS SSM Parameter Store, encrypted; they're written to root-only files on the server and never shown or committed.
- Every player request is checked against its session, so signing out or deleting an account takes effect at once.
- Player addresses for rate limits and fair-play checks come only from Caddy; a forged address header is ignored (tested).
- The server's AWS permissions are capped by a boundary policy; the build role can't delete anything or read secrets; the read-only role can't read secrets.

**Deploys:** `./deploy/scripts/release.sh patch` checks main and CI, then pushes the next release tag (for example `v0.1.0`); within 5 minutes the server fetches it with a read-only deploy key, builds it, runs migrations, swaps the API and checks health, and goes back by itself if the new version is unhealthy. Rollback is one command. No AWS keys are stored outside AWS.

**Alerts by email:** server status, CPU, disk, memory and a missed backup check.

**Before the pilot:** decide on the AWS paid plan (the free plan closes the account when credits run out or on 11 May 2027), interim support email, real Flutterwave and Infobip keys, the privacy policy page, and rotating the setup access key.

Details: `docs/devops/` (architecture, costs, runbook, recovery, first deploy, AWS access, free plan, resources, domain later).
