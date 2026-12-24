# Architecture and feature coverage

```mermaid
flowchart LR
  UI[React browser] -->|HTTP and session cookie| API[Express API]
  UI <-->|Socket.IO| WS[Presence and document sync]
  API --> DB[(MongoDB replica set)]
  WS --> DB
  API --> Files[Local disk or S3]
  API --> Mail[SMTP or local outbox]
  API -. queued email .-> Redis[(Redis)]
  Redis --> Worker[BullMQ worker]
  Worker --> Mail
  WS -. cross-instance events .-> Redis
```

The server runs as one Node process. The optional worker runs inside that process. Source files separate authentication, data setup, the workspace API and real-time connections. Client components are in `client/`. Shared workflow and dependency rules live in `shared.ts`.

## Data and endpoints

- `POST /api/auth/:op` handles signup, login, demo, verification, recovery and Google identity. Session cookies contain a random value. The sessions collection stores its digest and expiration. The tokens collection holds one-time verification and reset digests.
- `GET /api/me` returns the user, memberships' workspaces and sessions. `POST /api/account/:op` changes profile, credentials, sessions and workspace membership.
- `GET /api/w/:w` checks membership and builds a snapshot from spaces, members, projects, tasks, comments, docs, files, notes, events and prefs. Only administrators see invitations, requests and audit history. Project and workspace keys are scoped on the server.
- `POST /api/w/:w/:op` accepts JSON for workspace commands. Upload uses multipart form data. The response contains the new ID where applicable. Errors use an error field with an HTTP status. `GET /api/w/:w/file/:id` checks the project before returning a file.
- `GET /api/w/:w/search?q=...` runs weighted MongoDB text searches. The search dialog merges ranked matches with local substring matches.
- Socket.IO uses a workspace room for invalidation, project rooms for typing and document rooms for Yjs updates. The versions collection holds per-save snapshots. The UI lists the newest 40.

## What is implemented

| Module | User-facing behavior |
| --- | --- |
| Accounts | Signup, login, verification, recovery, Google option, avatar, bio, sessions and deletion |
| Workspaces | Create, switch, invite, request access, remove members, trash, restore and purge |
| Permissions | Owner, Admin, Manager, Member and private project membership |
| Projects | Templates, milestones, status, dates, visibility, member assignment and overview |
| Tasks | Rich text, dependencies, watchers, recurrence, checklist, priority, labels, filters, bulk status and history |
| Boards | Reordering, cross-column drag, saved view, list, calendar and date timeline |
| Live updates | Board invalidation, online users, comment typing and live editor cursors |
| Discussions | Task and project threads, replies, full-name mentions, emoji and attachments |
| Documents | Folder paths, editor lists, formatted text, tables, images, autosave and restore |
| Notifications | Assignments, comments, sharing, role changes, upcoming deadlines, read status and mute |
| Files | 8 MB upload limit, image/PDF/text/CSV access, previews and deletion |
| History | Activity filters, project and task history, separate administrative events |
| Search | Keyboard launcher and workspace-scoped text matches |
| Analytics | Status, priority, workload, overdue counts and 7/30-day summaries |
| Administration | Invitations, memberships, settings, sessions and JSON/CSV exports |

## Remaining engineering work

- The app reads whole authorized workspaces and caps recent activity at 200 entries. Large installations need cursor pagination, virtualized boards, cached reports and load tests with independent users.
- Workspace creation uses a transaction. Bulk task changes use separate versioned writes. A batch can partially succeed. Concurrent dependency changes require stronger transaction isolation for strict cycle prevention.
- Documents inherit project visibility. Editor lists restrict writes. Folder paths are labels. Snapshots use base64 Yjs state. Restore and save should be tested under longer network interruptions. A collaborative document has a server-side state limit of about 4 million base64 characters.
- Analytics uses the last update of currently completed tasks for its date breakdown. Notifications have a single mute switch. Trashed workspaces remain recoverable until the owner purges them. Exports contain workspace data and document text, excluding binaries and revision snapshots.
- The optional S3 path sends uploads through Express and signs downloads. MIME filtering uses the submitted media type. Production deployments need file signature inspection, scanning, cleanup and retention jobs.
- The manifest and offline fallback support reconnecting. Edits require a connection. No offline mutation queue, external GitHub/Slack integration, Grafana deployment, k6 certification or deployment pipeline is included.
- The desktop demo is designed for trusted local use. The local replica set uses loopback without database authentication. Configure an authenticated database and review security before public exposure.
