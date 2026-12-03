# Build, local run, and future deployment

## Local commands

```powershell
npm install
npm --prefix backend test
npm run build
```

Start `npm run dev:api` and `npm run dev` in separate PowerShell windows. Use `npm run preview` to preview a production frontend build.

## AWS deployment has not been approved or tested

No AWS resources have been created. `sam validate --lint --template-file backend\template.yaml` passes locally. The template describes a Cognito User Pool/client/group, HTTP API JWT authorizer and proxy route, Lambda, one on-demand DynamoDB table/GSI, a private S3 task-attachment bucket, IAM permissions, and a seven-day log group. CloudFormation generates the S3 bucket name, public access is blocked, and the Lambda receives the bucket name through `TASK_ATTACHMENTS_BUCKET`. Unconfirmed uploads are staged under `pending/` and expire after one day; confirmed files are copied to a permanent key and the staging object is deleted. The adapters have local unit tests using in-memory clients, but AWS behavior and end-to-end cloud flows are unverified. Do not deploy until these have been reviewed.

When cloud work is ready, first:

1. Check the actual account plan, remaining credits, Free Plan expiry, service eligibility, IAM permissions, and AWS region in the AWS console.
2. Review the synthesized change set and all resources/charges; get explicit approval.
3. Validate/build the current SAM template and inspect the change set, routes, IAM policy, and table/index costs.
4. Set an exact HTTPS frontend CORS origin and public Vite values (API URL, region, Cognito pool/client IDs).
5. Keep all AWS credentials out of the frontend and repository. Local S3 testing would also require `TASK_ATTACHMENTS_BUCKET` and AWS credentials in the backend process environment.
6. Review the S3 CORS origin and Lambda S3 permissions, then validate the template and build the SAM application.
7. After registering the first account, add the chosen administrator to the Cognito `hub-admins` group. Team invitations currently require users to self-register first.

The SAM template describes one DynamoDB table with one GSI, Cognito, an HTTP API, Lambda, IAM role, a private attachment bucket, and seven-day CloudWatch log retention. It has been validated locally but not deployed. Do not use `sam deploy` without separate approval.

## Hosting

The Vite frontend can be hosted on any static host. AWS Amplify Hosting is only a possible later option: check eligibility for the current Free Plan, regional support and applicable pricing in the AWS console/pricing pages before choosing it. No hosting provider has been connected.

## Cleanup

There are no AWS resources to clean up from this work. For a local reset only, stop the local server and delete the specific `backend/data/db.json` demo file. Never delete AWS resources until the exact stack/resource names and contents have been reviewed.
