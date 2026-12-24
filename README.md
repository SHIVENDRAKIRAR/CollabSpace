# CollabSpace

A TypeScript workspace for planning a release, tracking issues and writing shared documents. Drag a ticket between columns, open the same board in a second tab and watch both screens update.

![Orbit Mobile project board](docs/board.png)

## Run it locally

Use Node.js 24 and pnpm 11.25.0. If pnpm is missing, run `npm install -g pnpm@11.25.0`. In the project directory run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Windows users can also double-click **Start CollabSpace.cmd** after installing Node and pnpm. Visit [localhost:4173](http://localhost:4173) and choose **Explore demo workspace**. Use this exact hostname for the default origin check.

- First launch needs internet for dependencies and a MongoDB 7.0.24 binary. The Windows archive is about 630 MB, so allow several minutes. The server starts a local, single-member replica set automatically on loopback port 62430.
- The database and local uploads live in `.data/`. Keep this directory private. Each demo login creates an independent sample team. For a reusable login choose **Create account**.
- Stop the server with Ctrl+C before starting another copy. To use an existing replica set, copy `.env.example` to `.env` and set `MONGO_URI` and a dedicated `DB_NAME`.
- Use `pnpm build` followed by `pnpm start` for the compiled frontend. With Docker Compose available, `docker compose up --build` runs the app, MongoDB and Redis with separate persistent volumes. Use only one startup method at a time.

## A two-minute demo

1. Open Orbit Mobile in two tabs. Move **Design onboarding screens** into Review. Check the second tab.
2. Open a ticket. Add a checklist item, choose an assignee and set a deadline. Use **List** to select multiple tasks or **Calendar** to see due dates.
3. Open **Documents → Launch brief** in both tabs. Edit a paragraph, wait for **Saved**, and open **History** to restore a snapshot.
4. Press **Ctrl+K** or **Cmd+K** to find a task or comment. Check **Analytics** and **Activity** for the changes.
5. To demonstrate permissions, use **Invite** and copy the link. Open it in a separate browser profile and register with the invited email. Keep one account as a Member and create a private project without that member.

![Workspace analytics](docs/analytics.png)

## How it works

| Area | Implementation |
| --- | --- |
| Browser | React 19, TypeScript, Tailwind CSS, custom components, TanStack Query, Zustand, dnd-kit |
| Server | Express, Zod, bcrypt, HTTP-only session cookies, Socket.IO |
| Data | MongoDB replica set via Mongoose's driver, unique and TTL indexes, weighted text search, aggregation |
| Editing | TipTap rich text, Yjs shared state, awareness cursors and MongoDB snapshots |
| Operations | Optional Redis Socket.IO adapter, BullMQ mail worker, S3 storage, Docker Compose and GitHub Actions |

The browser fetches a permission-filtered workspace snapshot. Mutations validate membership and project visibility on the server. Socket.IO signals clients to refresh after changes. Task edits compare a version number in the database and return HTTP 409 for stale writes. The client refetches the board after a rejected optimistic update.

Documents use a separate protocol. Each editor sends merged Yjs state after a short pause. The server checks edit rights, merges with the stored state and uses a conditional write to avoid overwriting a concurrent save. Restoring a revision changes its epoch so stale updates from the prior revision are rejected.

See [Architecture and feature coverage](docs/architecture.md) and the [interview guide](docs/interview.md).

## Optional services

All configuration belongs in a private `.env`. Restart after changes.

| Variable | Behavior |
| --- | --- |
| APP_URL, PORT, HOST | The exact browser origin, port and bind address. HTTPS origins enable secure cookies. Default access is local. |
| SMTP_URL, MAIL_FROM | Email verification, password resets and invitation messages. Without SMTP, local links appear in the server terminal. Treat those links as secrets. |
| GOOGLE_CLIENT_ID | Enables Google Identity Services. Configure the same web origin with Google. |
| REDIS_URL | Enables the Socket.IO Redis adapter. With SMTP, enables queued mail retries. |
| S3_BUCKET, AWS_REGION | Enables S3 uploads and expiring download links. Provide AWS credentials through the SDK credential chain. Otherwise files stay on disk. |
| DEMO | Set to false to disable creating sample accounts. |

## Verification

```sh
pnpm build
pnpm test
# Start the app on localhost:4173, then in a second terminal
pnpm exec playwright install chromium
pnpm e2e
node tests/local-load.mjs
```

Windows tests use installed Google Chrome. Other systems use Playwright Chromium. Run tests only on a local test instance with demo mode enabled and SMTP disabled. They create sample records. The local load script opens 50 Socket.IO connections and issues 100 parallel workspace reads under one demo session. It is a smoke test, with no claim of sustained multi-user capacity.

## Scope

Built for local portfolio demos. No cloud account is required for the core flows. Before public deployment, configure HTTPS, real mail, protected database and object storage, backup and retention policies, upload scanning, service monitoring and abuse controls. Disable demo creation on shared deployments. Full offline editing, GitHub/Slack integrations and automatic deployment remain future work.
