# Monthly cost estimate (eu-north-1 Stockholm, AWS list prices, US$)

Estimates from AWS's published on-demand prices; confirm in the [AWS Pricing Calculator](https://calculator.aws/) before relying on them. Free-plan credits pay for all of this until they run out.

| Item | Size | Per month |
| --- | --- | --- |
| EC2 t4g.small (2 vCPU, 2 GiB, Arm) | 730 hours × ~$0.0172 | ~$12.55 |
| Public IPv4 address (AWS charges for every public IPv4) | 730 hours × $0.005 | ~$3.65 |
| EBS gp3 disk | 30 GB × ~$0.084 | ~$2.50 |
| S3 backups | ~10 GB stored + ~45,000 WAL uploads | ~$0.50 |
| ECR (API images) | ~1 GB | ~$0.10 |
| CloudWatch | a few alarms + ~1 GB logs | ~$1.10 |
| SSM Parameter Store (standard), KMS AWS-managed key, SNS email | | $0 |
| Data out to the internet | under the 100 GB free allowance | $0 |
| **Total** | | **~$20–21** |

Cloudflare (free plan, Access up to 50 users) and GitHub Actions (free minutes for this repo) cost nothing.

## The free plan's spend limit (important)

Free-plan accounts have a **spend limit**. As spending nears it, AWS applies a "spend-limit" policy that **denies starting or creating** EC2 instances, volumes, RDS databases, Lambda functions and more ([AWS: SCPs and RCPs for projects](https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html)). Running things keep running, but a stopped server couldn't be started again. Check the spend limit in **AWS Settings** (console home → the account name → Settings) and make sure it is **above ~$25 a month** before creating the server, or the server could be blocked mid-month.

## What this means for the credits

- **$100 of credits ≈ 5 months** at ~$20.5. The free plan ends on **11 May 2027** (6 months) or when the credits run out, whichever comes first, and the account then **closes** unless upgraded.
- The **earn-credits activities** can add up to $100 (`docs/devops/free-plan.md`), which would cover the full 6 months.
- Before the pilot, the account must move to the **paid plan** (with the owner's approval; checklist item). Remaining credits keep applying after the upgrade.

## Later (pilot and launch), not now

| Change | Extra per month |
| --- | --- |
| A separate production server (same size) | ~$20 |
| Managed database (RDS db.t4g.micro, 20 GB, backups) instead of PostgreSQL in Docker | ~$15–18 |
| A bigger server (t4g.medium, 4 GiB) | ~$13 more |
