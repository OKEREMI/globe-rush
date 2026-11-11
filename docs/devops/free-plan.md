# AWS free plan: limits, the upgrade, and earning credits

## The limits

- The free plan ends on the **earlier** of **11 May 2027** (6 months after the account opened) or when the **credits run out**. Then AWS **closes the account** unless it has been upgraded to the paid plan. ([AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/))
- Some services are blocked on the free plan; upgrading removes the limits. AWS doesn't charge the card until the upgrade.
- **Never, without the owner's approval:** AWS Organizations (creating or joining), Control Tower, IAM Identity Center, "activate advanced features", opt-in Regions (for example Cape Town). They upgrade the account, end the credits, or both.
- A $10 budget alert is set. At ~$22 a month (`costs.md`), $100 lasts about 4½ months, so **the credits would run out around late March 2027**, before 11 May.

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
