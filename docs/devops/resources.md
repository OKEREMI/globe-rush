# AWS resources for staging (eu-north-1): what gets created, cost, permissions

Nothing here is created until the owner says yes. All in **Stockholm (eu-north-1)**, tagged `globe-rush=staging`.

## The resources

| # | Resource | Name | Settings | Per month |
| --- | --- | --- | --- | --- |
| 1 | IAM permissions boundary (owner creates) | `globe-rush-boundary` | The most any role Claude creates can ever do (`deploy/aws/globe-rush-boundary.json`) | $0 |
| 2 | IAM role + instance profile for the server | `globe-rush-server` | Session Manager, read `/globe-rush/staging/*` parameters (decrypted only through SSM), read/write the backup bucket, publish to the alert topic, send metrics (`deploy/aws/globe-rush-server-policy.json`) | $0 |
| 3 | S3 bucket for backups | `globe-rush-backups-<account id>` | Block all public access, encryption (SSE-S3), **versioning on** (a deleted backup can be recovered for 14 days), lifecycle: `dumps/` expire after 35 days, old versions after 14 days | ~$0.60 |
| 4 | SNS topic + email subscription | `globe-rush-alerts` → owner's email (owner confirms the email) | Backup failures, alarms | $0 |
| 5 | Security group | `globe-rush-web` | Inbound **443 from Cloudflare's 22 ranges only**; **no SSH**; outbound all | $0 |
| 6 | EC2 server | `globe-rush-staging` | **t4g.small** (2 vCPU, 2 GiB, Arm), Amazon Linux 2023 (`ami-0b1e3d3b7a90c1b01`, al2023 2026-11-09), **30 GB gp3, encrypted**, IMDSv2 required (hop limit 2 for containers), default VPC, instance profile from #2, no key pair (Session Manager only), automatic recovery (on by default) | ~$12.55 |
| 7 | Elastic IP | attached to #6 | One public IPv4 address (Cloudflare points `api` and `admin` here later) | ~$3.65 |
| 8 | CloudWatch alarms (5) | `globe-rush-*` | Instance status check failed, CPU > 80% for 15 min, disk > 80%, memory > 90%, backup check missing; all email the topic | $0 (first 10 alarms free) |
| 9 | CloudWatch custom metrics (2) | from the CloudWatch agent | Disk and memory use | ~$0.60 |
| 10 | SSM parameters (standard, SecureString) | `/globe-rush/staging/...` | Secrets generated straight into SSM, never shown (runbook, "First setup" step 2). Vendor keys (Flutterwave, Infobip) are added by the owner | $0 |
| — | Disk for the server | (part of #6) | 30 GB gp3 | ~$2.50 |
| | **Total** | | | **~$20 a month** |

Not created (on purpose): a container registry (pull deploys build on the server), a managed database, a load balancer, NAT gateway, CloudWatch Logs (logs stay on the server, rotated). The spend limit is $30 a month, above this estimate.

## The builder role Claude uses to create them

`claude-builder` (`deploy/aws/claude-builder-policy.json`), assumed through `enoch-admin` for at most 1 hour, plus `claude-no-secrets`:

- **Can create:** the security group and its rules, one Elastic IP, **one server, only t4g.small, only in eu-north-1**, the server role **only with `globe-rush-boundary` attached** (so it can never get more than the boundary allows), its instance profile, the `globe-rush-*` bucket and its settings, the `globe-rush-*` topic and subscription, `globe-rush-*` alarms, and `/globe-rush/*` parameters (write only).
- **Can manage:** stop, start and reboot only the server tagged `globe-rush=staging`.
- **Can't:** delete or terminate anything, read secrets or backups (`claude-no-secrets`), create users, keys or other roles, pass any other role, or act outside Stockholm. Deleting stays with the owner.
- After creation, the owner can detach the policy or delete the role until the next change.

## Setting up the builder role (owner, in the terminal, with `globerush`)

From the repository root (`/root/apps/globe-rush`):

```bash
ACCOUNT=$(aws sts get-caller-identity --profile globerush --query Account --output text)
fill() { sed "s/ACCOUNT_ID/${ACCOUNT}/g" "deploy/aws/$1"; }

# 1. The boundary: the most the server role can ever do.
aws iam create-policy --profile globerush --policy-name globe-rush-boundary \
  --policy-document "$(fill globe-rush-boundary.json)" --query Policy.Arn --output text

# 2. The builder's permissions.
aws iam create-policy --profile globerush --policy-name claude-builder \
  --policy-document "$(fill claude-builder-policy.json)" --query Policy.Arn --output text

# 3. The builder role: only enoch-admin may use it, 1-hour sessions.
aws iam create-role --profile globerush --role-name claude-builder \
  --assume-role-policy-document "$(fill claude-builder-trust.json)" \
  --max-session-duration 3600 --description "Creates Globe Rush staging resources; cannot delete or read secrets" \
  --query Role.Arn --output text
aws iam attach-role-policy --profile globerush --role-name claude-builder \
  --policy-arn "arn:aws:iam::${ACCOUNT}:policy/claude-builder"
aws iam attach-role-policy --profile globerush --role-name claude-builder \
  --policy-arn "arn:aws:iam::${ACCOUNT}:policy/claude-no-secrets"

# 4. Claude's builder profile (no keys: it uses globerush to assume the role).
aws configure set role_arn "arn:aws:iam::${ACCOUNT}:role/claude-builder" --profile claude-builder
aws configure set source_profile globerush --profile claude-builder
aws configure set role_session_name claude-builder --profile claude-builder
aws configure set duration_seconds 3600 --profile claude-builder
aws configure set region eu-north-1 --profile claude-builder
```

Then tell Claude "builder ready". Claude checks it with `aws sts get-caller-identity --profile claude-builder`, and **creates nothing until the owner says yes** to the list above.

## After the yes (order)

1. Server role and instance profile (#2), checked against the boundary.
2. Backup bucket with its settings (#3); alert topic and subscription (#4) → the owner confirms the email.
3. Security group (#5) with Cloudflare's ranges; server (#6) with Docker installed at first boot; Elastic IP (#7).
4. Secrets generated into SSM (#10); the owner adds the vendor keys.
5. Alarms and the CloudWatch agent (#8, #9).
6. First deploy, manual from Session Manager (runbook), then pull deploys.

Deleting everything later (owner, with `globerush`): terminate the instance, release the Elastic IP, delete the security group, empty and delete the bucket, delete the topic, alarms, parameters, the server role and instance profile, and the builder role and policies.
