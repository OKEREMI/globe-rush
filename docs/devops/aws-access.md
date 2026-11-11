# AWS access (D0): your IAM user with MFA, and a read-only role for Claude

Goal: you stop using the root user day to day, and Claude gets **short-lived, read-only** access that **can't read secrets**. No root keys, no long-lived keys for Claude, and nothing that ends the free plan.

## What works on the free plan, and what to avoid

| Console item | Use it? | Why |
| --- | --- | --- |
| IAM → **IAM users**, **Roles**, **Policies** | **Yes** | Plain IAM is free and works on the free plan |
| IAM → **Root access management** | **No** | It manages root access across an AWS Organization; turning on Organizations upgrades the account and ends the credits |
| **IAM Identity Center**, **Organizations**, **Control Tower**, "**activate advanced features**" | **No** | They upgrade the account or end the free-plan credits ([AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/)) |
| A **Team** / invite-people menu, if your console shows one | **No, not needed** | Use IAM users instead; if it mentions Organizations or Identity Center, it would end the free plan |
| Account menu (top right) → **Security credentials** | Only for the **root** user's MFA | If it says "Feature unavailable, activate advanced features", **don't activate**. Tell Claude what the page shows; root MFA is often already set at sign-up |
| **CloudShell** (the `>_` icon at the top) | Yes, if it opens | A browser terminal with the AWS CLI; free. Claude can give you commands to paste |

## Part 1: your own IAM user, with MFA (signed in as root, once)

1. Sign in at <https://console.aws.amazon.com> as the root user. Region selector (top right): **Europe (Ireland) eu-west-1**.
2. Search bar → **IAM** → left menu **IAM users** → **Create user**.
3. **User name:** `enoch-admin`. Tick **Provide user access to the AWS Management Console**. If asked, choose **I want to create an IAM user**. **Custom password**: a long password from your password manager. Untick "Users must create a new password at next sign-in". **Next**.
4. **Permissions options:** **Attach policies directly** → search and tick **AdministratorAccess** → **Next** → **Create user**.
5. On the success page, copy the **Console sign-in URL** (looks like `https://<12-digit-id>.signin.aws.amazon.com/console`) into your password manager. **Return to users list.**
6. Click **enoch-admin** → tab **Security credentials** → **Multi-factor authentication (MFA)** → **Assign MFA device**. Device name `enoch-phone`, choose **Authenticator app** → **Next**. In **Microsoft Authenticator**: **+** → **Other account** → scan the QR code. Type two codes in a row → **Add MFA**.
7. Sign out. Sign in with the sign-in URL from step 5 as `enoch-admin` (password, then the authenticator code). Use this user from now on; keep root for billing and account settings only.

(Assigning MFA from IAM → IAM users → the user → Security credentials avoids the account-menu page that showed "Feature unavailable".)

## Part 2: the read-only role for Claude (signed in as enoch-admin)

1. IAM → **Policies** → **Create policy** → **JSON**, paste:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Sid": "NoSecretsForClaude",
         "Effect": "Deny",
         "Action": ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath", "secretsmanager:GetSecretValue", "kms:Decrypt", "s3:GetObject"],
         "Resource": "*"
       }
     ]
   }
   ```
   **Next** → name `claude-no-secrets` → **Create policy**.
2. IAM → **Roles** → **Create role** → **Trusted entity type: AWS account** → **This account** → **Next**.
3. Tick **ViewOnlyAccess** (AWS managed: sees what exists, not the data in it) and **claude-no-secrets** → **Next**.
4. **Role name:** `claude-readonly` → **Create role**.
5. Open **claude-readonly** → **Trust relationships** → **Edit trust policy**, replace with (put your 12-digit account id in both places):

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Principal": { "AWS": "arn:aws:iam::<ACCOUNT_ID>:user/enoch-admin" },
         "Action": "sts:AssumeRole"
       }
     ]
   }
   ```
   **Update policy**. Then **Edit** the **Maximum session duration** → **1 hour** → **Save**.

## Part 3: short-lived credentials on this computer (in the Ubuntu/WSL terminal)

1. Remove the old, expired temporary keys: `rm ~/.aws/credentials` (they no longer work).
2. Sign in the CLI with your IAM user (opens a browser link; MFA as usual):

   ```bash
   aws login --profile globerush
   ```
   Choose `enoch-admin` when asked. Region: `eu-west-1`.
3. Add Claude's role profile to `~/.aws/config` (open it with `nano ~/.aws/config`, paste at the end, put your account id in):

   ```ini
   [profile claude-readonly]
   role_arn = arn:aws:iam::<ACCOUNT_ID>:role/claude-readonly
   source_profile = globerush
   region = eu-west-1
   duration_seconds = 3600
   ```
4. Tell Claude "AWS read-only is ready". Claude runs read-only checks with `--profile claude-readonly`. Credentials last at most an hour and renew only while your `aws login` session is valid.

## Later: building the server

Creating resources (the server, S3 bucket, roles) needs write access. When you approve that step, Claude gives you either CloudShell commands to paste, or the JSON for a short-lived, narrowly scoped `claude-builder` role that you switch on for that session only. Every item that costs money beyond the credits, or is public-facing, is confirmed with you first.
