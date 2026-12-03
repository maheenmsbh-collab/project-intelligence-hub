# Cloud-Based Coworking Space & Project Intelligence Hub

Orbit is a React/Vite coworking and project-management application. It supports a local Node.js API with a JSON database and a cloud-ready Lambda/DynamoDB/Cognito implementation selected by environment configuration. No AWS resources have been created and no deployment has been run.

## Run locally

Requirements: Node.js 22 or later. No AWS account or credentials are required.

```powershell
npm install
npm install --prefix backend
npm --prefix backend test
npm run build
```

In PowerShell window 1, start the API and its local JSON-file database:

```powershell
npm run dev:api
```

In PowerShell window 2, start Vite:

```powershell
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`). The local API is `http://127.0.0.1:3001`. It seeds demonstration data on first start in `backend/data/db.json`; this file is ignored by Git and survives API restarts. To reset demo data, stop the API, remove **only** `backend/data/db.json`, and restart it.

Local Vite development uses a demo identity when Cognito configuration is absent. This is only enabled in development with the JSON adapter; it is not identity verification. To use a Cognito user pool locally, set `VITE_DEMO_AUTH=false` and provide the public Cognito settings below. Never set demo auth in a production build.

## Frontend

- React 18, Vite 6, JavaScript, Tailwind CSS 4.
- React Router routes for dashboard, workspaces, bookings, projects, tasks, meeting notes, analytics, team, and settings.
- Recharts visualizations and Lucide icons.
- Frontend mock records were replaced by calls to the local JSON API. Notification preferences and the light/dark choice remain browser-local preferences.
- `VITE_API_URL` selects the API endpoint.
- `VITE_COGNITO_REGION`, `VITE_COGNITO_USER_POOL_ID`, and `VITE_COGNITO_CLIENT_ID` configure browser sign-in. These are public identifiers, not credentials.
- `VITE_DEMO_AUTH=true` enables the development-only demo identity header. Production builds force demo auth off.

## Backend status

The local API supports profile/team, project/task CRUD, task attachment metadata, workspace discovery/administration, bookings, meeting notes, and analytics. `DB_ADAPTER=json` (the default) persists local demo records in `backend/data/db.json`. Uploading/downloading attachment objects additionally requires an S3 bucket and AWS credentials; the local demo does not emulate S3.

`DB_ADAPTER=dynamodb` selects the DynamoDB adapter. It uses user membership queries and project partitions, conditional writes, and transactional 15-minute booking reservation slots. The SAM template configures an HTTP API Cognito JWT authorizer, Lambda proxy routes, and a private task-attachment S3 bucket. Lambda verifies Cognito access-token signature, issuer, expiration, app client, and token use. The template and adapters remain undeployed; attachment uploads have not been tested against AWS and must not be represented as cloud-tested. Cloud team invitations are not implemented: users self-register and admins can add them to projects after registration.

## Documentation

- [Architecture and Mermaid diagram](docs/architecture.md)
- [Data model and DynamoDB keys](docs/database-design.md)
- [API endpoints](docs/api-documentation.md)
- [Local build and future AWS deployment guardrails](docs/deployment-guide.md)
- [Testing guide](docs/testing-guide.md)
- [AWS service eligibility and cost notes](docs/aws-services-and-costs.md)

## AWS safety

No deploy command is part of the npm scripts. Before considering a deployment, validate the SAM template, verify Free Plan eligibility, remaining credit, and region in the actual AWS account, review the resource list and potential usage charges, then get separate explicit deployment approval. Do not upgrade the account to make the template work.
