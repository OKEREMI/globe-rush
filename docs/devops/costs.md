# Monthly cost estimate (eu-west-1, AWS list prices, US$)

Estimates from AWS's published on-demand prices; confirm in the [AWS Pricing Calculator](https://calculator.aws/) before relying on them. Free-plan credits pay for all of this until they run out.

| Item | Size | Per month |
| --- | --- | --- |
| EC2 t4g.small (2 vCPU, 2 GiB, Arm) | 730 hours × ~$0.0184 | ~$13.40 |
| Public IPv4 address (AWS charges for every public IPv4) | 730 hours × $0.005 | ~$3.65 |
| EBS gp3 disk | 30 GB × ~$0.088 | ~$2.65 |
| S3 backups | ~10 GB stored + ~45,000 WAL uploads | ~$0.50 |
| ECR (API images) | ~1 GB | ~$0.10 |
| CloudWatch | a few alarms + ~1 GB logs | ~$1.10 |
| SSM Parameter Store (standard), KMS AWS-managed key, SNS email | | $0 |
| Data out to the internet | under the 100 GB free allowance | $0 |
| **Total** | | **~$21–22** |

Cloudflare (free plan, Access up to 50 users) and GitHub Actions (free minutes for this repo) cost nothing.

## What this means for the credits

- **$100 of credits ≈ 4½ months** at ~$22. The free plan ends on **11 May 2027** (6 months) or when the credits run out, whichever comes first, and the account then **closes** unless upgraded.
- The **earn-credits activities** can add up to $100 (`docs/devops/free-plan.md`), which would cover the full 6 months.
- Before the pilot, the account must move to the **paid plan** (with the owner's approval; checklist item). Remaining credits keep applying after the upgrade.

## Later (pilot and launch), not now

| Change | Extra per month |
| --- | --- |
| A separate production server (same size) | ~$20 |
| Managed database (RDS db.t4g.micro, 20 GB, backups) instead of PostgreSQL in Docker | ~$15–18 |
| A bigger server (t4g.medium, 4 GiB) | ~$13 more |
