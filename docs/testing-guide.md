# Testing

Run the backend unit/integration tests:

```powershell
npm --prefix backend test
```

The tests use temporary JSON files and an in-memory DynamoDB client; they do not contact AWS or need credentials. They cover health/error responses, local demo auth restrictions, signed Cognito JWT verification (including tampered tokens), API identity provisioning and cross-user project isolation, DynamoDB user-scoped queries and persistence, atomic booking slot conflicts, project/task operations, analytics, validation, bookings, workspace roles, and meeting notes.

Build the frontend:

```powershell
npm run build
```

For browser testing, run the API and Vite in separate terminals, then exercise the dashboard, project creation, task completion, booking, notes, analytics, team, settings, and mobile navigation. Refresh the browser to verify server records persist in the local JSON file. Stop the local API after the test.

These are local tests only. JWT tests use a locally generated RSA key/JWKS server, not a real Cognito pool. DynamoDB transaction tests use a test double, not AWS. No test proves SAM template validity, API Gateway authorizer/CORS behavior, Cognito sign-up email delivery, AWS pricing, or deployed cloud persistence.
