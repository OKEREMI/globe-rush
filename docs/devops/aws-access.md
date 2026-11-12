# AWS access (D0)

Goal: day-to-day work doesn't use root; Claude gets **read-only** access that **can't read secrets**; nothing ends the free plan.

## What we learned on this free-plan account (11–12 Nov 2026)

- **The account sits in an AWS-managed organization ("project" account).** AWS applies service control policies (SCPs) and a resource control policy (RCP) that we can't see or change ([AWS: SCPs and RCPs for projects](https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html)). From inside the account, `organizations:DescribeOrganization` and `DescribePolicy` are denied.
- **One Region only: Stockholm (eu-north-1).** EC2 answers only there; every other Region returns "explicit deny in a service control policy" (checked with harmless read-only calls). All our tools and docs use eu-north-1.
- **IAM users get access keys only.** No console password (`iam:*LoginProfile*` is denied), so no console sign-in or MFA for IAM users. The console is used as root (with root MFA).
- **Identity providers can't be created** (`iam:*Provider*` is denied on the free and paid plans), so **GitHub OIDC deploys aren't possible** as things stand. Deploy options are in `free-plan.md`.
- **Roles work in Stockholm.** The first attempt failed only because the profile's Region was eu-west-1 (STS in a blocked Region). On 12 Nov 2026 the test in eu-north-1 worked and Claude's profile now assumes `claude-readonly` (short-lived credentials).

## Profiles on this computer

| Profile | Who | Used by | Key |
| --- | --- | --- | --- |
| `globerush` | `enoch-admin` (AdministratorAccess) | **The owner only.** Claude never uses it | Access key, no MFA possible |
| `claude-readonly` | role `claude-readonly` (ViewOnlyAccess + `claude-no-secrets`), assumed through `globerush` | **Claude only** | None: 1-hour role credentials |
| `claude-builder` | role `claude-builder` (`docs/devops/resources.md`), assumed through `globerush` | **Claude only, after the owner's yes** | None: 1-hour role credentials |

Both keys are in `~/.aws/credentials` (mode 600). Never in git, chat, screenshots or `.env` files; Claude never prints, copies or logs them. Set both profiles' `region = eu-north-1` (`aws configure set region eu-north-1 --profile <name>`).

`claude-no-secrets` denies reading SSM parameters and Secrets Manager values, KMS decrypt, S3 object downloads, EC2 user data and passwords, and Lambda code. Claude can see what exists, not what's inside.

## Rotate or delete the keys (checklist items in build-plan.md)

| Key | Plan |
| --- | --- |
| `enoch-admin` (admin, no MFA) | Delete once deploys no longer need it (see `free-plan.md`, "Deploying"). Until then **rotate every 30 days: first by 11 December 2026** |
| `claude-readonly-user` | **Not needed any more** (the role works): delete its key and the user (below) |

To rotate: create a second key (IAM → IAM users → user → Security credentials → Create access key), `aws configure --profile <name>` with it, check `aws sts get-caller-identity --profile <name>`, then deactivate and delete the old one. Check use now and then: each key's **Last activity**, and CloudTrail **Event history** (free, 90 days).

## Retire `claude-readonly-user` (owner)

Claude's profile now uses the role, so the user and its key aren't needed.

1. **Delete the key**, console (as root): IAM → **IAM users** → `claude-readonly-user` → **Security credentials** → **Access keys** → **Actions → Deactivate**, then **Actions → Delete** (type the key ID to confirm). Or in the terminal:

   ```bash
   KEY=$(aws iam list-access-keys --profile globerush --user-name claude-readonly-user --query 'AccessKeyMetadata[0].AccessKeyId' --output text)
   aws iam update-access-key --profile globerush --user-name claude-readonly-user --access-key-id "$KEY" --status Inactive
   aws iam delete-access-key --profile globerush --user-name claude-readonly-user --access-key-id "$KEY"
   ```
2. **Remove its section from this computer:** `nano ~/.aws/credentials` and delete the `[claude-readonly]` block (three lines). Keep `[claude-readonly]` in `~/.aws/config`: that is the role.
3. **Delete the user** (optional, recommended):

   ```bash
   ACCOUNT=$(aws sts get-caller-identity --profile globerush --query Account --output text)
   aws iam detach-user-policy --profile globerush --user-name claude-readonly-user --policy-arn arn:aws:iam::aws:policy/job-function/ViewOnlyAccess
   aws iam detach-user-policy --profile globerush --user-name claude-readonly-user --policy-arn "arn:aws:iam::${ACCOUNT}:policy/claude-no-secrets"
   aws iam delete-user --profile globerush --user-name claude-readonly-user
   ```
4. Tell Claude; Claude checks `aws sts get-caller-identity --profile claude-readonly` still shows the role.

## Root MFA (console, as root)

AWS requires MFA on the root user for every account type, so turning it on is safe ([AWS IAM: MFA for the root user](https://docs.aws.amazon.com/IAM/latest/UserGuide/enable-mfa-for-root.html)); it can't be done from the CLI.

1. Sign in as root. **Top right, click your account name** (not the IAM left menu) → **Security credentials**.
2. **Multi-factor authentication (MFA)** → **Assign MFA device** → **Authenticator app** (or a passkey) → scan with Microsoft Authenticator → two codes → **Add MFA**.
3. If a device is already listed, it was set at sign-up: nothing to do.
4. If it says **"Feature unavailable, activate advanced features"**: **don't activate** (it is irreversible and changes the plan). Open a free **Account and billing** case in AWS Support instead.

## Avoid on the free plan

**Root access management**, **IAM Identity Center**, **Organizations**, **Control Tower**, **"activate advanced features"** (irreversible), other Regions. They upgrade the account, end the credits, or both ([AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/)).
