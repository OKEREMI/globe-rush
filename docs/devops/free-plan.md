# AWS free plan: limits, the upgrade, and earning credits

## The limits

- The free plan ends on the **earlier** of **11 May 2027** (6 months after the account opened) or when the **credits run out**. Then AWS **closes the account** unless it has been upgraded to the paid plan. ([AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/))
- Some services are blocked on the free plan; upgrading removes the limits. AWS doesn't charge the card until the upgrade.
- **Never, without the owner's approval:** AWS Organizations (creating or joining), Control Tower, IAM Identity Center, "activate advanced features", opt-in Regions (for example Cape Town). They upgrade the account, end the credits, or both.
- A $10 budget alert is set. **Check whether it is a plain alert or the account's spend limit** (AWS Settings): a $10 spend limit would block the server (~$20.5 a month) from being created or restarted. At ~$20.5 a month (`costs.md`), $100 lasts about 5 months, so **the credits would run out around mid-April 2027**, before 11 May.

## How the sandbox works (found 12 Nov 2026)

This account is a free-plan **project account** inside an AWS-managed organization. AWS's policies ([SCPs and RCPs for projects](https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html)) mean:

- **One Region: Stockholm (eu-north-1)**, plus a few global services in us-east-1/us-west-2.
- **Allowed services** are an allow-list (EC2, S3, ECR, SNS, IAM, STS, SSM and others we need are on it). Security services such as GuardDuty are not.
- **No console passwords for IAM users** and **no identity providers** (`iam:*Provider*` denied, also on the paid plan), so **no GitHub OIDC**.
- **A spend limit:** as spending nears it, a policy blocks creating or starting EC2, volumes, RDS, Lambda and more. Check it in **AWS Settings**; it must be **above ~$25 a month** before the server is created (`costs.md`).
- **Upgrading to the paid plan** removes the spend limit and the free-tier allow-list, but the account **stays** in the AWS-managed organization. **Activating advanced features** (only after upgrading, **irreversible**) lets you change the organization's policies, for example to allow other Regions or identity providers.

## Deploying (D6): options, since GitHub OIDC is blocked

| Option | How | Stored credentials | Cost | Trade-offs |
| --- | --- | --- | --- | --- |
| **A. Pull deploys** (recommended for now) | A timer on the server checks GitHub for a new **release tag** and deploys it with `deploy.sh`; images in GitHub's registry (ghcr.io) or built on the server. The server reaches AWS (S3, SSM) with its **instance role** | **No AWS keys outside AWS.** One read-only, fine-grained GitHub token in SSM (can read this repo and its packages, nothing else) | $0 (GitHub Packages free allowance) | Deploys start within ~5 minutes of tagging, not instantly; rollback = tag the previous release or run `rollback.sh` |
| **B. Deploy-only IAM user** (temporary) | GitHub Actions uses an access key for a user that can only push to one ECR repository and run one SSM command on the tagged server | One long-lived AWS key in GitHub's encrypted secrets | $0 | Simple and instant; a leaked key could deploy code (not read data). Rotate every 90 days; delete when OIDC becomes possible |
| **C. Manual** | The owner runs `deploy.sh` from SSM Session Manager | None | $0 | Safest and slowest; fine for the first deploys |
| **D. Paid plan + advanced features** | Upgrade, activate advanced features, allow the OIDC provider, then the existing OIDC workflow works | None | The plan itself costs nothing, but usage is billed once the credits are gone; **irreversible**; the spend limit goes away (keep budgets and alerts) | The cleanest long-term setup; do it before the pilot, with the owner's approval |

The owner chooses; nothing is built until then.

## Before the pilot (checklist item in build-plan.md)

- [ ] **Upgrade to the paid plan, with the owner's approval**: Billing → **Upgrade plan** → review → **Upgrade account**. Remaining credits keep applying. Do it at least two weeks before the credits run out, and before the pilot whatever happens.

## Earning more credits (up to $100: five activities, $20 each)

New free-plan accounts can earn $20 for each activity below, within the first 6 months ([AWS News Blog](https://aws.amazon.com/blogs/aws/aws-free-tier-update-new-customers-can-get-started-and-explore-aws-with-up-to-200-in-credits)). Do them from the **Explore AWS** widget on the console home page so they count. Each is safe and cheap if cleaned up as described.

| Activity | Safe way to do it | Cost | Clean up afterwards |
| --- | --- | --- | --- |
| **AWS Budgets** | Probably done already (your $10 alert). If the widget still lists it, add a monthly cost budget of $25 with an email alert at 80% | $0 | Keep it |
| **Amazon EC2** | Our staging server (D2) counts; no extra instance needed | in the estimate | Nothing extra |
| **Amazon RDS** | Create a **db.t4g.micro** PostgreSQL with the "Free tier" template, no public access, 20 GB | cents for an hour | **Delete** it the same hour: no final snapshot, delete automated backups |
| **AWS Lambda** | Create a "Hello world" Node function from the console, press **Test** once | $0 | **Delete** the function and its CloudWatch log group (`/aws/lambda/<name>`) |
| **Amazon Bedrock** | Open the Bedrock **playground**, pick a small text model, send one harmless prompt (nothing about players or the business) | cents | Nothing to delete; don't enable provisioned throughput |

After each one: Billing → **Credits** shows the new credit, and Cost Explorer shows nothing left running. Claude can check with the read-only role.
