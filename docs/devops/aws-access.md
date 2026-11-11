# AWS access (D0)

Goal: day-to-day work doesn't use root; Claude gets **short-lived, read-only** access that **can't read secrets**; nothing ends the free plan.

## What we learned on this free-plan account (11 Nov 2026)

- **IAM users get access keys only.** `enoch-admin` (AdministratorAccess) shows Access keys, API keys, SSH keys and Git credentials, but **no console sign-in and no MFA** section. So the console is used as **root** (with root MFA) and the CLI uses enoch-admin's access key.
- `aws configure --profile globerush` holds that key on this computer (`~/.aws/credentials`, readable only by its owner). **Claude never uses `globerush` directly, never prints, copies or logs the key.** Claude only uses the `claude-readonly` role, which `globerush` assumes.
- Avoid on the free plan: **Root access management** (needs AWS Organizations), **IAM Identity Center**, **Organizations**, **Control Tower**, anything saying **"activate advanced features"**, opt-in Regions. They upgrade the account or end the credits ([AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/)).

## The access key: rules and the plan to remove it

The key is long-lived and has no MFA, so it is the most sensitive thing in this setup.

- Only on this computer, in `~/.aws/credentials` (mode 600). Never in git, chat, screenshots or `.env` files.
- **Delete it as soon as GitHub OIDC deploys work** (the deploy role needs no stored keys). After that, changes go through CloudShell as root, or a new short-lived key made for one session and deleted the same day.
- **If setup takes longer than 30 days: rotate it by 11 December 2026.** Create a second key, `aws configure --profile globerush` with the new one, check `aws sts get-caller-identity --profile globerush`, then deactivate and delete the old key (IAM → IAM users → enoch-admin → Security credentials → Access keys).
- Check now and then: IAM → IAM users → enoch-admin → **Last activity** for the key; CloudTrail **Event history** (free, 90 days) for anything unexpected.

Both are checklist items in `docs/build-plan.md`.

## Root MFA (console, as root)

AWS requires MFA on the root user for every account type, so turning it on is safe and doesn't touch the plan ([AWS IAM: MFA for the root user](https://docs.aws.amazon.com/IAM/latest/UserGuide/enable-mfa-for-root.html)). It **can't** be done from the CLI.

1. Sign in as root. **Top right, click your account name** (not the IAM left menu) → **Security credentials**. This is root's own page, "My security credentials".
2. **Multi-factor authentication (MFA)** → **Assign MFA device** → name `root-phone` → **Authenticator app** (or a passkey) → scan with Microsoft Authenticator → two codes → **Add MFA**.
3. If that page shows the MFA device already listed, it was set at sign-up: nothing to do.
4. If it shows **"Feature unavailable, activate advanced features"**, **don't activate anything**. That message most likely comes from IAM's *Root access management* page (an Organizations feature), not root's own page. Check you opened it from the **account name menu**. If root's own page still refuses, open a free **Account and billing** case in AWS Support ("I can't assign MFA to the root user of my free-plan account") rather than upgrading.
5. Sign out and back in to check it asks for a code.

## The read-only role for Claude (in this Ubuntu terminal, with your `globerush` profile)

You run these yourself; they create no keys and contain no secrets. Copy each block as it is.

```bash
# 1. Your account id, kept in a shell variable (not printed or stored).
ACCOUNT=$(aws sts get-caller-identity --profile globerush --query Account --output text)

# 2. The policy that stops Claude reading secrets, decrypting, or downloading backups.
cat > /tmp/claude-no-secrets.json <<'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "NoSecretsForClaude",
      "Effect": "Deny",
      "Action": [
        "ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath", "ssm:GetParameterHistory",
        "secretsmanager:GetSecretValue", "secretsmanager:BatchGetSecretValue",
        "kms:Decrypt", "kms:GenerateDataKey",
        "s3:GetObject", "s3:GetObjectVersion",
        "ec2:GetPasswordData", "ec2:DescribeInstanceAttribute",
        "lambda:GetFunction"
      ],
      "Resource": "*"
    }
  ]
}
EOF
aws iam create-policy --profile globerush --policy-name claude-no-secrets \
  --policy-document file:///tmp/claude-no-secrets.json --query Policy.Arn --output text

# 3. The role: only enoch-admin may use it; sessions last at most 1 hour.
cat > /tmp/claude-trust.json <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Principal": { "AWS": "arn:aws:iam::${ACCOUNT}:user/enoch-admin" }, "Action": "sts:AssumeRole" }
  ]
}
EOF
aws iam create-role --profile globerush --role-name claude-readonly \
  --assume-role-policy-document file:///tmp/claude-trust.json \
  --max-session-duration 3600 --description "Read-only for Claude; cannot read secrets" \
  --query Role.Arn --output text

# 4. What the role can see: what exists (ViewOnlyAccess), minus anything secret.
aws iam attach-role-policy --profile globerush --role-name claude-readonly \
  --policy-arn arn:aws:iam::aws:policy/job-function/ViewOnlyAccess
aws iam attach-role-policy --profile globerush --role-name claude-readonly \
  --policy-arn "arn:aws:iam::${ACCOUNT}:policy/claude-no-secrets"

# 5. Tidy up the two small files.
rm -f /tmp/claude-no-secrets.json /tmp/claude-trust.json
```

Then add Claude's profile to `~/.aws/config` (`nano ~/.aws/config`, paste at the end, put your 12-digit account id in place of `<ACCOUNT_ID>`):

```ini
[profile claude-readonly]
role_arn = arn:aws:iam::<ACCOUNT_ID>:role/claude-readonly
source_profile = globerush
region = eu-west-1
duration_seconds = 3600
role_session_name = claude
```

Optional but recommended: remove the old `[default]` sections from `~/.aws/credentials` and `~/.aws/config` (they hold expired temporary keys), so no tool picks them up by accident.

Tell Claude "AWS read-only is ready". Claude checks with `aws sts get-caller-identity --profile claude-readonly` (it should show `assumed-role/claude-readonly/claude`) and from then on uses only `--profile claude-readonly`. Every Claude session shows as `claude` in CloudTrail.

## Later: building the server

Creating resources needs write access. When you approve that step, Claude gives you either commands to run yourself (as above), or the JSON for a narrowly scoped `claude-builder` role that you allow for that session only. Anything that costs beyond the credits, or is public-facing, is confirmed with you first.
