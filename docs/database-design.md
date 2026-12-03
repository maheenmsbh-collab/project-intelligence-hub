# Data model

## Current local database

`backend/data/db.json` contains arrays for `users`, `projects`, `tasks`, `attachments`, `workspaces`, `bookings`, and `notes`. Each entity has an ID and `createdAt`/`updatedAt` ISO timestamps. Project membership is a list of user IDs; tasks, attachments, and notes reference their project; attachments also reference their task; bookings reference a user and workspace.

This file is only suitable for a single local demo server. It is not shared across instances, does not support concurrent multi-process writers, and is not a cloud database.

## DynamoDB single-table model

Table name: `HubTable`; partition key `PK`, sort key `SK`. Store explicit `entityType`, `createdAt`, and `updatedAt` attributes. Use on-demand billing initially and add no backup/stream features without reviewing their costs.

| Entity | PK | SK | Important attributes |
|---|---|---|---|
| User | `USER#<sub>` | `PROFILE` | Cognito `sub`, verified email, display name, role |
| Project | `PROJECT#<id>` | `META` | `ownerId`, name, status, dates, progress |
| Project membership | `USER#<sub>` | `PROJECT#<id>` | membership row queried directly from the user's partition |
| Task | `PROJECT#<id>` | `TASK#<id>` | assignee, status, priority, due date |
| Task attachment | `PROJECT#<id>` | `ATTACHMENT#<taskId>#<fileId>` | original filename, private S3 key, content type, size, uploader, timestamp |
| Workspace | `WORKSPACES` | `WORKSPACE#<id>` | location, facilities, price, capacity |
| Booking | `USER#<sub>` | `BOOKING#<date>#<id>` | workspace, resource, time interval, status |
| Booking resource lock | `RESOURCE#<workspace>#<date>` | `SLOT#<resource>#<HHmm>` | 15-minute reservation slots; slots and booking are created transactionally |
| Meeting note | `PROJECT#<id>` | `MEETING#<date>#<id>` | author, summary, decisions, attendees |
| Meeting action items | Stored in meeting note | Stored in meeting note | task IDs validated against the same project |

GSI1 supports the explicitly authorized admin user listing; memberships are read from each user's base-table partition, so they do not consume GSI storage or writes. No second index is provisioned. Workspace discovery queries the workspace partition; add a location/type index only if actual catalog size and measured access patterns justify it. Team analytics query the caller's memberships and project partitions; the adapter paginates queries and avoids table scans.

## Authorization and booking rules

1. Derive the user ID from verified Cognito JWT `sub`; ignore client-supplied owner or user IDs.
2. Before returning or mutating a project, verify owner or membership using its membership row.
3. Only a workspace admin can create/update/delete workspace catalog entries.
4. Reserve a booking using quarter-hour-aligned times and `TransactWriteItems`: conditionally create each occupied 15-minute slot and the booking atomically. The 100-item transaction limit bounds maximum reservation duration. Remove slot records when cancelling.
5. Validate dates, intervals, capacity, task assignments, membership references, and payload sizes in Lambda as well as in the UI.
6. Avoid storing secrets or passwords in DynamoDB. Cognito owns credential handling.
7. Keep task attachment objects private in S3; Lambda validates project/task membership before signing uploads or downloads. Metadata is written only after verifying the uploaded object's size, type, and server-signed filename.

The DynamoDB adapter and template are implemented but have only been exercised with an in-memory client test double. No AWS integration, SAM validation, or deployment has been performed. Local development continues to use the JSON adapter by default.
