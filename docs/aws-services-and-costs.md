# AWS services, eligibility, and cost guardrails

**No AWS resources were created.** Do not interpret this document as a bill estimate or promise of free usage.

AWS's current Free Tier documentation describes a Free Plan with select/Always Free service access and a limited duration (up to six months or until its credits are exhausted, whichever comes first). It describes $100 initial credits and possible additional activity-based credits; this project plans against **no assumed bonus credits**. Plan availability is account-specific. Confirm every service/feature inside the actual account before attempting deployment.

| Proposed service | Proposed use | Eligibility / cost caution |
|---|---|---|
| Lambda | Short request handlers | Free usage/credit eligibility and current offer vary; invocations, duration, architecture, logs, and supporting services can affect costs. |
| API Gateway HTTP API | HTTPS routes, throttling, JWT authorizer | Check current plan and region access. Request charges/allowances depend on current offers. |
| DynamoDB | On-demand persistent application records | Free allowance applies only under stated conditions/limits; requests, storage, indexes, backups, streams, and data transfer can add cost. The current SAM template defines one table and one GSI; no backup or stream is enabled. |
| Cognito User Pool/client/group | Managed user registration/sign-in/JWTs and admin group | Pricing depends on pool tier, MAUs, federation, advanced security, and SMS/email. Older 50,000-MAU free-tier conditions do not automatically apply to every new pool. Template uses email confirmation and avoids SMS, advanced security, custom domains, and SES configuration. |
| CloudWatch Logs | Short-lived Lambda diagnostics | Ingestion and storage can incur cost; template sets seven-day retention. |
| S3 / Amplify Hosting | Optional future static hosting or uploads | Not needed for local demo. Verify Free Plan access, region, storage/transfer/build usage, and pricing first. Keep uploaded objects private if storage is later added. |

AWS public references (reviewed 2026-11-06; verify again before deployment):

- [AWS Free Tier overview and plan comparison](https://aws.amazon.com/free/)
- [AWS Free Tier terms](https://aws.amazon.com/free/terms/)
- [AWS Free Tier FAQ](https://aws.amazon.com/free/free-tier-faqs/)
- [AWS Free Tier account/offer documentation](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier.html)
- [Lambda pricing](https://aws.amazon.com/lambda/pricing/)
- [API Gateway pricing](https://aws.amazon.com/api-gateway/pricing/)
- [DynamoDB pricing](https://aws.amazon.com/dynamodb/pricing/)
- [Cognito pricing](https://aws.amazon.com/cognito/pricing/)
- [Amplify pricing](https://aws.amazon.com/amplify/pricing/)
- [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/)

The AWS account plan is not a guarantee of blanket service access. Do not upgrade the account. Before creating resources, confirm the selected region and service eligibility, preview every resource/permission, set budget alerts, bound Lambda concurrency and API request rates, use short log retention, avoid always-running resources, and obtain explicit approval.
