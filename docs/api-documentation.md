# API documentation

Base URL locally: `http://127.0.0.1:3001`. Successful responses use `{ "data": ... }`; failures use `{ "error": { "code": "...", "message": "..." } }`. `204` has no body.

The local server seeds demo users. In Vite development with the JSON adapter, the frontend may include the local-only `X-Demo-User-Id` header. This header is freely forgeable; it is **not authentication** and is rejected in production or with DynamoDB selected. Cloud requests use a Cognito access token (`Authorization: Bearer …`); API Gateway applies a JWT authorizer and Lambda verifies signature, issuer, expiration, `token_use=access`, and client ID. The caller identity is the verified JWT `sub`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Public health check |
| GET, PUT | `/users/me` | Read/update current profile |
| GET, POST | `/users` | List visible teammates / admin adds a demo member |
| GET, POST | `/projects` | List accessible projects / create project |
| GET, PUT, DELETE | `/projects/{projectId}` | Read, update, delete owned/accessible project |
| GET, POST | `/projects/{projectId}/tasks` | List/create project tasks |
| GET | `/projects/{projectId}/tasks/{taskId}/attachments` | List attachments for an accessible task |
| POST | `/projects/{projectId}/tasks/{taskId}/attachments/upload-url` | Validate attachment details and create a 5-minute presigned upload URL |
| POST | `/projects/{projectId}/tasks/{taskId}/attachments` | Confirm an uploaded S3 object and persist its metadata |
| GET | `/projects/{projectId}/tasks/{taskId}/attachments/{fileId}/download-url` | Create a 5-minute presigned download URL for an attachment |
| GET | `/tasks?projectId=&assignee=&status=&priority=` | Filter tasks in accessible projects |
| PUT, DELETE | `/tasks/{taskId}` | Update/delete task |
| GET | `/workspaces?location=&type=&maxPrice=` | Search catalog |
| GET, POST | `/workspaces/{workspaceId}` or `/workspaces` | Read space; admin creates/updates/deletes space |
| GET | `/workspaces/{workspaceId}/availability?date=&type=&startTime=&endTime=` | Find free resource IDs for a time interval |
| GET, POST | `/bookings` | List current user's bookings / create booking |
| PUT, DELETE | `/bookings/{bookingId}` | Update/cancel own booking |
| GET, POST | `/projects/{projectId}/meetings` | List/create project meeting notes |
| GET | `/meetings` | List notes for accessible projects |
| PUT, DELETE | `/meetings/{meetingId}` | Update/delete note as author/project owner |
| GET | `/analytics/dashboard` | Counts, completion, deadlines, workload, booking statistics |
| GET | `/analytics/projects`, `/analytics/workload`, `/analytics/bookings` | Analytics data views |

Booking input includes `workspaceId`, `type` (`Desk` or `Meeting room`), `date` (`YYYY-MM-DD`), `startTime`/`endTime` (`HH:MM` in 15-minute increments), `people` (integer 1–20), and an available `resourceId`. The UI checks availability first; the API validates again and returns `409 BOOKING_CONFLICT` on an overlap. DynamoDB reserves occupied slots and the booking in a conditional transaction.

Attachment upload accepts only PDF, PNG, and JPG/JPEG files up to 5 MB. The backend validates the requested metadata, signs an S3 upload for the exact size/type to a `pending/` key, reads at most the first 1 KiB of the completed object to validate its PDF, PNG, or JPEG signature, copies valid content to its permanent key, and only then records metadata in the shared DynamoDB table. DOCX is not accepted. Unconfirmed objects under `pending/` expire after one day; successful confirmation also deletes the staging copy. All attachment routes require project membership and verify that the task belongs to the project. S3 objects remain private; the browser receives only short-lived, task-authorized presigned URLs. Local JSON mode stores attachment metadata but requires an S3 bucket and AWS credentials to perform uploads/downloads.

Relevant errors: `400 INVALID_INPUT`, `401 UNAUTHENTICATED`/`INVALID_TOKEN`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 BOOKING_CONFLICT`/`CONCURRENT_UPDATE`, and generic `500 INTERNAL_ERROR`. `POST /users` creates local team records only; cloud invitations are not configured and the DynamoDB endpoint returns `501`. Cloud workspace administration requires membership in the Cognito `hub-admins` group. API pagination remains future work.
