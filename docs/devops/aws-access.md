# AWS access (D0)

Goal: day-to-day work doesn't use root; Claude gets **read-only** access that **can't read secrets**; nothing ends the free plan.

## What we learned on this free-plan account (11–12 Nov 2026)

- **The account sits in an AWS-managed organization ("project" account).** AWS applies service control policies (SCPs) and a resource control policy (RCP) that we can't see or change ([AWS: SCPs and RCPs for projects](https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html)). From inside the account, `organizations:DescribeOrganization` and `DescribePolicy` are denied.
- **One Region only: Stockholm (eu-north-1).** EC2 answers only there; every other Region returns "explicit deny in a service control policy" (checked with harmless read-only calls). All our tools and docs use eu-north-1.
- **IAM users get access keys only.** No console password (`iam:*LoginProfile*` is denied), so no console sign-in or MFA for IAM users. The console is used as root (with root MFA).
- **Identity providers can't be created** (`iam:*Provider*` is denied on the free and paid plans), so **GitHub OIDC deploys aren't possible** as things stand. Deploy options are in `free-plan.md`.
- **Assuming a role failed** with an SCP deny. Likely cause: the `globerush` profile's Region was eu-west-1, so the request went to STS in a blocked Region. A test in eu-north-1 is below.

## Profiles on this computer

| Profile | Who | Used by | Key |
| --- | --- | --- | --- |
| `globerush` | `enoch-admin` (AdministratorAccess) | **The owner only.** Claude never uses it | Access key, no MFA possible |
| `claude-readonly` | `claude-readonly-user` (ViewOnlyAccess + `claude-no-secrets`) | **Claude only** | Access key |

Both keys are in `~/.aws/credentials` (mode 600). Never in git, chat, screenshots or `.env` files; Claude never prints, copies or logs them. Set both profiles' `region = eu-north-1` (`aws configure set region eu-north-1 --profile <name>`).

`claude-no-secrets` denies reading SSM parameters and Secrets Manager values, KMS decrypt, S3 object downloads, EC2 user data and passwords, and Lambda code. Claude can see what exists, not what's inside.

## Rotate or delete the keys (checklist items in build-plan.md)

| Key | Plan |
| --- | --- |
| `enoch-admin` (admin, no MFA) | Delete once deploys no longer need it (see `free-plan.md`, "Deploying"). Until then **rotate every 30 days: first by 11 December 2026** |
| `claude-readonly-user` | Delete when the read-only work ends or a role works (below). Until then **rotate every 90 days: first by 10 February 2027** |

To rotate: create a second key (IAM → IAM users → user → Security credentials → Create access key), `aws configure --profile <name>` with it, check `aws sts get-caller-identity --profile <name>`, then deactivate and delete the old one. Check use now and then: each key's **Last activity**, and CloudTrail **Event history** (free, 90 days).

## The unused `claude-readonly` role: test in Stockholm, then keep or delete

A role gives Claude short-lived credentials instead of a stored key, so it's worth one test. Owner, in the terminal:

```bash
ACCOUNT=$(aws sts get-caller-identity --profile globerush --region eu-north-1 --query Account --output text)
aws sts assume-role --profile globerush --region eu-north-1 \
  --role-arn "arn:aws:iam::${ACCOUNT}:role/claude-readonly" --role-session-name test \
  --query AssumedRoleUser.Arn --output text
```

It prints only the session's name (no keys).

- **If it prints `...assumed-role/claude-readonly/test`:** the role works in Stockholm. Change the `[profile claude-readonly]` section in `~/.aws/config` to the role form below, tell Claude, then delete `claude-readonly-user`'s key.

  ```ini
  [profile claude-readonly]
  role_arn = arn:aws:iam::<ACCOUNT_ID>:role/claude-readonly
  source_profile = globerush
  region = eu-north-1
  duration_seconds = 3600
  role_session_name = claude
  ```

- **If it is still denied:** delete the role (the `claude-no-secrets` policy stays, the user needs it):

  ```bash
  aws iam detach-role-policy --profile globerush --role-name claude-readonly \
    --policy-arn arn:aws:iam::aws:policy/job-function/ViewOnlyAccess
  aws iam detach-role-policy --profile globerush --role-name claude-readonly \
    --policy-arn "arn:aws:iam::${ACCOUNT}:policy/claude-no-secrets"
  aws iam delete-role --profile globerush --role-name claude-readonly
  ```

## Root MFA (console, as root)

AWS requires MFA on the root user for every account type, so turning it on is safe ([AWS IAM: MFA for the root user](https://docs.aws.amazon.com/IAM/latest/UserGuide/enable-mfa-for-root.html)); it can't be done from the CLI.

1. Sign in as root. **Top right, click your account name** (not the IAM left menu) → **Security credentials**.
2. **Multi-factor authentication (MFA)** → **Assign MFA device** → **Authenticator app** (or a passkey) → scan with Microsoft Authenticator → two codes → **Add MFA**.
3. If a device is already listed, it was set at sign-up: nothing to do.
4. If it says **"Feature unavailable, activate advanced features"**: **don't activate** (it is irreversible and changes the plan). Open a free **Account and billing** case in AWS Support instead.

## Avoid on the free plan

**Root access management**, **IAM Identity Center**, **Organizations**, **Control Tower**, **"activate advanced features"** (irreversible), other Regions. They upgrade the account, end the credits, or both ([AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/)).
