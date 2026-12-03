# Architecture

## Local development architecture

```mermaid
flowchart LR
  Browser[React + Vite frontend] -->|HTTP + local demo identity| Api[Node.js local API]
  Api -->|read and atomic file replace| File[(backend/data/db.json)]
  Browser -->|local-only preferences| Storage[(Browser localStorage)]
```

The browser renders the existing responsive React application. A small API module centralizes fetch requests and formats API errors. The Node server translates HTTP requests into API Gateway-shaped events, and the same handler serves the SAM health-check route. The JSON file is **for local development only**. Requests are serialized within one process and writes use a temporary file followed by rename.

## Cloud architecture implemented in code (not deployed or cloud-tested)

```mermaid
flowchart LR
  Browser[React static site] -->|HTTPS + Cognito JWT| HttpApi[API Gateway HTTP API]
  Browser -->|sign in / sign out| Cognito[Amazon Cognito User Pool]
  HttpApi -->|verified claims| Lambda[AWS Lambda API]
  Lambda -->|least-privilege queries and conditional writes| DynamoDB[(Amazon DynamoDB)]
  Lambda --> Logs[CloudWatch Logs, 7-day retention]
```

The SAM template and application now provide this integration path: Cognito JWT authorizer, Lambda proxy routes, DynamoDB adapter, and authenticated browser requests. These pieces have local unit/build coverage only; the SAM template has not been validated and no AWS calls or integration tests have been run. The local demo identity header is restricted to development with the JSON adapter and must never be accepted in production.

## Cloud concepts

- **API Gateway HTTP API** receives HTTPS routes, applies its Cognito JWT authorizer, and invokes Lambda.
- **Lambda** runs JavaScript handlers for all app API paths using the DynamoDB adapter.
- **DynamoDB** persists entities using scoped user/project queries and conditional transactions for booking slots.
- **Cognito** provides browser registration, email confirmation, sign-in, and access tokens; Lambda validates tokens and authorizes using verified `sub`/group claims.
- **CloudWatch Logs** are configured with seven-day retention.
- **S3/Amplify** are not currently required to run the frontend locally. Hosting choice and eligibility remain subject to account/region checks.

The template intentionally avoids EC2, RDS, NAT gateways, load balancers, OpenSearch, file storage, and paid AI services. Cloud team invitations are not implemented.
