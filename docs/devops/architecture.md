# Architecture (staging and pilot, v1)

One small server in **AWS Stockholm (eu-north-1)**. **Until the pilot ends there is no domain** (`domain-later.md`): phones reach the API at a free DuckDNS hostname with Let's Encrypt HTTPS from Caddy, and the console is reached only through Session Manager port forwarding. After the pilot, Cloudflare goes in front as drawn below. Chosen because it is simple to run, fits the free-plan credits, and can grow later (a managed database, a second server) without changing the app.

```mermaid
flowchart LR
  subgraph Phones["Players (Android)"]
    App["Globe Rush app"]
  end
  Staff["Staff browser"]
  subgraph CF["Cloudflare (free plan)"]
    DNS["DNS + proxy<br/>api.playgloberush.com"]
    Access["Cloudflare Access<br/>admin.playgloberush.com<br/>email one-time PIN (owner only)"]
  end
  subgraph AWS["AWS eu-north-1 (one account, free plan)"]
    subgraph EC2["EC2 t4g.small (Amazon Linux 2023)<br/>security group: 443 from Cloudflare only, no SSH"]
      Caddy["Caddy<br/>HTTPS (Cloudflare origin certificate)"]
      API["API + jobs<br/>(Node 26)"]
      PG[("PostgreSQL 17<br/>+ pgBackRest")]
      Redis[("Redis 7")]
    end
    S3[("S3: backups<br/>WAL every ≤60 s, weekly full,<br/>daily diff, daily encrypted dump")]
    SSM["SSM Parameter Store<br/>(secrets, SecureString)"]
    ECR["ECR<br/>(API images)"]
    CW["CloudWatch alarms<br/>→ SNS email"]
  end
  GH["GitHub Actions<br/>CI + manual deploy (OIDC role)"]
  Vendors["Flutterwave · Infobip · AdMob · Firebase Crashlytics"]

  App -->|HTTPS| DNS --> Caddy
  Staff -->|HTTPS| Access --> Caddy
  Caddy --> API
  API --> PG
  API --> Redis
  PG -->|archive-push| S3
  API <-->|payouts, codes, ad callbacks| Vendors
  SSM -->|render-config.sh| EC2
  GH -->|push image| ECR -->|pull| EC2
  GH -->|SSM Run Command: deploy.sh| EC2
  EC2 --> CW
```

## How it fits together

| Part | What it does | Where it's defined |
| --- | --- | --- |
| Cloudflare | DNS, HTTPS from phones, DDoS protection; **Access** in front of the admin console (email one-time PIN for the owner, on top of the console's password and authenticator code) | `docs/devops/cloudflare.md` |
| Security group | Only Cloudflare's addresses reach port 443; no SSH (we use SSM Session Manager) | runbook, "First setup" |
| Caddy | Ends HTTPS with a Cloudflare origin certificate; trusts only Cloudflare for the player's real address; never serves the console on the api host | `deploy/caddy/Caddyfile` |
| API + jobs | The Node server and its background jobs; every request checks its session (S19) | `server/Dockerfile` |
| PostgreSQL 17 | The database, including the append-only ledger. Two roles: owner (migrations) and app (limited) | `deploy/postgres/` |
| Backups | WAL archived continuously (at most about a minute at risk), weekly full + daily differential (pgBackRest, AES-256), a daily encrypted `pg_dump`, hourly checks | `deploy/scripts/backup.sh`, `docs/devops/recovery.md` |
| Secrets | SSM Parameter Store (free standard SecureString); written to root-only files at deploy | `deploy/scripts/render-config.sh` |
| Deploys | GitHub Actions (manual), OIDC role, ECR, SSM Run Command; automatic rollback if unhealthy | `.github/workflows/deploy.yml`, `deploy/scripts/deploy.sh` |
| Alerts | Backup failures, `/health`, CPU, disk → email | runbook, "Alerts" |

## Choices and why

- **Region: Stockholm (eu-north-1), because it is the only one allowed.** This free-plan account sits in an AWS-managed organization whose service control policy locks it to one selected Region; read-only checks on 12 Nov 2026 showed EC2 answering only in eu-north-1 (every other Region: explicit SCP deny). Latency from this connection in Nigeria: Stockholm median 151 ms (best 138), Ireland 131 ms (best 116), about 20 ms more, which is fine for a puzzle game. Stockholm is also slightly cheaper. Moving Regions would need "advanced features" (irreversible), so we stay. (Our earlier pick of Ireland, about equal to London, is recorded in git history.)
- **One server, PostgreSQL in Docker** instead of RDS: about half the cost; RDS comes with the paid plan before the public launch if needed. Continuous WAL archiving keeps the data-loss window to about a minute.
- **No Organizations, Control Tower, Identity Center or "advanced features"**: on the free plan they upgrade the account or end the credits (`docs/devops/free-plan.md`).
